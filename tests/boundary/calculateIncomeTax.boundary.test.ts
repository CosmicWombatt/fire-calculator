import { describe, expect, it } from 'vitest'

import { medicareRules2026_27 } from '../../src/rules/medicare/2026-27'
import { australianRuleRepository } from '../../src/rules/repository'
import { residentIncomeTaxRules2026_27 } from '../../src/rules/tax/2026-27'
import { residentIncomeTaxRules2027_28 } from '../../src/rules/tax/2027-28'
import { calculateLowIncomeTaxOffset, calculateResidentIncomeTax } from '../../src/tax/calculateIncomeTax'
import { calculateMedicareLevy } from '../../src/tax/calculateMedicareLevy'

// Formula from official page (https://www.ato.gov.au/tax-rates-and-codes/tax-rates-australian-residents, last updated 13 Aug 2026).
describe.each([
  { taxableIncome: 18_199, expectedTax: 0 },
  { taxableIncome: 18_200, expectedTax: 0 },
  { taxableIncome: 18_201, expectedTax: 0.15 },
  { taxableIncome: 44_999, expectedTax: 4_019.85 },
  { taxableIncome: 45_000, expectedTax: 4_020 },
  { taxableIncome: 45_001, expectedTax: 4_020.3 },
  { taxableIncome: 134_999, expectedTax: 31_019.7 },
  { taxableIncome: 135_000, expectedTax: 31_020 },
  { taxableIncome: 135_001, expectedTax: 31_020.37 },
  { taxableIncome: 189_999, expectedTax: 51_369.63 },
  { taxableIncome: 190_000, expectedTax: 51_370 },
  { taxableIncome: 190_001, expectedTax: 51_370.45 },
])('2026–27 threshold: $taxableIncome', ({ taxableIncome, expectedTax }) => {
  it(`calculates $${expectedTax} gross income tax`, () => {
    const result = calculateResidentIncomeTax(
      taxableIncome,
      residentIncomeTaxRules2026_27,
    )

    expect(result.grossIncomeTax).toBeCloseTo(expectedTax, 10)
  })
})

// Formula from official page (https://www.ato.gov.au/tax-rates-and-codes/tax-rates-australian-residents, last updated 13 Aug 2026), with the MODEL §7.3 zero floor.
describe('2026–27 resident tax at the rule-table floor', () => {
  it.each([
    [-1, 0],
    [0, 0],
    [1, 0],
  ])('calculates 2026–27 gross tax at the rule-table floor neighbour $%i', (income, expectedTax) => {
    expect(
      calculateResidentIncomeTax(income, residentIncomeTaxRules2026_27).grossIncomeTax,
    ).toBeCloseTo(expectedTax, 6)
  })
})

// Formula from Act C2025A00028 (https://www.legislation.gov.au/C2025A00028/latest), with the MODEL §7.3 zero floor.
describe('2027–28 resident tax bracket boundaries', () => {
  it.each([
    [-1, 0],
    [0, 0],
    [1, 0],
    [18_199, 0],
    [18_200, 0],
    [18_201, 0.14],
    [44_999, 3_751.86],
    [45_000, 3_752],
    [45_001, 3_752.30],
    [134_999, 30_751.70],
    [135_000, 30_752],
    [135_001, 30_752.37],
    [189_999, 51_101.63],
    [190_000, 51_102],
    [190_001, 51_102.45],
  ])('calculates 2027–28 gross tax at taxable income $%i', (income, expectedTax) => {
    expect(
      calculateResidentIncomeTax(income, residentIncomeTaxRules2027_28).grossIncomeTax,
    ).toBeCloseTo(expectedTax, 6)
  })
})

// Formula from Act C2025A00028 (https://www.legislation.gov.au/C2025A00028/latest), effective-date provisions.
describe('2027 resident tax schedule switch', () => {
  it.each([
    ['2027-06-30', '2026-07-01', 0.15],
    ['2027-07-01', '2027-07-01', 0.14],
  ] as const)('resolves the resident tax schedule on %s', (date, effectiveFrom, expectedRate) => {
    const resolved = australianRuleRepository.resolveTax(date)

    if (resolved.status === 'missing') throw new Error(`Tax rules unavailable on ${date}`)
    expect(resolved.value.residentRates.metadata.effectiveFrom).toBe(effectiveFrom)
    expect(resolved.value.residentRates.value[1]?.marginalRate).toBeCloseTo(expectedRate, 6)
  })
})

// Formula from official ATO page (https://www.ato.gov.au/individuals-and-families/income-deductions-offsets-and-records/tax-offsets/low-income-tax-offset, last updated 8 Jun 2026).
describe('2026–27 Low Income Tax Offset threshold neighbours', () => {
  it.each([
    [37_499, 700],
    [37_500, 700],
    [37_501, 699.95],
    [44_999, 325.05],
    [45_000, 325],
    [45_001, 324.985],
    [66_666, 0.01],
    [66_667, 0],
    [66_668, 0],
  ])('calculates LITO at taxable income $%i', (income, expectedOffset) => {
    expect(
      calculateLowIncomeTaxOffset(income, residentIncomeTaxRules2026_27),
    ).toBeCloseTo(expectedOffset, 6)
  })
})

// MODEL §7.6 formula with the 2026–27 rule values (thresholds from Act C2026A00058, https://www.legislation.gov.au/C2026A00058/latest). At exactly $35,013 the levy is the shade-in amount, $700.20, as on the ATO page (at or below the upper threshold) and under the Act's 35,013.75 shade-out point (user decision, M2b).
describe('2026–27 single Medicare levy threshold neighbours', () => {
  it.each([
    [28_010, 0],
    [28_011, 0],
    [28_012, 0.10],
    [35_012, 700.10],
    [35_013, 700.20],
    [35_013.5, 700.25],
    [35_014, 700.28],
  ])('calculates Medicare levy at taxable income $%i', (income, expectedLevy) => {
    expect(calculateMedicareLevy(income, {
      relationshipStatus: 'single',
      householdTaxableIncome: income,
    }, medicareRules2026_27)).toBeCloseTo(expectedLevy, 6)
  })
})

// MODEL §7.6 couple formula with the 2026–27 rule values (thresholds from Act C2026A00058, https://www.legislation.gov.au/C2026A00058/latest).
describe('2026–27 couple Medicare levy family reduction', () => {
  it.each([
    [30_000, 20_000, 50_000, 165.72, 0],
    [27_237, 20_000, 47_237, 0, 0],
    [27_238, 20_000, 47_238, 0, 0],
    [30_000, 17_239, 47_239, 0.06350684815512606, 0],
  ])('calculates each levy with taxable incomes $%i and $%i', (incomeA, incomeB, householdIncome, expectedA, expectedB) => {
    const context = {
      relationshipStatus: 'couple',
      householdTaxableIncome: householdIncome,
    } as const

    expect(calculateMedicareLevy(incomeA, context, medicareRules2026_27)).toBeCloseTo(expectedA, 6)
    expect(calculateMedicareLevy(incomeB, context, medicareRules2026_27)).toBeCloseTo(expectedB, 6)
  })
})
