import { australianRuleRepository, type MedicareRuleSet, type ResidentIncomeTaxRuleSet, type ResolvedRuleValue, type RuleResolution } from '../rules/repository'
import { ProjectionRuleGapError } from '../rules/ruleGapError'
import type { FireInputs, ISODate } from '../types/inputs'
import { lastDayOfMonth } from './dates'
import { calculateFutureCgtTaxRate, calculateHouseholdNonSuperReturnDetail, calculateMarginalInvestmentTaxRate, calculatePersonNonSuperEffectiveReturn, decomposeInvestmentReturn } from './investmentTax'
import { annualEffectiveRateToMonthly } from './returns'

export interface NonSuperReturnRuleResolver {
  resolveTax?(date: ISODate): RuleResolution<ResidentIncomeTaxRuleSet>
  resolveMedicare?(date: ISODate): RuleResolution<MedicareRuleSet>
}

export interface NonSuperMonthlyReturnDetail {
  month: ISODate
  monthlyEffectiveReturn: number
  monthlyIncomeTaxDragRate: number
  monthlyEstimatedCgtDragRate: number
  monthlyEffectiveReturnByPerson: Readonly<Record<string, number>>
  monthlyIncomeTaxDragRateByPerson: Readonly<Record<string, number>>
  monthlyEstimatedCgtDragRateByPerson: Readonly<Record<string, number>>
  /** Gross normal return less only the existing continuous future-CGT drag. */
  monthlyProgressiveMarketReturnByPerson: Readonly<Record<string, number>>
  monthlyProgressiveCgtDragRateByPerson: Readonly<Record<string, number>>
}

export function calculateNonSuperMonthlyReturn(
  inputs: FireInputs,
  month: ISODate,
  taxRules: ResidentIncomeTaxRuleSet,
  medicareRules: MedicareRuleSet,
  taxableNonInvestmentIncomeByPerson: Readonly<Record<string, number>>,
  householdTaxableNonInvestmentIncome: number,
): NonSuperMonthlyReturnDetail {
  const taxByPerson = Object.fromEntries(inputs.people.map((person) => [person.id,
    calculateMarginalInvestmentTaxRate(taxableNonInvestmentIncomeByPerson[person.id] ?? 0, householdTaxableNonInvestmentIncome, inputs.household.relationshipStatus, taxRules, medicareRules),
  ]))
  const decomposition = decomposeInvestmentReturn(inputs.assumptions.nonSuperNominalReturnAfterFeesBeforeTax, inputs.assumptions.incomeReturnShare, inputs.assumptions.frankingCreditRate)
  const annual = calculateHouseholdNonSuperReturnDetail(
    decomposition,
    taxByPerson,
    inputs.nonSuper.ownershipShareByPerson,
    inputs.assumptions.inflation,
  )
  const monthlyEffectiveReturn = annualEffectiveRateToMonthly(annual.effectiveReturn)
  const monthlyByPerson = inputs.people.map(({ id }) => {
    const annualPerson = calculatePersonNonSuperEffectiveReturn(
      decomposition,
      taxByPerson[id]!,
      inputs.assumptions.inflation,
    )
    const effectiveReturn = annualEffectiveRateToMonthly(annualPerson.effectiveReturn)
    return {
      id,
      effectiveReturn,
      incomeTaxDragRate: annualRateComponentToMonthly(
        annualPerson.incomeTaxDragRate, annualPerson.effectiveReturn, effectiveReturn,
      ),
      estimatedCgtDragRate: annualRateComponentToMonthly(
        annualPerson.estimatedCgtDragRate, annualPerson.effectiveReturn, effectiveReturn,
      ),
    }
  })
  const progressiveAnnualByPerson = Object.fromEntries(inputs.people.map((person) => {
    const estimatedCgtDragRate = Math.max(
      0,
      decomposition.capitalGrowthRate - inputs.assumptions.inflation,
    ) * calculateFutureCgtTaxRate(taxByPerson[person.id]!)
    return [person.id, {
      effectiveReturn:
        inputs.assumptions.nonSuperNominalReturnAfterFeesBeforeTax -
        estimatedCgtDragRate,
      estimatedCgtDragRate,
    }]
  }))
  return {
    month,
    monthlyEffectiveReturn,
    monthlyIncomeTaxDragRate: annualRateComponentToMonthly(annual.incomeTaxDragRate, annual.effectiveReturn, monthlyEffectiveReturn),
    monthlyEstimatedCgtDragRate: annualRateComponentToMonthly(annual.estimatedCgtDragRate, annual.effectiveReturn, monthlyEffectiveReturn),
    monthlyEffectiveReturnByPerson: Object.fromEntries(monthlyByPerson.map(({ id, effectiveReturn }) => [id, effectiveReturn])),
    monthlyIncomeTaxDragRateByPerson: Object.fromEntries(monthlyByPerson.map(({ id, incomeTaxDragRate }) => [id, incomeTaxDragRate])),
    monthlyEstimatedCgtDragRateByPerson: Object.fromEntries(monthlyByPerson.map(({ id, estimatedCgtDragRate }) => [id, estimatedCgtDragRate])),
    monthlyProgressiveMarketReturnByPerson: Object.fromEntries(
      inputs.people.map((person) => [
        person.id,
        annualEffectiveRateToMonthly(
          progressiveAnnualByPerson[person.id]!.effectiveReturn,
        ),
      ]),
    ),
    monthlyProgressiveCgtDragRateByPerson: Object.fromEntries(
      inputs.people.map((person) => {
        const annualPerson = progressiveAnnualByPerson[person.id]!
        const monthlyEffectiveReturn = annualEffectiveRateToMonthly(
          annualPerson.effectiveReturn,
        )
        return [
          person.id,
          annualRateComponentToMonthly(
            annualPerson.estimatedCgtDragRate,
            annualPerson.effectiveReturn,
            monthlyEffectiveReturn,
          ),
        ]
      }),
    ),
  }
}

export function annualRateComponentToMonthly(annualComponent: number, annualEffective: number, monthlyEffective: number): number {
  return annualEffective === 0 ? annualComponent / 12 : annualComponent * monthlyEffective / annualEffective
}

export function resolveRetiredNonSuperMonthlyReturn(
  inputs: FireInputs,
  month: ISODate,
  rules: NonSuperReturnRuleResolver = australianRuleRepository,
): NonSuperMonthlyReturnDetail {
  const { taxResolution, medicareResolution } = resolveRetiredInvestmentTaxRules(
    month,
    rules,
  )
  return calculateNonSuperMonthlyReturn(inputs, month, taxResolution.value, medicareResolution.value, {}, 0)
}

export function resolveRetiredInvestmentTaxRules(
  month: ISODate,
  rules: NonSuperReturnRuleResolver = australianRuleRepository,
): {
  taxResolution: ResolvedRuleValue<ResidentIncomeTaxRuleSet>
  medicareResolution: ResolvedRuleValue<MedicareRuleSet>
} {
  const date = lastDayOfMonth(month)
  const taxResolution = (rules.resolveTax ?? australianRuleRepository.resolveTax)(date)
  const medicareResolution = (rules.resolveMedicare ?? australianRuleRepository.resolveMedicare)(date)
  if (taxResolution.status === 'missing') throw new ProjectionRuleGapError('tax', date)
  if (medicareResolution.status === 'missing') throw new ProjectionRuleGapError('medicare', date)
  return { taxResolution, medicareResolution }
}
