import { describe, expect, it } from 'vitest'

import {
  calculateAgePension,
  type AgePensionInput,
} from '../../src/pension/calculateAgePension'
import { pensionRules2026_07 } from '../../src/rules/pension/2026-07'

function singleInput(): AgePensionInput {
  return {
    relationshipStatus: 'single',
    homeownership: 'homeowner',
    assumeAgePensionResidenceEligible: true,
    assets: {
      nonSuperInvestmentsNominal: 0,
      ringfencedOffsetEmergencyCashNominal: 0,
      principalHomeValueNominal: 1_000_000,
      people: [
        {
          personId: 'person-a',
          exactAge: 67,
          accumulationSuperBalanceNominal: 0,
          retirementPhaseSuperBalanceNominal: 0,
        },
      ],
    },
  }
}

describe('Age Pension age boundary', () => {
  it.each([
    { age: 67 - 1 / 365, eligible: false },
    { age: 67, eligible: true },
    { age: 67 + 1 / 365, eligible: true },
  ])('age $age has eligibility $eligible', ({ age, eligible }) => {
    const modelInput = singleInput()
    modelInput.assets.people[0]!.exactAge = age

    const result = calculateAgePension(modelInput, pensionRules2026_07)

    expect(result.eligiblePersonCount === 1).toBe(eligible)
  })
})

describe.each([
  { label: '$1 below', income: 225, expectedReduction: 0 },
  { label: 'exactly at', income: 226, expectedReduction: 0 },
  { label: '$1 above', income: 227, expectedReduction: 0.5 },
])('single income free area: $label', ({ income, expectedReduction }) => {
  it('applies the income taper at the correct boundary', () => {
    const modelInput = singleInput()
    modelInput.assessableIncomePerFortnightExcludingDeemingNominal = income

    const result = calculateAgePension(modelInput, pensionRules2026_07)

    expect(result.incomeTestReductionPerFortnightNominal).toBe(
      expectedReduction,
    )
  })
})

describe.each([
  { label: '$1 below', income: 395, expectedReduction: 0 },
  { label: 'exactly at', income: 396, expectedReduction: 0 },
  { label: '$1 above', income: 397, expectedReduction: 0.5 },
])('couple income free area: $label', ({ income, expectedReduction }) => {
  it('applies the combined income taper when both people are eligible', () => {
    const modelInput = singleInput()
    modelInput.relationshipStatus = 'couple'
    modelInput.assets.people = [
      { ...modelInput.assets.people[0]!, personId: 'person-a' },
      { ...modelInput.assets.people[0]!, personId: 'person-b' },
    ]
    modelInput.assessableIncomePerFortnightExcludingDeemingNominal = income

    const result = calculateAgePension(modelInput, pensionRules2026_07)

    expect(result.incomeTestReductionPerFortnightNominal).toBe(
      expectedReduction,
    )
  })
})

describe.each([
  { homeownership: 'homeowner' as const, threshold: 333_000 },
  { homeownership: 'nonHomeowner' as const, threshold: 600_000 },
])('$homeownership single asset threshold', ({ homeownership, threshold }) => {
  it.each([
    { offset: -1, expectedReduction: 0 },
    { offset: 0, expectedReduction: 0 },
    { offset: 1, expectedReduction: 0.003 },
  ])('tests threshold offset $offset', ({ offset, expectedReduction }) => {
    const modelInput = singleInput()
    modelInput.homeownership = homeownership
    modelInput.assets.nonSuperInvestmentsNominal = threshold + offset

    const result = calculateAgePension(modelInput, pensionRules2026_07)

    expect(result.assetsTestReductionPerFortnightNominal).toBeCloseTo(
      expectedReduction,
      12,
    )
  })
})

describe.each([
  { homeownership: 'homeowner' as const, threshold: 499_000 },
  { homeownership: 'nonHomeowner' as const, threshold: 766_000 },
])('$homeownership couple asset threshold', ({ homeownership, threshold }) => {
  it.each([
    { offset: -1, expectedReduction: 0 },
    { offset: 0, expectedReduction: 0 },
    { offset: 1, expectedReduction: 0.003 },
  ])('tests threshold offset $offset', ({ offset, expectedReduction }) => {
    const modelInput = singleInput()
    modelInput.relationshipStatus = 'couple'
    modelInput.homeownership = homeownership
    modelInput.assets.nonSuperInvestmentsNominal = threshold + offset
    modelInput.assets.people = [
      { ...modelInput.assets.people[0]!, personId: 'person-a' },
      { ...modelInput.assets.people[0]!, personId: 'person-b' },
    ]

    const result = calculateAgePension(modelInput, pensionRules2026_07)

    expect(result.assetsTestReductionPerFortnightNominal).toBeCloseTo(
      expectedReduction,
      12,
    )
  })
})

describe('single income-test pension cut-off', () => {
  it.each([
    { income: 2_626.8, expectedPension: 0.5 },
    { income: 2_627.8, expectedPension: 0 },
    { income: 2_628.8, expectedPension: 0 },
  ])('returns $expectedPension at income $income', ({ income, expectedPension }) => {
    const modelInput = singleInput()
    modelInput.assessableIncomePerFortnightExcludingDeemingNominal = income

    expect(
      calculateAgePension(modelInput, pensionRules2026_07)
        .incomeTestPensionPerFortnightNominal,
    ).toBeCloseTo(expectedPension, 12)
  })
})
