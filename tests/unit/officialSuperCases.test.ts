import { describe, expect, it } from 'vitest'

import { superRules2026_27 } from '../../src/rules/super/2026-27'
import { calculateContributions } from '../../src/super/calculateContributions'
import { calculateDivision293 } from '../../src/super/calculateDivision293'

const rules2025_26 = {
  ...superRules2026_27,
  sgRate: { ...superRules2026_27.sgRate, value: 0.12 },
  generalConcessionalCap: { ...superRules2026_27.generalConcessionalCap, value: 30_000 },
  // The model works annually. Apply the $62,500 base across four quarters.
  maximumContributionBase: { ...superRules2026_27.maximumContributionBase, value: 250_000 },
}

function employmentInputs(salary: number, salarySacrifice = 0) {
  return {
    annualSalaryExcludingSuper: salary,
    annualBonus: 0,
    annualSalarySacrifice: salarySacrifice,
    bonusQualifiesForSuper: false,
  }
}

// Adapted from ATO Example 5 (https://www.ato.gov.au/businesses-and-organisations/super-for-employers/quarterly-super-to-30-june-2026/how-much-super-to-pay, last updated 25 Feb 2026): annualised, because the model works annually; the published example is one quarter ($62,500 MCB, $7,500 SG).
describe('2025–26 ATO super guarantee Example 5 (§9.1)', () => {
  it('annualises the $7,500 quarterly SG to $30,000', () => {
    const result = calculateContributions(employmentInputs(280_000), rules2025_26)

    expect(result.employerContribution).toBe(30_000)
  })
})

// Formula from official page (cap × 100 ÷ SG rate, rounded down to $10; https://www.ato.gov.au/tax-rates-and-codes/key-superannuation-rates-and-thresholds/super-guarantee, the source cited in src/rules/super/2026-27.ts).
describe('2026–27 super guarantee and maximum contribution base (§9.1)', () => {
  // $32,500 × 100 ÷ 12 rounds down to a $270,830 annual base.
  it.each([
    [300_000, 32_499.60],
    [270_830, 32_499.60],
    [270_820, 32_498.40],
    [100_000, 12_000],
  ])('on a $%d salary pays $%d in SG', (salary, expectedSg) => {
    const result = calculateContributions(employmentInputs(salary), superRules2026_27)

    expect(result.employerContribution).toBeCloseTo(expectedSg, 10)
  })
})

// Formula from official page (15% contributions tax; https://www.ato.gov.au/individuals-and-families/super-for-individuals-and-families/super/growing-and-keeping-track-of-your-super/caps-limits-and-tax-on-super-contributions/concessional-contributions-cap, last updated 2 Jul 2026).
describe('standard concessional contributions tax (§9.2)', () => {
  it.each([
    { salarySacrifice: 18_000, grossConcessional: 30_000, expectedTax: 4_500 },
    { salarySacrifice: 0, grossConcessional: 12_000, expectedTax: 1_800 },
  ])('charges $$expectedTax on $$grossConcessional gross contributions', ({ salarySacrifice, grossConcessional, expectedTax }) => {
    const result = calculateContributions(employmentInputs(100_000, salarySacrifice), superRules2026_27)

    expect(result.grossConcessional).toBe(grossConcessional)
    expect(result.standardContributionsTax).toBe(expectedTax)
  })
})

// ATO published (https://www.ato.gov.au/individuals-and-families/super-for-individuals-and-families/super/growing-and-keeping-track-of-your-super/caps-limits-and-tax-on-super-contributions/division-293-tax-on-concessional-contributions-by-high-income-earners, last updated 24 Aug 2026).
describe('ATO Division 293 worked example (§9.4)', () => {
  it('charges Jan $750 on $5,000 of taxable contributions', () => {
    const result = calculateDivision293(
      { taxableEmploymentIncome: 240_000, grossConcessional: 15_000 },
      rules2025_26,
    )

    expect(result.contributionsSubjectToDivision293).toBe(5_000)
    expect(result.division293Tax).toBe(750)
  })
})

// Formula from official page (https://www.ato.gov.au/individuals-and-families/super-for-individuals-and-families/super/growing-and-keeping-track-of-your-super/caps-limits-and-tax-on-super-contributions/division-293-tax-on-concessional-contributions-by-high-income-earners, last updated 24 Aug 2026).
describe('Division 293 formula (§9.4)', () => {
  it.each([
    { income: 260_000, contributions: 30_000, applies: true, taxable: 30_000, tax: 4_500 },
    { income: 235_000, contributions: 15_000, applies: false, taxable: 0, tax: 0 },
  ])('charges $$tax on $$income income and $$contributions contributions', ({ income, contributions, applies, taxable, tax }) => {
    const result = calculateDivision293(
      { taxableEmploymentIncome: income, grossConcessional: contributions },
      superRules2026_27,
    )

    expect(result.division293Applies).toBe(applies)
    expect(result.contributionsSubjectToDivision293).toBe(taxable)
    expect(result.division293Tax).toBe(tax)
  })
})
