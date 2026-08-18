import { describe, expect, it } from 'vitest'

import { superRules2026_27 } from '../../src/rules/super/2026-27'
import { calculateContributions } from '../../src/super/calculateContributions'

describe.each([
  {
    label: '$1 below the cap',
    salarySacrifice: 20_499,
    grossConcessional: 32_499,
    headroom: 1,
    capExcess: 0,
  },
  {
    label: 'exactly at the cap',
    salarySacrifice: 20_500,
    grossConcessional: 32_500,
    headroom: 0,
    capExcess: 0,
  },
  {
    label: '$1 above the cap',
    salarySacrifice: 20_501,
    grossConcessional: 32_501,
    headroom: 0,
    capExcess: 1,
  },
])(
  'general concessional cap boundary: $label',
  ({ salarySacrifice, grossConcessional, headroom, capExcess }) => {
    it('reports the uncapped contribution, headroom, and excess', () => {
      const result = calculateContributions(
        {
          annualSalaryExcludingSuper: 100_000,
          annualBonus: 0,
          annualSalarySacrifice: salarySacrifice,
          bonusQualifiesForSuper: false,
        },
        superRules2026_27,
      )

      expect(result.grossConcessional).toBe(grossConcessional)
      expect(result.additionalConcessionalContributionHeadroom).toBe(headroom)
      expect(result.capExcess).toBe(capExcess)
    })
  },
)

describe.each([
  {
    label: '$1 below',
    salary: 270_829,
    expectedEmployerContribution: 32_499.48,
  },
  {
    label: 'exactly at',
    salary: 270_830,
    expectedEmployerContribution: 32_499.6,
  },
  {
    label: '$1 above',
    salary: 270_831,
    expectedEmployerContribution: 32_499.6,
  },
])(
  'maximum contribution base boundary: $label the base',
  ({ salary, expectedEmployerContribution }) => {
    it('applies SG only up to the rule threshold', () => {
      const result = calculateContributions(
        {
          annualSalaryExcludingSuper: salary,
          annualBonus: 0,
          annualSalarySacrifice: 0,
          bonusQualifiesForSuper: false,
        },
        superRules2026_27,
      )

      expect(result.employerContribution).toBeCloseTo(
        expectedEmployerContribution,
        10,
      )
    })
  },
)
