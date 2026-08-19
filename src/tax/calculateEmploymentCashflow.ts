import type { ResidentIncomeTaxRuleSet } from '../rules/repository'
import { calculateResidentIncomeTax } from './calculateIncomeTax'

export interface EmploymentCashflowInputs {
  annualSalaryExcludingSuper: number
  annualBonus: number
  annualSalarySacrifice: number
  annualTaxDeductions: number
}

export interface EmploymentCashflowAmounts {
  salaryExcludingSuper: number
  bonus: number
  salarySacrifice: number
  taxDeductions: number
  effectiveAnnualTaxDeductions: number
  taxableEmploymentIncome: number
  grossCashIncome: number
  grossResidentIncomeTax: number
  lowIncomeTaxOffset: number
  workingAustraliansTaxOffset: number
  incomeTaxAfterOffsets: number
  medicareLevy: number
  netEmploymentCash: number
}

export interface EmploymentCashflowResult {
  annual: EmploymentCashflowAmounts
  monthly: EmploymentCashflowAmounts
}

export type MedicareLevyCalculator = (
  taxableEmploymentIncome: number,
) => number

function requireNonNegativeFinite(value: number, name: string): void {
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError(`${name} must be finite and non-negative`)
  }
}

function divideAmountsByTwelve(
  amounts: EmploymentCashflowAmounts,
): EmploymentCashflowAmounts {
  return {
    salaryExcludingSuper: amounts.salaryExcludingSuper / 12,
    bonus: amounts.bonus / 12,
    salarySacrifice: amounts.salarySacrifice / 12,
    taxDeductions: amounts.taxDeductions / 12,
    effectiveAnnualTaxDeductions: amounts.effectiveAnnualTaxDeductions / 12,
    taxableEmploymentIncome: amounts.taxableEmploymentIncome / 12,
    grossCashIncome: amounts.grossCashIncome / 12,
    grossResidentIncomeTax: amounts.grossResidentIncomeTax / 12,
    lowIncomeTaxOffset: amounts.lowIncomeTaxOffset / 12,
    workingAustraliansTaxOffset: amounts.workingAustraliansTaxOffset / 12,
    incomeTaxAfterOffsets: amounts.incomeTaxAfterOffsets / 12,
    medicareLevy: amounts.medicareLevy / 12,
    netEmploymentCash: amounts.netEmploymentCash / 12,
  }
}

export function calculateEmploymentCashflow(
  inputs: EmploymentCashflowInputs,
  taxRules: ResidentIncomeTaxRuleSet,
  calculateMedicareLevy: MedicareLevyCalculator,
): EmploymentCashflowResult {
  requireNonNegativeFinite(
    inputs.annualSalaryExcludingSuper,
    'annualSalaryExcludingSuper',
  )
  requireNonNegativeFinite(inputs.annualBonus, 'annualBonus')
  requireNonNegativeFinite(
    inputs.annualSalarySacrifice,
    'annualSalarySacrifice',
  )
  requireNonNegativeFinite(inputs.annualTaxDeductions, 'annualTaxDeductions')

  const grossCashIncome =
    inputs.annualSalaryExcludingSuper +
    inputs.annualBonus -
    inputs.annualSalarySacrifice

  if (grossCashIncome < 0) {
    throw new RangeError(
      'annualSalarySacrifice must not exceed salary and bonus cash income',
    )
  }

  const standardRule = taxRules.standardWorkExpenseDeduction.value
  const effectiveAnnualTaxDeductions = standardRule.enabled
    ? Math.max(inputs.annualTaxDeductions, Math.min(standardRule.maximum, grossCashIncome))
    : inputs.annualTaxDeductions
  const taxableEmploymentIncome = Math.max(
    0,
    grossCashIncome - effectiveAnnualTaxDeductions,
  )
  const medicareLevy = calculateMedicareLevy(taxableEmploymentIncome)
  requireNonNegativeFinite(medicareLevy, 'medicareLevy')
  const incomeTax = calculateResidentIncomeTax(taxableEmploymentIncome, taxRules, {
    netLabourIncome: taxableEmploymentIncome,
    effectiveAnnualTaxDeductions,
    medicareLevy,
  })

  const netEmploymentCash =
    grossCashIncome - incomeTax.totalTax
  const annual = {
    salaryExcludingSuper: inputs.annualSalaryExcludingSuper,
    bonus: inputs.annualBonus,
    salarySacrifice: inputs.annualSalarySacrifice,
    taxDeductions: inputs.annualTaxDeductions,
    effectiveAnnualTaxDeductions,
    taxableEmploymentIncome,
    grossCashIncome,
    grossResidentIncomeTax: incomeTax.grossIncomeTax,
    lowIncomeTaxOffset: incomeTax.lowIncomeTaxOffset,
    workingAustraliansTaxOffset: incomeTax.workingAustraliansTaxOffset,
    incomeTaxAfterOffsets: incomeTax.incomeTaxAfterOffsets,
    medicareLevy,
    netEmploymentCash,
  }

  for (const [name, value] of Object.entries(annual)) {
    if (!Number.isFinite(value)) {
      throw new RangeError(`${name} must be finite`)
    }
  }

  return {
    annual,
    monthly: divideAmountsByTwelve(annual),
  }
}
