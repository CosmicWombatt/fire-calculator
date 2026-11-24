import type { ResidentIncomeTaxRuleSet, MedicareRuleSet } from '../rules/repository'
import { superRules2026_27 } from '../rules/super/2026-27'
import { residentIncomeTaxRules2026_27 } from '../rules/tax/2026-27'
import { calculateIndividualMedicareLevy, calculateMedicareLevy } from '../tax/calculateMedicareLevy'
import { annualEffectiveRateToMonthly } from './returns'

export interface ReturnDecomposition {
  incomeReturnRate: number
  capitalGrowthRate: number
  frankingCreditRateOnBalance: number
}

export interface MarginalInvestmentTaxRate {
  incomeTaxRate: number
  medicareRate: number
}

export interface InvestmentIncomeReturn {
  afterTaxIncomeRate: number
  incomeTaxDragRate: number
}

export function decomposeInvestmentReturn(
  annualReturnAfterFeesBeforeTax: number,
  incomeReturnShare: number,
  frankingCreditRate: number,
): ReturnDecomposition {
  if (!Number.isFinite(annualReturnAfterFeesBeforeTax)) throw new RangeError('annualReturnAfterFeesBeforeTax must be finite')
  if (annualReturnAfterFeesBeforeTax <= -1) throw new RangeError('annualReturnAfterFeesBeforeTax must be greater than -1')
  return splitInvestmentReturn(annualReturnAfterFeesBeforeTax, incomeReturnShare, frankingCreditRate)
}

export function decomposeMonthlyInvestmentReturn(
  annualReturnAfterFeesBeforeTax: number,
  incomeReturnShare: number,
  frankingCreditRate: number,
): ReturnDecomposition & { monthlyGrossReturnRate: number } {
  if (!Number.isFinite(annualReturnAfterFeesBeforeTax)) throw new RangeError('annualReturnAfterFeesBeforeTax must be finite')
  if (annualReturnAfterFeesBeforeTax <= -1) throw new RangeError('annualReturnAfterFeesBeforeTax must be greater than -1')
  const monthlyGrossReturnRate = annualEffectiveRateToMonthly(annualReturnAfterFeesBeforeTax)
  return {
    monthlyGrossReturnRate,
    ...splitInvestmentReturn(monthlyGrossReturnRate, incomeReturnShare, frankingCreditRate),
  }
}

function splitInvestmentReturn(
  totalReturnRate: number,
  incomeReturnShare: number,
  frankingCreditRate: number,
): ReturnDecomposition {
  for (const [name, value] of [['incomeReturnShare', incomeReturnShare], ['frankingCreditRate', frankingCreditRate]] as const) {
    if (!Number.isFinite(value)) throw new RangeError(`${name} must be finite`)
    if (value < 0 || value > 1) throw new RangeError(`${name} must be between 0 and 1`)
  }
  const incomeReturnRate = Math.max(0, totalReturnRate * incomeReturnShare)
  return {
    incomeReturnRate,
    capitalGrowthRate: totalReturnRate - incomeReturnRate,
    frankingCreditRateOnBalance: incomeReturnRate * frankingCreditRate,
  }
}

export function calculateMarginalInvestmentTaxRate(
  taxableNonInvestmentIncome: number,
  householdTaxableNonInvestmentIncome: number,
  relationshipStatus: 'single' | 'couple',
  taxRules: ResidentIncomeTaxRuleSet,
  medicareRules: MedicareRuleSet,
): MarginalInvestmentTaxRate {
  const income = Math.max(0, taxableNonInvestmentIncome)
  let incomeTaxRate = 0
  for (const bracket of taxRules.residentRates.value) {
    if (bracket.threshold <= income) incomeTaxRate = bracket.marginalRate
  }
  // A one-dollar finite difference preserves the dated low-income/family shade-in
  // rules while remaining independent of investment balance.
  const levy = (value: number, household: number) => relationshipStatus === 'single'
    ? calculateIndividualMedicareLevy(value, medicareRules)
    : calculateMedicareLevy(value, { relationshipStatus, householdTaxableIncome: household }, medicareRules)
  const medicareRate = Math.max(0, levy(income + 1, householdTaxableNonInvestmentIncome + 1) - levy(income, householdTaxableNonInvestmentIncome))
  return { incomeTaxRate, medicareRate }
}

