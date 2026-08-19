import { describe, expect, it } from 'vitest'

import { medicareRules2026_27 } from '../../src/rules/medicare/2026-27'
import { calculateIndividualMedicareLevy, calculateMedicareLevy } from '../../src/tax/calculateMedicareLevy'

describe('Medicare levy 2026-27', () => {
  it.each([
    [28_011, 0],
    [30_000, 198.9],
    [35_013, 700.26],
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
