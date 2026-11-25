import { describe, expect, it } from 'vitest'

import {
  calculateAgePension,
  type AgePensionInput,
} from '../../src/pension/calculateAgePension'
import { calculateDeemedIncome } from '../../src/pension/calculateDeemedIncome'
import { pensionRules2026_09 } from '../../src/rules/pension/2026-09'

type RelationshipStatus = AgePensionInput['relationshipStatus']
type Homeownership = AgePensionInput['homeownership']

function assessPension({
  relationshipStatus = 'single',
  homeownership = 'homeowner',
  assets = 0,
  otherIncome = 0,
  partnerAge = 70,
}: {
  relationshipStatus?: RelationshipStatus
  homeownership?: Homeownership
  assets?: number
  otherIncome?: number
  partnerAge?: number
} = {}) {
  const person = {
    personId: 'person-a',
    exactAge: 70,
    accumulationSuperBalanceNominal: 0,
    retirementPhaseSuperBalanceNominal: 0,
  }

  const people = relationshipStatus === 'single'
    ? [person]
    : [person, { ...person, personId: 'person-b', exactAge: partnerAge }]

  return calculateAgePension(
    {
      relationshipStatus,
      homeownership,
      assumeAgePensionResidenceEligible: true,
      assets: {
        nonSuperInvestmentsNominal: assets,
        ringfencedOffsetEmergencyCashNominal: 0,
        principalHomeValueNominal: 0,
        people,
      },
      assessableIncomePerFortnightExcludingDeemingNominal: otherIncome,
    },
    pensionRules2026_09,
  )
}

// Services Australia rates from 20 September 2026. Neighbouring payments are
// formula cases using the published maximums, free areas and tapers.
// https://www.servicesaustralia.gov.au/how-much-age-pension-you-can-get
// https://www.servicesaustralia.gov.au/income-test-for-age-pension
describe('Services Australia Age Pension income test', () => {
  it.each([
    ['single', 226, 1_237.70],
    ['single', 227, 1_237.20],
    ['single', 2_700.40, 0.50],
    ['single', 2_701.40, 0], // Published cut-off
    ['couple', 396, 1_866.00],
    ['couple', 397, 1_865.50],
    ['couple', 4_127.00, 0.50],
    ['couple', 4_128.00, 0], // Published combined cut-off
  ] as const)(
    '%s with $%s fortnightly income has an income-test amount of $%s',
    (relationshipStatus, otherIncome, expected) => {
      const result = assessPension({ relationshipStatus, otherIncome })

      expect(result.incomeTestPensionPerFortnightNominal).toBeCloseTo(expected, 6)
    },
  )
})

// Published full-pension limits and part-pension cut-offs from 20 September 2026.
// https://www.servicesaustralia.gov.au/assets-test-for-age-pension
describe('Services Australia Age Pension assets test', () => {
  it.each([
    ['single', 'homeowner', 333_000, 1_237.70],
    ['single', 'homeowner', 334_000, 1_234.70],
    ['single', 'homeowner', 745_500, 0.20],
    ['single', 'homeowner', 745_750, 0], // Published cut-off
    ['single', 'nonHomeowner', 600_000, 1_237.70],
    ['single', 'nonHomeowner', 1_012_500, 0.20],
    ['single', 'nonHomeowner', 1_012_750, 0], // Published cut-off
    ['couple', 'homeowner', 499_000, 1_866.00],
    ['couple', 'homeowner', 1_120_000, 3.00],
    ['couple', 'homeowner', 1_121_000, 0], // Published combined cut-off
    ['couple', 'nonHomeowner', 1_387_000, 3.00],
    ['couple', 'nonHomeowner', 1_388_000, 0], // Published combined cut-off
  ] as const)(
    '%s %s with $%s in assets has an assets-test amount of $%s per fortnight',
    (relationshipStatus, homeownership, assets, expected) => {
      const result = assessPension({ relationshipStatus, homeownership, assets })

      expect(result.assetsTestPensionPerFortnightNominal).toBeCloseTo(expected, 6)
    },
  )

  it.each([
    [1_120_000, 1.50],
    [1_121_000, 0], // Published combined cut-off with one eligible partner
  ])(
    'homeowner couple with one eligible partner and $%s in assets receives $%s per fortnight',
    (assets, expected) => {
      const result = assessPension({ relationshipStatus: 'couple', assets, partnerAge: 64 })

      expect(result.assetsTestPensionPerFortnightNominal).toBeCloseTo(expected, 6)
      // The household payment belongs entirely to the sole eligible partner.
      expect(result.eligiblePersonIds).toEqual(['person-a'])
      expect(result.pensionPayablePerFortnightNominal).toBeCloseTo(expected, 6)
    },
  )
})

// Formula cases using the 20 September 2026 thresholds and rates.
// https://www.servicesaustralia.gov.au/deeming?context=22526
describe('Services Australia deeming', () => {
  it.each([
    ['single', 66_800, 1_169.00],
    ['single', 100_000, 2_414.00],
    ['couple', 110_600, 1_935.50],
    ['couple', 200_000, 5_288.00],
  ] as const)(
    '%s with $%s in financial assets has $%s in annual deemed income',
    (relationshipStatus, assets, expected) => {
      const result = calculateDeemedIncome(assets, relationshipStatus, pensionRules2026_09)

      expect(result.annualDeemedIncomeNominal).toBeCloseTo(expected, 6)
    },
  )
})

// Formula case combining the Services Australia sources above and MODEL §16.8.
it('uses the lower test for a single homeowner with $400,000 in financial assets', () => {
  const result = assessPension({ assets: 400_000 })

  expect(result.deemedIncome.annualDeemedIncomeNominal).toBeCloseTo(13_664, 6)
  expect(result.assessableIncomePerFortnightNominal).toBeCloseTo(525.5384615384615, 6)
  expect(result.incomeTestPensionPerFortnightNominal).toBeCloseTo(1_087.930769231, 6)
  expect(result.assetsTestPensionPerFortnightNominal).toBeCloseTo(1_036.70, 6)
  expect(result.pensionPayablePerFortnightNominal).toBeCloseTo(1_036.70, 6)
  expect(result.annualPensionPayableNominal).toBeCloseTo(26_954.20, 6)
  // calculateAgePension exposes the annual amount. Convert it to a monthly equivalent.
  expect(result.annualPensionPayableNominal / 12).toBeCloseTo(2_246.18333333333, 6)
})
