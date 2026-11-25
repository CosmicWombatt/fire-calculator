import { describe, expect, it } from 'vitest'

import { medicareRules2026_27 } from '../../src/rules/medicare/2026-27'
import { residentIncomeTaxRules2026_27 } from '../../src/rules/tax/2026-27'
import { residentIncomeTaxRules2027_28 } from '../../src/rules/tax/2027-28'
import { calculateEmploymentCashflow } from '../../src/tax/calculateEmploymentCashflow'
import { calculateGrossResidentIncomeTax } from '../../src/tax/calculateIncomeTax'
import { calculateMedicareLevy } from '../../src/tax/calculateMedicareLevy'

const noMedicareLevy = () => 0

// ATO published (https://www.ato.gov.au/tax-rates-and-codes/tax-rates-australian-residents, last updated 13 Aug 2026).
describe('2026–27 ATO resident tax schedule', () => {
  it.each([
    [18_200, 0],
    [45_000, 4_020],
    [135_000, 31_020],
    [190_000, 51_370],
    [200_000, 55_870],
  ])('calculates gross tax at taxable income $%i', (income, expectedTax) => {
    expect(
      calculateGrossResidentIncomeTax(income, residentIncomeTaxRules2026_27),
    ).toBeCloseTo(expectedTax, 6)
  })
})

// Formula from Act C2026A00049 Sch 4 (https://www.legislation.gov.au/C2026A00049/latest), as modelled in MODEL §7.1.
describe('2026–27 standard work-expense deduction', () => {
  it.each([
    [60_000, 0, 59_000],
    [60_000, 600, 59_000],
    [60_000, 1_000, 59_000],
    [60_000, 1_500, 58_500],
    [700, 0, 0],
  ])('calculates taxable employment income on salary $%i with $%i in user deductions', (salary, deductions, expectedIncome) => {
    const { annual } = calculateEmploymentCashflow({
      annualSalaryExcludingSuper: salary,
      annualBonus: 0,
      annualSalarySacrifice: 0,
      annualTaxDeductions: deductions,
    }, residentIncomeTaxRules2026_27, noMedicareLevy)

    expect(annual.taxableEmploymentIncome).toBeCloseTo(expectedIncome, 6)
  })
})

// Formula from Act C2026A00049 Sch 3 (https://www.legislation.gov.au/C2026A00049/latest), with the post-LITO limit in MODEL §7.5.
describe('Working Australians Tax Offset on employment income', () => {
  it('applies zero WATO in 2026–27 at a $60,000 salary', () => {
    const { annual } = calculateEmploymentCashflow({
      annualSalaryExcludingSuper: 60_000,
      annualBonus: 0,
      annualSalarySacrifice: 0,
      annualTaxDeductions: 0,
    }, residentIncomeTaxRules2026_27, noMedicareLevy)

    expect(annual.workingAustraliansTaxOffset).toBeCloseTo(0, 6)
  })

  it.each([
    { salary: 60_000, taxable: 59_000, grossTax: 7_952, lito: 115, wato: 250, afterOffsets: 7_587 },
    { salary: 25_000, taxable: 24_000, grossTax: 812, lito: 700, wato: 112, afterOffsets: 0 },
    { salary: 26_000, taxable: 25_000, grossTax: 952, lito: 700, wato: 250, afterOffsets: 2 },
    // The nominal LITO exceeds the gross tax, so only $112 is applied.
    { salary: 20_000, taxable: 19_000, grossTax: 112, lito: 112, wato: 0, afterOffsets: 0 },
  ])('applies $wato WATO in 2027–28 at a $$salary salary', ({ salary, taxable, grossTax, lito, wato, afterOffsets }) => {
    const { annual } = calculateEmploymentCashflow({
      annualSalaryExcludingSuper: salary,
      annualBonus: 0,
      annualSalarySacrifice: 0,
      annualTaxDeductions: 0,
    }, residentIncomeTaxRules2027_28, noMedicareLevy)

    expect(annual.taxableEmploymentIncome).toBeCloseTo(taxable, 6)
    expect(annual.grossResidentIncomeTax).toBeCloseTo(grossTax, 6)
    expect(annual.lowIncomeTaxOffset).toBeCloseTo(lito, 6)
    expect(annual.workingAustraliansTaxOffset).toBeCloseTo(wato, 6)
    expect(annual.incomeTaxAfterOffsets).toBeCloseTo(afterOffsets, 6)
  })
})

// ATO published (https://www.ato.gov.au/individuals-and-families/medicare-and-private-health-insurance/medicare-levy/medicare-levy-reduction/medicare-levy-reduction-for-low-income-earners, last updated 30 Jun 2026).
describe('ATO Medicare levy reduction for a single low-income earner', () => {
  it('charges $98.90 on $29,000 using the carried-forward 2026–27 rules', () => {
    expect(calculateMedicareLevy(29_000, {
      relationshipStatus: 'single',
      householdTaxableIncome: 29_000,
    }, medicareRules2026_27)).toBeCloseTo(98.90, 6)
  })
})
