import { describe, expect, it } from 'vitest'

import { calculateAgePension, type AgePensionInput } from '../../src/pension/calculateAgePension'
import { calculateDeemedIncome } from '../../src/pension/calculateDeemedIncome'
import { createProjectedAustralianRuleRepository, deriveMaximumContributionBase } from '../../src/rules/continuation'
import { pensionRules2026_09 } from '../../src/rules/pension/2026-09'
import type { ISODate } from '../../src/types/inputs'

const indexedSuperNames = [
  'generalConcessionalCap', 'maximumContributionBase',
  'generalTransferBalanceCap', 'division296LargeBalanceThreshold',
] as const

function resolveSuper(date: ISODate, inflation = 0.03) {
  const result = createProjectedAustralianRuleRepository(inflation).resolveSuper(date)
  if (result.status === 'missing') throw new Error('super rules unavailable')
  return result
}

describe('super continuation boundaries', () => {
  it.each([
    ['2027-06-30', 0, [32_500, 270_830, 2_100_000, 3_000_000]],
    ['2027-07-01', 1, [32_500, 270_830, 2_100_000, 3_000_000]],
    ['2028-06-30', 1, [32_500, 270_830, 2_100_000, 3_000_000]],
    ['2028-07-01', 2, [35_000, 291_660, 2_200_000, 3_150_000]],
    ['2036-07-01', 10, [47_500, 395_830, 2_800_000, 3_900_000]],
  ] as const)('resolves %s after %i July adjustments', (date, adjustmentsApplied, amounts) => {
    const result = resolveSuper(date)
    expect(indexedSuperNames.map((name) => result.value[name].value)).toEqual(amounts)
    for (const name of indexedSuperNames) {
      expect(result.values[name]).toMatchObject({
        status: adjustmentsApplied === 0 ? 'explicit' : 'indexed',
        adjustmentsApplied,
      })
    }
    expect(result.projectedBeyondKnownHorizon).toBe(adjustmentsApplied > 0)
    expect(result.appliedFuturePolicy).toBe(adjustmentsApplied === 0 ? null : 'statutory_indexation')
    expect(result.unsupportedStatutoryIndexation).toBe(false)
    if (adjustmentsApplied === 0) {
      expect(Object.values(result.values).map(({ status }) => status)).toEqual(
        Object.keys(result.value).map(() => 'explicit'),
      )
    }
  })

  it('holds non-indexed super members after their horizon', () => {
    const { value, values } = resolveSuper('2027-07-01')
    expect(value.division293Threshold.value).toBe(250_000)
    expect(value.sgRate.value).toBe(0.12)
    expect(value.contributionsTaxRate.value).toBe(0.15)
    for (const name of ['division293Threshold', 'sgRate', 'contributionsTaxRate']) {
      expect(values[name]).toMatchObject({
        status: 'held', appliedFuturePolicy: 'hold_nominal', adjustmentsApplied: 0, proxy: null, unsupported: false,
      })
    }
    expect(values.sgRate?.configuredFuturePolicy).toBe('legislated_schedule')
  })

  it('steps up the TBC, concessional cap and derived MCB at 10% inflation', () => {
    expect(resolveSuper('2027-06-30', 0.1).value.maximumContributionBase.value).toBe(270_830)
    const { value, values } = resolveSuper('2027-07-01', 0.1)
    expect(value.generalTransferBalanceCap.value).toBe(2_300_000)
    expect(value.generalConcessionalCap.value).toBe(35_000)
    expect(value.maximumContributionBase.value).toBe(291_660)
    expect(values.maximumContributionBase?.status).toBe('indexed')
  })

  it.each([-0.02, 0])('keeps the indexed amounts at their explicit level at %f inflation', (inflation) => {
    const { value, values } = resolveSuper('2030-07-01', inflation)
    const amounts = indexedSuperNames.map((name) => value[name].value)
    expect(amounts).toEqual([32_500, 270_830, 2_100_000, 3_000_000])
    if (inflation < 0) {
      const amountsWithoutFloor = [30_000, 250_000, 1_900_000, 2_700_000]
      amounts.forEach((amount, index) => expect(amount).not.toBe(amountsWithoutFloor[index]))
    }
    for (const name of indexedSuperNames) {
      expect(values[name]).toMatchObject({ status: 'indexed', adjustmentsApplied: 4 })
    }
  })
})

describe('maximum contribution base derivation (MODEL §9.5)', () => {
  it.each([
    [32_500, 0.12, 270_830],
    [35_000, 0.12, 291_660],
    [87_500, 0.14, 625_000],
    [175_000, 0.14, 1_250_000],
    [157_500, 0.14, 1_125_000],
    [82_500, 0.1375, 600_000],
  ])('cap %d at SG %d gives %d', (cap, sgRate, expected) => {
    expect(deriveMaximumContributionBase(cap, sgRate)).toBe(expected)
  })
})

const pensionThresholdNames = ['deemingThresholds', 'incomeFreeAreasPerFortnight', 'assetThresholds'] as const
const nominalPensionNames = [
  'lowerDeemingRate', 'upperDeemingRate', 'agePensionAge',
  'incomeTaperPerDollarByEligiblePerson', 'assetTaperPerFortnightPerThousandByEligiblePerson',
] as const