export function calculatePersonNonSuperEffectiveReturn(
  decomposition: ReturnDecomposition,
  tax: MarginalInvestmentTaxRate,
  inflation: number,
): { effectiveReturn: number; incomeTaxDragRate: number; estimatedCgtDragRate: number } {
  const income = calculatePersonInvestmentIncomeReturn(decomposition, tax)
  // One future-CGT accrual method applies to every projected gain. It uses
  // inflation as the future cost-base proxy and deliberately excludes embedded
  // gains in the opening balance and any transaction-level tax on withdrawal.
  const realCapitalGainRate = Math.max(0, decomposition.capitalGrowthRate - inflation)
  const estimatedCgtDragRate = realCapitalGainRate * calculateFutureCgtTaxRate(tax)
  return {
    effectiveReturn: income.afterTaxIncomeRate + decomposition.capitalGrowthRate - estimatedCgtDragRate,
    incomeTaxDragRate: income.incomeTaxDragRate,
    estimatedCgtDragRate,
  }
}

export function calculatePersonInvestmentIncomeReturn(
  decomposition: ReturnDecomposition,
  tax: MarginalInvestmentTaxRate,
): InvestmentIncomeReturn {
  const grossedUpIncomeRate =
    decomposition.incomeReturnRate +
    decomposition.frankingCreditRateOnBalance
  const incomeTaxDragRate =
    grossedUpIncomeRate * (tax.incomeTaxRate + tax.medicareRate) -
    decomposition.frankingCreditRateOnBalance

  return {
    afterTaxIncomeRate: decomposition.incomeReturnRate - incomeTaxDragRate,
    incomeTaxDragRate,
  }
}

export function calculateFutureCgtTaxRate(
  tax: MarginalInvestmentTaxRate,
): number {
  return Math.max(tax.incomeTaxRate, residentIncomeTaxRules2026_27.minimumCapitalGainsTaxRate.value) + tax.medicareRate
}

export function calculateHouseholdNonSuperEffectiveReturn(
  decomposition: ReturnDecomposition,
  taxByPerson: Readonly<Record<string, MarginalInvestmentTaxRate>>,
  ownershipShareByPerson: Readonly<Record<string, number>>,
  inflation: number,
): number {
  return Object.entries(ownershipShareByPerson).reduce((sum, [personId, share]) => {
    const tax = taxByPerson[personId]
    if (tax === undefined) throw new RangeError(`Missing investment tax context for person ${personId}`)
    return sum + share * calculatePersonNonSuperEffectiveReturn(decomposition, tax, inflation).effectiveReturn
  }, 0)
}

export function calculateHouseholdNonSuperReturnDetail(
  decomposition: ReturnDecomposition,
  taxByPerson: Readonly<Record<string, MarginalInvestmentTaxRate>>,
  ownershipShareByPerson: Readonly<Record<string, number>>,
  inflation: number,
): { effectiveReturn: number; incomeTaxDragRate: number; estimatedCgtDragRate: number } {
  return Object.entries(ownershipShareByPerson).reduce((total, [personId, share]) => {
    const tax = taxByPerson[personId]
    if (tax === undefined) throw new RangeError(`Missing investment tax context for person ${personId}`)
    const person = calculatePersonNonSuperEffectiveReturn(decomposition, tax, inflation)
    return {
      effectiveReturn: total.effectiveReturn + share * person.effectiveReturn,
      incomeTaxDragRate: total.incomeTaxDragRate + share * person.incomeTaxDragRate,
      estimatedCgtDragRate: total.estimatedCgtDragRate + share * person.estimatedCgtDragRate,
    }
  }, { effectiveReturn: 0, incomeTaxDragRate: 0, estimatedCgtDragRate: 0 })
}

export function calculateSuperEffectiveReturns(
  decomposition: ReturnDecomposition,
): { accumulation: number; retirement: number; incomeTaxDragRate: number; cgtDragRate: number } {
  const incomeTaxDragRate =
    superRules2026_27.accumulationEarningsTaxRate.value *
      (decomposition.incomeReturnRate + decomposition.frankingCreditRateOnBalance) -
    decomposition.frankingCreditRateOnBalance
  const cgtDragRate = Math.max(0, decomposition.capitalGrowthRate) * superRules2026_27.accumulationCapitalGainsDragRate.value
  return {
    accumulation: decomposition.incomeReturnRate + decomposition.capitalGrowthRate - incomeTaxDragRate - cgtDragRate,
    retirement: decomposition.incomeReturnRate + decomposition.capitalGrowthRate + decomposition.frankingCreditRateOnBalance,
    incomeTaxDragRate,
    cgtDragRate,
  }
}
