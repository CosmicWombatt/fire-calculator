import { describe, expect, it } from 'vitest'

import { superRules2026_27 } from '../../src/rules/super/2026-27'
import { calculateDivision293 } from '../../src/super/calculateDivision293'

describe('calculateDivision293', () => {
  it('does not apply below the combined threshold', () => {
    const result = calculateDivision293(
      { taxableEmploymentIncome: 220_000, grossConcessional: 29_999 },
      superRules2026_27,
    )

    expect(result.combinedIncomeAndContributions).toBe(249_999)
    expect(result.division293Applies).toBe(false)
    expect(result.amountAboveThreshold).toBe(0)
    expect(result.division293Tax).toBe(0)
  })

  it('does not apply exactly at the combined threshold', () => {
    const result = calculateDivision293(
      { taxableEmploymentIncome: 220_000, grossConcessional: 30_000 },
      superRules2026_27,
    )

    expect(result.combinedIncomeAndContributions).toBe(250_000)
    expect(result.division293Applies).toBe(false)
    expect(result.division293Tax).toBe(0)
  })

  it('taxes one dollar when combined income is one dollar above threshold', () => {
    const result = calculateDivision293(
      { taxableEmploymentIncome: 220_000, grossConcessional: 30_001 },
      superRules2026_27,
    )

    expect(result.division293Applies).toBe(true)
    expect(result.amountAboveThreshold).toBe(1)
    expect(result.contributionsSubjectToDivision293).toBe(1)
    expect(result.division293Tax).toBe(0.15)
  })

  it('uses the amount above threshold when it is less than contributions', () => {
    const result = calculateDivision293(
      { taxableEmploymentIncome: 240_000, grossConcessional: 20_000 },
      superRules2026_27,
    )

    // Excess is $10,000, less than $20,000 contributions; tax is 15% of $10,000.
    expect(result.amountAboveThreshold).toBe(10_000)
    expect(result.contributionsSubjectToDivision293).toBe(10_000)
    expect(result.division293Tax).toBe(1_500)
  })

  it('uses contributions when they are less than the amount above threshold', () => {
    const result = calculateDivision293(
      { taxableEmploymentIncome: 300_000, grossConcessional: 10_000 },
      superRules2026_27,
    )

    // Excess is $60,000, so all $10,000 contributions are taxed at 15%.
    expect(result.amountAboveThreshold).toBe(60_000)
    expect(result.contributionsSubjectToDivision293).toBe(10_000)
    expect(result.division293Tax).toBe(1_500)
  })

  it('limits very-high-income tax to the concessional contributions', () => {
    const result = calculateDivision293(
      { taxableEmploymentIncome: 1_000_000, grossConcessional: 32_500 },
      superRules2026_27,
    )

    expect(result.contributionsSubjectToDivision293).toBe(32_500)
    expect(result.division293Tax).toBe(4_875)
  })

  it('produces no tax with zero concessional contributions', () => {
    const result = calculateDivision293(
      { taxableEmploymentIncome: 300_000, grossConcessional: 0 },
      superRules2026_27,
    )

    // The specified combined threshold condition is true, but no contribution
    // exists on which to impose the additional tax.
    expect(result.division293Applies).toBe(true)
    expect(result.contributionsSubjectToDivision293).toBe(0)
    expect(result.division293Tax).toBe(0)
  })

  it('rejects non-finite or negative inputs', () => {
    expect(() =>
      calculateDivision293(
        { taxableEmploymentIncome: Number.NaN, grossConcessional: 10_000 },
        superRules2026_27,
      ),
    ).toThrow(RangeError)
    expect(() =>
      calculateDivision293(
        { taxableEmploymentIncome: 200_000, grossConcessional: -1 },
        superRules2026_27,
      ),
    ).toThrow(RangeError)
  })
})
