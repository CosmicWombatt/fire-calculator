import { describe, expect, it } from 'vitest'

import { superRules2026_27 } from '../../src/rules/super/2026-27'
import {
  calculateContributions,
  calculateMaximumModelledExtraContribution,
  type SuperContributionInputs,
} from '../../src/super/calculateContributions'

function inputs(
  overrides: Partial<SuperContributionInputs> = {},
): SuperContributionInputs {
  return {
    annualSalaryExcludingSuper: 100_000,
    annualBonus: 0,
    annualSalarySacrifice: 0,
    bonusQualifiesForSuper: false,
    ...overrides,
  }
}

describe('calculateContributions', () => {
  it('uses the rule-set SG rate when no employer rate is supplied', () => {
    const result = calculateContributions(inputs(), superRules2026_27)

    // $100,000 * 12% = $12,000.
    expect(result.employerSuperRate).toBe(0.12)
    expect(result.employerContribution).toBe(12_000)
  })

  it('uses a custom employer super rate when supplied', () => {
    const result = calculateContributions(
      inputs({ employerSuperRate: 0.1 }),
      superRules2026_27,
    )

    expect(result.employerSuperRate).toBe(0.1)
    expect(result.employerContribution).toBe(10_000)
  })

  it('includes a qualifying bonus in SG earnings', () => {
    const result = calculateContributions(
      inputs({ annualBonus: 20_000, bonusQualifiesForSuper: true }),
      superRules2026_27,
    )

    // ($100,000 + $20,000) * 12% = $14,400.
    expect(result.qualifyingEarnings).toBe(120_000)
    expect(result.employerContribution).toBe(14_400)
  })

  it('excludes a non-qualifying bonus from SG earnings', () => {
    const result = calculateContributions(
      inputs({ annualBonus: 20_000, bonusQualifiesForSuper: false }),
      superRules2026_27,
    )

    expect(result.qualifyingEarnings).toBe(100_000)
    expect(result.employerContribution).toBe(12_000)
  })

  it('limits employer contributions using the maximum contribution base', () => {
    const result = calculateContributions(
      inputs({ annualSalaryExcludingSuper: 300_000 }),
      superRules2026_27,
    )

    // $270,830 * 12% = $32,499.60.
    expect(result.employerContribution).toBeCloseTo(32_499.6, 10)
    expect(result.additionalConcessionalContributionHeadroom).toBeCloseTo(
      0.4,
      10,
    )
  })

  it('applies contributions tax exactly once', () => {
    const result = calculateContributions(
      inputs({ annualSalarySacrifice: 8_000 }),
      superRules2026_27,
    )

    // Gross $20,000; tax $3,000; net $17,000.
    expect(result.grossConcessional).toBe(20_000)
    expect(result.standardContributionsTax).toBe(3_000)
    expect(result.netConcessional).toBe(17_000)
  })

  it('reports positive projected full-year contribution headroom', () => {
    const result = calculateContributions(inputs(), superRules2026_27)

    expect(result.additionalConcessionalContributionHeadroom).toBe(20_500)
    expect(result.capExcess).toBe(0)
  })

  it('reports cap excess without capping gross contributions', () => {
    const result = calculateContributions(
      inputs({ annualSalarySacrifice: 25_000 }),
      superRules2026_27,
    )

    expect(result.grossConcessional).toBe(37_000)
    expect(result.netConcessional).toBe(31_450)
    expect(result.additionalConcessionalContributionHeadroom).toBe(0)
    expect(result.capExcess).toBe(4_500)
  })

  it.each([
    ['default SG without bonus', {}, 20_500],
    ['qualifying bonus', { annualBonus: 20_000, bonusQualifiesForSuper: true }, 18_100],
    ['non-qualifying bonus', { annualBonus: 20_000, bonusQualifiesForSuper: false }, 20_500],
    ['employer rate override', { employerSuperRate: 0.1 }, 22_500],
  ])('calculates the maximum modelled extra contribution for %s', (_name, overrides, expected) => {
    expect(calculateMaximumModelledExtraContribution(inputs(overrides), superRules2026_27)).toBe(expected)
  })

  it('applies the maximum contribution base to the maximum extra contribution', () => {
    expect(calculateMaximumModelledExtraContribution(
      inputs({ annualSalaryExcludingSuper: 300_000 }),
      superRules2026_27,
    )).toBeCloseTo(0.4, 10)
  })

  it.each([
    {
      label: 'includes a qualifying bonus below the maximum contribution base',
      salary: 200_000,
      bonus: 50_000,
      bonusQualifiesForSuper: true,
      employerContribution: 30_000,
      maximumExtraContribution: 2_500,
    },
    {
      label: 'caps a qualifying bonus that crosses the maximum contribution base',
      salary: 250_000,
      bonus: 50_000,
      bonusQualifiesForSuper: true,
      employerContribution: 32_499.6,
      maximumExtraContribution: 0.4,
    },
    {
      label: 'does not add a qualifying bonus when salary is exactly at the maximum contribution base',
      salary: 270_830,
      bonus: 50_000,
      bonusQualifiesForSuper: true,
      employerContribution: 32_499.6,
      maximumExtraContribution: 0.4,
    },
    {
      label: 'does not add a qualifying bonus when salary is above the maximum contribution base',
      salary: 300_000,
      bonus: 50_000,
      bonusQualifiesForSuper: true,
      employerContribution: 32_499.6,
      maximumExtraContribution: 0.4,
    },
    {
      label: 'excludes a non-qualifying bonus while still capping salary',
      salary: 250_000,
      bonus: 50_000,
      bonusQualifiesForSuper: false,
      employerContribution: 30_000,
      maximumExtraContribution: 2_500,
    },
  ])('$label', ({
    salary,
    bonus,
    bonusQualifiesForSuper,
    employerContribution,
    maximumExtraContribution,
  }) => {
    const contributionInputs = inputs({
      annualSalaryExcludingSuper: salary,
      annualBonus: bonus,
      bonusQualifiesForSuper,
    })

    expect(
      calculateContributions(contributionInputs, superRules2026_27)
        .employerContribution,
    ).toBeCloseTo(employerContribution, 10)
    expect(
      calculateMaximumModelledExtraContribution(
        contributionInputs,
        superRules2026_27,
      ),
    ).toBeCloseTo(maximumExtraContribution, 10)
  })

  it('ignores the bonus qualification setting once salary reaches the maximum contribution base', () => {
    const maximums = [false, true].map((bonusQualifiesForSuper) =>
      calculateMaximumModelledExtraContribution(
        inputs({
          annualSalaryExcludingSuper: 270_830,
          annualBonus: 50_000,
          bonusQualifiesForSuper,
        }),
        superRules2026_27,
      ),
    )

    expect(maximums[0]).toBeCloseTo(0.4, 10)
    expect(maximums[1]).toBeCloseTo(0.4, 10)
  })

  it('is independent of the currently entered voluntary contribution', () => {
    const without = calculateMaximumModelledExtraContribution(inputs(), superRules2026_27)
    const withContribution = calculateMaximumModelledExtraContribution(
      inputs({ annualSalarySacrifice: 30_000 }),
      superRules2026_27,
    )
    expect(withContribution).toBe(without)
    expect(calculateContributions(inputs({ annualSalarySacrifice: 5_000 }), superRules2026_27).additionalConcessionalContributionHeadroom).toBe(15_500)
  })

  it('keeps couple maximums independent', () => {
    expect(calculateMaximumModelledExtraContribution(inputs({ annualSalaryExcludingSuper: 145_000 }), superRules2026_27)).toBe(15_100)
    expect(calculateMaximumModelledExtraContribution(inputs({ annualSalaryExcludingSuper: 105_000 }), superRules2026_27)).toBe(19_900)
  })
})
