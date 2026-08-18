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
  taxableEmploymentIncome: number
  grossCashIncome: number
  grossResidentIncomeTax: number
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
    taxableEmploymentIncome: amounts.taxableEmploymentIncome / 12,
    grossCashIncome: amounts.grossCashIncome / 12,
    grossResidentIncomeTax: amounts.grossResidentIncomeTax / 12,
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

  const taxableEmploymentIncome = Math.max(
    0,
    grossCashIncome - inputs.annualTaxDeductions,
  )
  const incomeTax = calculateResidentIncomeTax(
    taxableEmploymentIncome,
    taxRules,
  )
  const medicareLevy = calculateMedicareLevy(taxableEmploymentIncome)
  requireNonNegativeFinite(medicareLevy, 'medicareLevy')

  const netEmploymentCash =
    grossCashIncome - incomeTax.grossIncomeTax - medicareLevy
  const annual = {
    salaryExcludingSuper: inputs.annualSalaryExcludingSuper,
    bonus: inputs.annualBonus,
    salarySacrifice: inputs.annualSalarySacrifice,
    taxDeductions: inputs.annualTaxDeductions,
    taxableEmploymentIncome,
    grossCashIncome,
    grossResidentIncomeTax: incomeTax.grossIncomeTax,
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
