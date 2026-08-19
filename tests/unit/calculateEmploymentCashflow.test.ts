import { describe, expect, it, vi } from 'vitest'

import { residentIncomeTaxRules2026_27 } from '../../src/rules/tax/2026-27'
import {
  calculateEmploymentCashflow,
  type EmploymentCashflowInputs,
} from '../../src/tax/calculateEmploymentCashflow'

const noMedicareLevy = () => 0

function inputs(
  overrides: Partial<EmploymentCashflowInputs> = {},
): EmploymentCashflowInputs {
  return {
    annualSalaryExcludingSuper: 100_000,
    annualBonus: 0,
    annualSalarySacrifice: 0,
    annualTaxDeductions: 0,
    ...overrides,
  }
}

describe('calculateEmploymentCashflow', () => {
  it('calculates a normal annual salary scenario', () => {
    const result = calculateEmploymentCashflow(
      inputs(),
      residentIncomeTaxRules2026_27,
      noMedicareLevy,
    )

    // The $1,000 standard deduction reduces taxable income.
    expect(result.annual.taxableEmploymentIncome).toBe(99_000)
    expect(result.annual.grossCashIncome).toBe(100_000)
    expect(result.annual.grossResidentIncomeTax).toBe(20_220)
    expect(result.annual.netEmploymentCash).toBe(79_780)
  })

  it('adds bonus to taxable and gross cash income', () => {
    const result = calculateEmploymentCashflow(
      inputs({ annualBonus: 10_000 }),
      residentIncomeTaxRules2026_27,
      noMedicareLevy,
    )

    // Tax is $4,020 + 30% of ($110,000 - $45,000) = $23,520.
    expect(result.annual.taxableEmploymentIncome).toBe(109_000)
    expect(result.annual.grossCashIncome).toBe(110_000)
    expect(result.annual.grossResidentIncomeTax).toBe(23_220)
    expect(result.annual.netEmploymentCash).toBe(86_780)
  })

  it('subtracts salary sacrifice from taxable and gross cash income', () => {
    const result = calculateEmploymentCashflow(
      inputs({ annualSalarySacrifice: 10_000 }),
      residentIncomeTaxRules2026_27,
      noMedicareLevy,
    )

    // Tax is $4,020 + 30% of ($90,000 - $45,000) = $17,520.
    expect(result.annual.taxableEmploymentIncome).toBe(89_000)
    expect(result.annual.grossCashIncome).toBe(90_000)
    expect(result.annual.grossResidentIncomeTax).toBe(17_220)
    expect(result.annual.netEmploymentCash).toBe(72_780)
  })

  it('subtracts deductions from taxable income but not gross cash income', () => {
    const result = calculateEmploymentCashflow(
      inputs({ annualTaxDeductions: 10_000 }),
      residentIncomeTaxRules2026_27,
      noMedicareLevy,
    )

    expect(result.annual.taxableEmploymentIncome).toBe(90_000)
    expect(result.annual.grossCashIncome).toBe(100_000)
    expect(result.annual.grossResidentIncomeTax).toBe(17_520)
    expect(result.annual.netEmploymentCash).toBe(82_480)
  })

  it('clamps taxable employment income at zero', () => {
    const result = calculateEmploymentCashflow(
      inputs({
        annualSalaryExcludingSuper: 20_000,
        annualBonus: 5_000,
        annualSalarySacrifice: 5_000,
        annualTaxDeductions: 30_000,
      }),
      residentIncomeTaxRules2026_27,
      noMedicareLevy,
    )

    expect(result.annual.taxableEmploymentIncome).toBe(0)
    expect(result.annual.grossResidentIncomeTax).toBe(0)
    expect(result.annual.grossCashIncome).toBe(20_000)
  })

  it('uses a separately supplied Medicare levy calculation', () => {
    const medicareLevy = vi.fn(() => 2_000)
    const result = calculateEmploymentCashflow(
      inputs(),
      residentIncomeTaxRules2026_27,
      medicareLevy,
    )

    expect(medicareLevy).toHaveBeenCalledWith(99_000)
    expect(result.annual.medicareLevy).toBe(2_000)
    expect(result.annual.netEmploymentCash).toBe(77_780)
  })

  it('divides every annual modelled amount by twelve', () => {
    const result = calculateEmploymentCashflow(
      inputs({
        annualSalaryExcludingSuper: 120_000,
        annualBonus: 12_000,
        annualSalarySacrifice: 6_000,
        annualTaxDeductions: 6_000,
      }),
      residentIncomeTaxRules2026_27,
      () => 2_400,
    )

    // Independently worked annual values: taxable $120,000, gross cash
    // $126,000, tax $26,520, levy $2,400, net cash $97,080.
    expect(result.monthly).toEqual({
      salaryExcludingSuper: 10_000,
      bonus: 1_000,
      salarySacrifice: 500,
      taxDeductions: 500,
      effectiveAnnualTaxDeductions: 500,
      taxableEmploymentIncome: 10_000,
      grossCashIncome: 10_500,
      grossResidentIncomeTax: 2_210,
      lowIncomeTaxOffset: 0,
      workingAustraliansTaxOffset: 0,
      incomeTaxAfterOffsets: 2_210,
      medicareLevy: 200,
      netEmploymentCash: 8_090,
    })
  })

  it('has no YTD or partial-year proration input or behaviour', () => {
    const result = calculateEmploymentCashflow(
      inputs({ annualSalaryExcludingSuper: 120_000 }),
      residentIncomeTaxRules2026_27,
      noMedicareLevy,
    )

    expect(result.annual.salaryExcludingSuper).toBe(120_000)
    expect(result.monthly.salaryExcludingSuper).toBe(10_000)
  })

  it('rejects invalid amounts and an invalid Medicare result', () => {
    expect(() =>
      calculateEmploymentCashflow(
        inputs({ annualSalarySacrifice: 100_001 }),
        residentIncomeTaxRules2026_27,
        noMedicareLevy,
      ),
    ).toThrow(RangeError)
    expect(() =>
      calculateEmploymentCashflow(
        inputs(),
        residentIncomeTaxRules2026_27,
        () => Number.NaN,
      ),
    ).toThrow(RangeError)
  })
})
