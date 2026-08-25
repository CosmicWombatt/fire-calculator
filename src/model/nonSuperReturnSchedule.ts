import { australianRuleRepository, type MedicareRuleSet, type ResidentIncomeTaxRuleSet, type RuleResolution } from '../rules/repository'
import type { FireInputs, ISODate } from '../types/inputs'
import { lastDayOfMonth } from './dates'
import { calculateHouseholdNonSuperReturnDetail, calculateMarginalInvestmentTaxRate, decomposeInvestmentReturn } from './investmentTax'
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
  const annual = calculateHouseholdNonSuperReturnDetail(
    decomposeInvestmentReturn(inputs.assumptions.nonSuperNominalReturnAfterFeesBeforeTax, inputs.assumptions.incomeReturnShare, inputs.assumptions.frankingCreditRate),
    taxByPerson,
    inputs.nonSuper.ownershipShareByPerson,
    inputs.assumptions.inflation,
  )
  const monthlyEffectiveReturn = annualEffectiveRateToMonthly(annual.effectiveReturn)
  return {
    month,
    monthlyEffectiveReturn,
    monthlyIncomeTaxDragRate: annualRateComponentToMonthly(annual.incomeTaxDragRate, annual.effectiveReturn, monthlyEffectiveReturn),
    monthlyEstimatedCgtDragRate: annualRateComponentToMonthly(annual.estimatedCgtDragRate, annual.effectiveReturn, monthlyEffectiveReturn),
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
  const date = lastDayOfMonth(month)
  const taxResolution = (rules.resolveTax ?? australianRuleRepository.resolveTax)(date)
  const medicareResolution = (rules.resolveMedicare ?? australianRuleRepository.resolveMedicare)(date)
  if (taxResolution.status === 'missing' || medicareResolution.status === 'missing') {
    throw new RangeError(`Missing investment-tax rules for ${date}`)
  }
  return calculateNonSuperMonthlyReturn(inputs, month, taxResolution.value, medicareResolution.value, {}, 0)
}
