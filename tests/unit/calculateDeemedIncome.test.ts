import { describe, expect, it } from 'vitest'

import { calculateDeemedIncome } from '../../src/pension/calculateDeemedIncome'
import { pensionRules2026_07 } from '../../src/rules/pension/2026-07'

describe('calculateDeemedIncome', () => {
  it('returns zero annual nominal income for zero assets', () => {
    expect(
      calculateDeemedIncome(0, 'single', pensionRules2026_07),
    ).toMatchObject({
      financialAssetsNominal: 0,
      assetsDeemedAtLowerRateNominal: 0,
      assetsDeemedAtUpperRateNominal: 0,
      annualDeemedIncomeNominal: 0,
    })
  })

  it('deems a balance below the single threshold entirely at 1.25%', () => {
    expect(
      calculateDeemedIncome(40_000, 'single', pensionRules2026_07),
    ).toMatchObject({
      lowerRateThresholdNominal: 66_800,
      assetsDeemedAtLowerRateNominal: 40_000,
      assetsDeemedAtUpperRateNominal: 0,
      annualDeemedIncomeNominal: 500,
    })
  })

  it('calculates a large single balance using both rates', () => {
    const result = calculateDeemedIncome(
      200_000,
      'single',
      pensionRules2026_07,
    )

    // $66,800 × 1.25% = $835; $133,200 × 3.25% = $4,329.
    expect(result.lowerRateAnnualDeemedIncomeNominal).toBe(835)
    expect(result.upperRateAnnualDeemedIncomeNominal).toBe(4_329)
    expect(result.annualDeemedIncomeNominal).toBe(5_164)
  })

  it('uses the combined couple threshold and returns combined income', () => {
    const result = calculateDeemedIncome(
      200_000,
      'couple',
      pensionRules2026_07,
    )

    // $110,600 × 1.25% = $1,382.50; $89,400 × 3.25% = $2,905.50.
    expect(result.lowerRateThresholdNominal).toBe(110_600)
    expect(result.lowerRateAnnualDeemedIncomeNominal).toBe(1_382.5)
    expect(result.upperRateAnnualDeemedIncomeNominal).toBe(2_905.5)
    expect(result.annualDeemedIncomeNominal).toBe(4_288)
  })

  it('uses supplied rule values rather than embedded deeming rates', () => {
    const customRules = {
      ...pensionRules2026_07,
      lowerDeemingRate: {
        ...pensionRules2026_07.lowerDeemingRate,
        value: 0.02,
      },
    }

    expect(
      calculateDeemedIncome(40_000, 'single', customRules)
        .annualDeemedIncomeNominal,
    ).toBe(800)
  })

  it('rejects negative and non-finite financial assets', () => {
    expect(() =>
      calculateDeemedIncome(-1, 'single', pensionRules2026_07),
    ).toThrow(RangeError)
    expect(() =>
      calculateDeemedIncome(Number.NaN, 'single', pensionRules2026_07),
    ).toThrow(RangeError)
  })
})
