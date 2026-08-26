import { describe, expect, it } from 'vitest'

import {
  calculateAgePension,
  type AgePensionInput,
} from '../../src/pension/calculateAgePension'
import { pensionRules2026_07 } from '../../src/rules/pension/2026-07'

function input(overrides: Partial<AgePensionInput> = {}): AgePensionInput {
  return {
    relationshipStatus: 'single',
    homeownership: 'homeowner',
    assumeAgePensionResidenceEligible: true,
    assets: {
      nonSuperInvestmentsNominal: 0,
      ringfencedOffsetEmergencyCashNominal: 0,
      principalHomeValueNominal: 800_000,
      people: [
        {
          personId: 'person-a',
          exactAge: 67,
          accumulationSuperBalanceNominal: 0,
          retirementPhaseSuperBalanceNominal: 0,
        },
      ],
    },
    ...overrides,
  }
}

describe('calculateAgePension eligibility and payment', () => {
  it('pays the single maximum when both means tests permit it', () => {
    const result = calculateAgePension(input(), pensionRules2026_07)

    expect(result.eligiblePersonIds).toEqual(['person-a'])
    expect(result.incomeTestPensionPerFortnightNominal).toBe(1_200.9)
    expect(result.assetsTestPensionPerFortnightNominal).toBe(1_200.9)
    expect(result.pensionPayablePerFortnightNominal).toBe(1_200.9)
    expect(result.annualPensionPayableNominal).toBeCloseTo(31_223.4, 10)
    expect(result.taxTreatment).toBe('age_pension_tax_approximated')
  })

  it('pays zero when residence eligibility is not assumed', () => {
    const result = calculateAgePension(
      input({ assumeAgePensionResidenceEligible: false }),
      pensionRules2026_07,
    )

    expect(result.eligiblePersonCount).toBe(1)
    expect(result.pensionPayablePerFortnightNominal).toBe(0)
  })

  it('uses couple rules when only one member is age eligible', () => {
    const result = calculateAgePension(
      input({
        relationshipStatus: 'couple',
        assets: {
          nonSuperInvestmentsNominal: 0,
          ringfencedOffsetEmergencyCashNominal: 0,
          principalHomeValueNominal: 800_000,
          people: [
            {
              personId: 'older',
              exactAge: 67,
              accumulationSuperBalanceNominal: 0,
              retirementPhaseSuperBalanceNominal: 0,
            },
            {
              personId: 'younger',
              exactAge: 64,
              accumulationSuperBalanceNominal: 500_000,
              retirementPhaseSuperBalanceNominal: 0,
            },
          ],
        },
      }),
      pensionRules2026_07,
    )

    expect(result.eligiblePersonIds).toEqual(['older'])
    expect(result.maximumPensionPerFortnightNominal).toBe(905.2)
    expect(result.incomeFreeAreaPerFortnightNominal).toBe(396)
    expect(result.assetThresholdNominal).toBe(499_000)
    expect(result.assessableAssets.totalAssessableAssetsNominal).toBe(0)
    expect(result.pensionPayablePerFortnightNominal).toBe(905.2)
  })

  it('applies only one partner share of couple tapers when one member is eligible', () => {
    const modelInput = input({ relationshipStatus: 'couple' })
    modelInput.assets.people = [
      { ...modelInput.assets.people[0]!, personId: 'older' },
      {
        ...modelInput.assets.people[0]!,
        personId: 'younger',
        exactAge: 64,
      },
    ]
    modelInput.assets.nonSuperInvestmentsNominal = 500_000
    modelInput.assessableIncomePerFortnightExcludingDeemingNominal = 397

    const result = calculateAgePension(modelInput, pensionRules2026_07)

    // One eligible partner: $1,000 asset excess × $1.50 per $1,000. Combined
    // income is $397 plus $14,038 / 26 deemed income; the excess over $396 is
    // reduced at the one-person couple rate of $0.25 per dollar.
    expect(result.assetsTestReductionPerFortnightNominal).toBe(1.5)
    expect(result.incomeTestReductionPerFortnightNominal).toBeCloseTo(
      135.23076923076923,
      12,
    )
  })

  it('pays the combined maximum when both members are eligible', () => {
    const modelInput = input({ relationshipStatus: 'couple' })
    modelInput.assets.people = [
      { ...modelInput.assets.people[0]!, personId: 'person-a' },
      { ...modelInput.assets.people[0]!, personId: 'person-b', exactAge: 70 },
    ]

    const result = calculateAgePension(modelInput, pensionRules2026_07)

    expect(result.eligiblePersonCount).toBe(2)
    expect(result.maximumPensionPerFortnightNominal).toBe(1_810.4)
    expect(result.pensionPayablePerFortnightNominal).toBe(1_810.4)
  })

  it('uses the lower of the income-test and assets-test results', () => {
    const result = calculateAgePension(
      input({ assessableIncomePerFortnightExcludingDeemingNominal: 1_000 }),
      pensionRules2026_07,
    )

    // Excess income is $774 and reduces pension by $387.
    expect(result.incomeTestPensionPerFortnightNominal).toBeCloseTo(813.9, 12)
    expect(result.assetsTestPensionPerFortnightNominal).toBe(1_200.9)
    expect(result.pensionPayablePerFortnightNominal).toBeCloseTo(813.9, 12)
  })

  it('produces a higher payment for a non-homeowner at the same assets', () => {
    const homeowner = calculateAgePension(
      input({
        assets: {
          ...input().assets,
          nonSuperInvestmentsNominal: 500_000,
        },
      }),
      pensionRules2026_07,
    )
    const nonHomeowner = calculateAgePension(
      input({
        homeownership: 'nonHomeowner',
        assets: {
          ...input().assets,
          nonSuperInvestmentsNominal: 500_000,
        },
      }),
      pensionRules2026_07,
    )

    expect(homeowner.assetThresholdNominal).toBe(333_000)
    expect(nonHomeowner.assetThresholdNominal).toBe(600_000)
    // Homeowner assets test: $1,200.90 - $167,000 / $1,000 × $3 = $699.90.
    expect(homeowner.pensionPayablePerFortnightNominal).toBeCloseTo(699.9, 12)
    // The non-homeowner is below its asset threshold; its independently
    // calculated $1,027.092307... payment is instead limited by deemed income.
    expect(nonHomeowner.pensionPayablePerFortnightNominal).toBeCloseTo(
      1_027.0923076923077,
      12,
    )
  })

  it('includes retirement-phase super in both asset assessment and deeming', () => {
    const modelInput = input()
    modelInput.assets = { ...modelInput.assets, people: [{
      ...modelInput.assets.people[0]!,
      exactAge: 66,
      retirementPhaseSuperBalanceNominal: 400_000,
    }] }

    const result = calculateAgePension(modelInput, pensionRules2026_07)

    expect(result.assessableAssets.totalAssessableAssetsNominal).toBe(400_000)
    expect(result.deemedIncome.financialAssetsNominal).toBe(400_000)
    expect(result.eligiblePersonCount).toBe(0)
    expect(result.pensionPayablePerFortnightNominal).toBe(0)
  })

  it('assesses an under-67 partner retirement account when the older partner is eligible', () => {
    const modelInput = input({ relationshipStatus: 'couple' })
    modelInput.assets.people = [
      { ...modelInput.assets.people[0]!, personId: 'older' },
      {
        ...modelInput.assets.people[0]!,
        personId: 'younger',
        exactAge: 64,
        accumulationSuperBalanceNominal: 500_000,
        retirementPhaseSuperBalanceNominal: 400_000,
      },
    ]

    const result = calculateAgePension(modelInput, pensionRules2026_07)

    expect(result.assessableAssets.superByPerson[1]).toMatchObject({
      assessableAccumulationSuperNominal: 0,
      exemptAccumulationSuperNominal: 500_000,
      assessableRetirementPhaseSuperNominal: 400_000,
    })
    expect(result.deemedIncome.annualDeemedIncomeNominal).toBe(10_788)
    // One eligible partner receives $905.20 less 25 cents for each dollar of
    // combined fortnightly deemed income above $396.
    expect(result.pensionPayablePerFortnightNominal).toBeCloseTo(
      900.4692307692308,
      12,
    )
  })

  it('includes ring-fenced offset cash in assessment and deeming', () => {
    const result = calculateAgePension(
      input({
        assets: {
          ...input().assets,
          ringfencedOffsetEmergencyCashNominal: 400_000,
        },
      }),
      pensionRules2026_07,
    )

    expect(result.assessableAssets.ringfencedOffsetEmergencyCashNominal).toBe(
      400_000,
    )
    expect(result.deemedIncome.financialAssetsNominal).toBe(400_000)
    expect(result.deemedIncome.annualDeemedIncomeNominal).toBe(11_664)
    // The assets test is binding: $1,200.90 - $67,000 / $1,000 × $3.
    expect(result.pensionPayablePerFortnightNominal).toBeCloseTo(999.9, 12)
    expect(result.annualPensionPayableNominal).toBeCloseTo(25_997.4, 10)
  })

  it('treats retirement reserve as assessable and deemable without changing total wealth', () => {
    const invested = calculateAgePension(input({
      assets: { ...input().assets, nonSuperInvestmentsNominal: 350_000, ringfencedOffsetEmergencyCashNominal: 50_000 },
    }), pensionRules2026_07)
    const split = calculateAgePension(input({
      assets: {
        ...input().assets,
        nonSuperInvestmentsNominal: 200_000,
        retirementCashReserveNominal: 150_000,
        ringfencedOffsetEmergencyCashNominal: 50_000,
      },
    }), pensionRules2026_07)

    expect(split.assessableAssets.totalAssessableAssetsNominal).toBe(400_000)
    expect(split.deemedIncome.financialAssetsNominal).toBe(400_000)
    expect(split.deemedIncome.annualDeemedIncomeNominal).toBe(11_664)
    expect(split.pensionPayablePerFortnightNominal).toBe(invested.pensionPayablePerFortnightNominal)
    expect(split.assessableAssets.ringfencedOffsetEmergencyCashNominal).toBe(50_000)
  })

  it('reduces pension to zero rather than returning a negative payment', () => {
    const result = calculateAgePension(
      input({ assessableIncomePerFortnightExcludingDeemingNominal: 10_000 }),
      pensionRules2026_07,
    )

    expect(result.incomeTestPensionPerFortnightNominal).toBe(0)
    expect(result.pensionPayablePerFortnightNominal).toBe(0)
  })
})
