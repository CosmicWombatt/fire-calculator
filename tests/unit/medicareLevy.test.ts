import { describe, expect, it } from 'vitest'

import { medicareRules2026_27 } from '../../src/rules/medicare/2026-27'
import { calculateIndividualMedicareLevy, calculateMedicareLevy } from '../../src/tax/calculateMedicareLevy'

describe('Medicare levy 2026-27', () => {
  it('charges $98.90 at $29,000 of single taxable income', () => {
    expect(calculateMedicareLevy(29_000, {
      relationshipStatus: 'single',
      householdTaxableIncome: 29_000,
    }, medicareRules2026_27)).toBeCloseTo(98.90, 10)
  })

  it('reads the individual and family phase-in rate from the supplied rules', () => {
    const rules = {
      ...medicareRules2026_27,
      phaseInRate: { ...medicareRules2026_27.phaseInRate, value: 0.05 },
    }
    expect(calculateIndividualMedicareLevy(29_000, rules)).toBeCloseTo(49.45, 10)
    expect(calculateMedicareLevy(30_000, {
      relationshipStatus: 'couple',
      householdTaxableIncome: 50_000,
    }, rules)).toBeCloseTo(82.86, 10)
  })

  it.each([
    [28_011, 0],
    [30_000, 198.9],
    [35_013, 700.20],
    [100_000, 2_000],
  ])('calculates the individual threshold boundary at %s', (income, expected) => {
    expect(calculateIndividualMedicareLevy(income, medicareRules2026_27)).toBeCloseTo(expected, 10)
  })

  it('applies the family threshold before allocating the household shade-in', () => {
    expect(calculateMedicareLevy(30_000, {
      relationshipStatus: 'couple',
      householdTaxableIncome: 47_000,
    }, medicareRules2026_27)).toBe(0)
    expect(calculateMedicareLevy(30_000, {
      relationshipStatus: 'couple',
      householdTaxableIncome: 50_000,
    }, medicareRules2026_27)).toBeCloseTo(165.72, 10)
  })
})
