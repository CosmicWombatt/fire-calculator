import { describe, expect, it } from 'vitest'

import { calculateAssessableAssets } from '../../src/pension/calculateAssessableAssets'
import { pensionRules2026_07 } from '../../src/rules/pension/2026-07'

describe('calculateAssessableAssets', () => {
  it('includes Emergency fund and retained excess offset as financial assets', () => {
    const result = calculateAssessableAssets({
      nonSuperInvestmentsNominal: 100_000,
      ringfencedOffsetEmergencyCashNominal: 25_000,
      mortgageExcessOffsetNominal: 75_000,
      principalHomeValueNominal: 0,
      people: [],
    }, pensionRules2026_07)
    expect(result.totalAssessableAssetsNominal).toBe(200_000)
  })

  it('includes non-super investments and ring-fenced offset but excludes the principal home', () => {
    const result = calculateAssessableAssets(
      {
        nonSuperInvestmentsNominal: 125_000,
        ringfencedOffsetEmergencyCashNominal: 35_000,
        principalHomeValueNominal: 900_000,
        people: [],
      },
      pensionRules2026_07,
    )

    expect(result).toEqual({
      nonSuperInvestmentsNominal: 125_000,
      ringfencedOffsetEmergencyCashNominal: 35_000,
      mortgageExcessOffsetNominal: 0,
      principalHomeExcludedNominal: 900_000,
      superByPerson: [],
      totalAssessableSuperNominal: 0,
      totalAssessableAssetsNominal: 160_000,
    })
  })

  it('exempts accumulation super while its owner is under Age Pension age', () => {
    const result = calculateAssessableAssets(
      {
        nonSuperInvestmentsNominal: 0,
        ringfencedOffsetEmergencyCashNominal: 0,
        principalHomeValueNominal: 0,
        people: [
          {
            personId: 'person-a',
            exactAge: 66.99,
            accumulationSuperBalanceNominal: 400_000,
            retirementPhaseSuperBalanceNominal: 0,
          },
        ],
      },
      pensionRules2026_07,
    )

    expect(result.superByPerson[0]).toEqual({
      personId: 'person-a',
      accumulationSuperAssessable: false,
      assessableAccumulationSuperNominal: 0,
      exemptAccumulationSuperNominal: 400_000,
      assessableRetirementPhaseSuperNominal: 0,
      totalAssessableSuperNominal: 0,
    })
    expect(result.totalAssessableAssetsNominal).toBe(0)
  })

  it('includes accumulation super when its owner reaches Age Pension age', () => {
    const result = calculateAssessableAssets(
      {
        nonSuperInvestmentsNominal: 0,
        ringfencedOffsetEmergencyCashNominal: 0,
        principalHomeValueNominal: 0,
        people: [
          {
            personId: 'person-a',
            exactAge: 67,
            accumulationSuperBalanceNominal: 400_000,
            retirementPhaseSuperBalanceNominal: 0,
          },
        ],
      },
      pensionRules2026_07,
    )

    expect(result.superByPerson[0]).toMatchObject({
      accumulationSuperAssessable: true,
      assessableAccumulationSuperNominal: 400_000,
      exemptAccumulationSuperNominal: 0,
    })
    expect(result.totalAssessableAssetsNominal).toBe(400_000)
  })

  it('includes retirement-phase super before Age Pension age', () => {
    const result = calculateAssessableAssets(
      {
        nonSuperInvestmentsNominal: 0,
        ringfencedOffsetEmergencyCashNominal: 0,
        principalHomeValueNominal: 0,
        people: [
          {
            personId: 'person-a',
            exactAge: 60,
            accumulationSuperBalanceNominal: 100_000,
            retirementPhaseSuperBalanceNominal: 600_000,
          },
        ],
      },
      pensionRules2026_07,
    )

    expect(result.superByPerson[0]).toMatchObject({
      assessableAccumulationSuperNominal: 0,
      exemptAccumulationSuperNominal: 100_000,
      assessableRetirementPhaseSuperNominal: 600_000,
      totalAssessableSuperNominal: 600_000,
    })
  })

  it('assesses each partner independently before combining household assets', () => {
    const result = calculateAssessableAssets(
      {
        nonSuperInvestmentsNominal: 50_000,
        ringfencedOffsetEmergencyCashNominal: 20_000,
        principalHomeValueNominal: 800_000,
        people: [
          {
            personId: 'older',
            exactAge: 67,
            accumulationSuperBalanceNominal: 300_000,
            retirementPhaseSuperBalanceNominal: 100_000,
          },
          {
            personId: 'younger',
            exactAge: 62,
            accumulationSuperBalanceNominal: 500_000,
            retirementPhaseSuperBalanceNominal: 200_000,
          },
        ],
      },
      pensionRules2026_07,
    )

    expect(result.superByPerson.map((person) => person.totalAssessableSuperNominal)).toEqual([
      400_000, 200_000,
    ])
    // $70,000 household financial assets plus $600,000 assessable super.
    expect(result.totalAssessableAssetsNominal).toBe(670_000)
  })

  it('rejects invalid balances rather than producing invalid totals', () => {
    expect(() =>
      calculateAssessableAssets(
        {
          nonSuperInvestmentsNominal: Number.NaN,
          ringfencedOffsetEmergencyCashNominal: 0,
          principalHomeValueNominal: 0,
          people: [],
        },
        pensionRules2026_07,
      ),
    ).toThrow(RangeError)
  })
})
