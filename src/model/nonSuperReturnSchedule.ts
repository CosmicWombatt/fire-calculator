import { australianRuleRepository, type MedicareRuleSet, type ResidentIncomeTaxRuleSet, type RuleResolution } from '../rules/repository'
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
  const progressiveOrdinaryIncomeRate = Math.max(
    0,
    inputs.assumptions.nonSuperNominalReturnAfterFeesBeforeTax *
      inputs.assumptions.incomeReturnShare,
  )
  const progressiveCapitalReturnRate =
    inputs.assumptions.nonSuperNominalReturnAfterFeesBeforeTax -
    progressiveOrdinaryIncomeRate
  const annual = calculateHouseholdNonSuperReturnDetail(
    decomposition,
    taxByPerson,
    inputs.nonSuper.ownershipShareByPerson,
    inputs.assumptions.inflation,
  )
  const monthlyEffectiveReturn = annualEffectiveRateToMonthly(annual.effectiveReturn)
  const progressiveAnnualByPerson = Object.fromEntries(inputs.people.map((person) => {
    const estimatedCgtDragRate = Math.max(
      0,
      progressiveCapitalReturnRate - inputs.assumptions.inflation,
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
    monthlyEffectiveReturnByPerson: Object.fromEntries(inputs.people.map((person) => [
      person.id,
      annualEffectiveRateToMonthly(calculatePersonNonSuperEffectiveReturn(
        decomposition,
        taxByPerson[person.id]!,
        inputs.assumptions.inflation,
      ).effectiveReturn),
    ])),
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
  const { taxRules, medicareRules } = resolveRetiredInvestmentTaxRules(
    month,
    rules,
  )
  return calculateNonSuperMonthlyReturn(inputs, month, taxRules, medicareRules, {}, 0)
}

export function resolveRetiredInvestmentTaxRules(
  month: ISODate,
  rules: NonSuperReturnRuleResolver = australianRuleRepository,
): { taxRules: ResidentIncomeTaxRuleSet; medicareRules: MedicareRuleSet } {
  const date = lastDayOfMonth(month)
  const taxResolution = (rules.resolveTax ?? australianRuleRepository.resolveTax)(date)
  const medicareResolution = (rules.resolveMedicare ?? australianRuleRepository.resolveMedicare)(date)
  if (taxResolution.status === 'missing') throw new ProjectionRuleGapError('tax', date)
  if (medicareResolution.status === 'missing') throw new ProjectionRuleGapError('medicare', date)
  return {
    taxRules: taxResolution.value,
    medicareRules: medicareResolution.value,
  }
}