describe('Age Pension continuation boundaries', () => {
  const rules = createProjectedAustralianRuleRepository(0.03)

  it.each([
    ['2026-09-19', 0, 0, 1_200.90, 905.20, 0.0125, 0.0325, [66_800, 110_600, 226, 396, 333_000, 499_000, 600_000, 766_000]],
    ['2026-09-20', 0, 0, 1_237.70, 933.00, 0.0175, 0.0375, [66_800, 110_600, 226, 396, 333_000, 499_000, 600_000, 766_000]],
    ['2027-03-19', 0, 0, 1_237.70, 933.00, 0.0175, 0.0375, [66_800, 110_600, 226, 396, 333_000, 499_000, 600_000, 766_000]],
    ['2027-03-20', 1, 0, 1_256.128309, 946.891583, 0.0175, 0.0375, [66_800, 110_600, 226, 396, 333_000, 499_000, 600_000, 766_000]],
    ['2027-07-01', 1, 1, 1_256.128309, 946.891583, 0.0175, 0.0375, [68_800, 114_000, 232, 408, 343_000, 514_000, 618_000, 789_000]],
    ['2027-09-19', 1, 1, 1_256.128309, 946.891583, 0.0175, 0.0375, [68_800, 114_000, 232, 408, 343_000, 514_000, 618_000, 789_000]],
    ['2027-09-20', 2, 1, 1_274.831, 960.99, 0.0175, 0.0375, [68_800, 114_000, 232, 408, 343_000, 514_000, 618_000, 789_000]],
    ['2028-07-01', 3, 2, 1_293.812158, 975.298331, 0.0175, 0.0375, [70_800, 117_400, 240, 420, 353_250, 529_500, 636_500, 812_750]],
    ['2035-07-01', 17, 9, 1_591.225760, 1_199.493928, 0.0175, 0.0375, [87_200, 144_400, 294, 516, 434_500, 651_000, 782_750, 999_500]],
  ] as const)('resolves pension on %s after %i maximum-rate and %i July adjustments', (
    date, rateAdjustments, julyAdjustments, singleRate, coupleRate, lowerDeeming, upperDeeming, thresholds,
  ) => {
    const result = rules.resolvePension(date)
    if (result.status === 'missing') throw new Error('pension rules unavailable')

    const { value, values } = result
    expect(value.maximumPensionPerFortnight.value.single).toBeCloseTo(singleRate, 6)
    expect(value.maximumPensionPerFortnight.value.coupleEach).toBeCloseTo(coupleRate, 6)
    expect(values.maximumPensionPerFortnight).toMatchObject({
      status: rateAdjustments === 0 ? 'explicit' : 'approximated',
      adjustmentsApplied: rateAdjustments,
      proxy: rateAdjustments === 0 ? null : 'cpi',
    })
    const { homeowner, nonHomeowner } = value.assetThresholds.value
    expect([
      value.deemingThresholds.value.single, value.deemingThresholds.value.coupleCombined,
      value.incomeFreeAreasPerFortnight.value.single, value.incomeFreeAreasPerFortnight.value.coupleCombined,
      homeowner.single, homeowner.coupleCombined, nonHomeowner.single, nonHomeowner.coupleCombined,
    ]).toEqual(thresholds)
    for (const name of pensionThresholdNames) {
      expect(values[name]).toMatchObject({
        status: julyAdjustments === 0 ? 'explicit' : 'indexed',
        adjustmentsApplied: julyAdjustments,
      })
    }
    expect(nominalPensionNames.map((name) => value[name].value)).toEqual([lowerDeeming, upperDeeming, 67, 0.25, 1.5])
    for (const name of nominalPensionNames) {
      expect(values[name]).toMatchObject({
        status: julyAdjustments === 0 ? 'explicit' : 'held',
        adjustmentsApplied: 0,
        proxy: null,
      })
    }
    expect(result.explicitKnownHorizonEnd).toBe(date === '2026-09-19' ? '2026-09-19' : '2027-06-30')
    expect(result.projectedBeyondKnownHorizon).toBe(rateAdjustments > 0)
    expect(result.unsupportedStatutoryIndexation).toBe(false)
  })
})

function singleHomeownerInput(): AgePensionInput {
  return {
    relationshipStatus: 'single',
    homeownership: 'homeowner',
    assumeAgePensionResidenceEligible: true,
    assets: {
      nonSuperInvestmentsNominal: 0,
      ringfencedOffsetEmergencyCashNominal: 0,
      principalHomeValueNominal: 1_000_000,
      people: [{
        personId: 'person-a',
        exactAge: 67,
        accumulationSuperBalanceNominal: 0,
        retirementPhaseSuperBalanceNominal: 0,
      }],
    },
  }
}

describe('September 2026 Age Pension means tests', () => {
  it.each([
    { income: 2_700.4, expectedPension: 0.5 },
    { income: 2_701.4, expectedPension: 0 },
  ])('pays $expectedPension at single income of $income per fortnight', ({ income, expectedPension }) => {
    const input = singleHomeownerInput()
    input.assessableIncomePerFortnightExcludingDeemingNominal = income
    expect(calculateAgePension(input, pensionRules2026_09).pensionPayablePerFortnightNominal)
      .toBeCloseTo(expectedPension, 12)
  })

  it('reaches the single homeowner asset cut-off at $745,566.67 to the cent', () => {
    const input = singleHomeownerInput()
    const cutoff = 333_000 + (1_237.70 / 3) * 1_000
    expect(cutoff).toBeCloseTo(745_566.67, 2)
    input.assets.nonSuperInvestmentsNominal = cutoff - 1_000
    expect(calculateAgePension(input, pensionRules2026_09).pensionPayablePerFortnightNominal)
      .toBeCloseTo(3, 10)
    input.assets.nonSuperInvestmentsNominal = cutoff
    expect(calculateAgePension(input, pensionRules2026_09).pensionPayablePerFortnightNominal)
      .toBeCloseTo(0, 10)
  })

  it('deems $2,414 a year on $100,000 of single assessable assets', () => {
    expect(calculateDeemedIncome(100_000, 'single', pensionRules2026_09).annualDeemedIncomeNominal)
      .toBeCloseTo(2_414, 10)
  })
})

