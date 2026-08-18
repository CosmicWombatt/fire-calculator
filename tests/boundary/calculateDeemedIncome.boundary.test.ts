import { describe, expect, it } from 'vitest'

import { calculateDeemedIncome } from '../../src/pension/calculateDeemedIncome'
import { pensionRules2026_07 } from '../../src/rules/pension/2026-07'

describe.each([
  {
    relationshipStatus: 'single' as const,
    threshold: 66_800,
    belowIncome: 834.9875,
    exactIncome: 835,
    aboveIncome: 835.0325,
  },
  {
    relationshipStatus: 'couple' as const,
    threshold: 110_600,
    belowIncome: 1_382.4875,
    exactIncome: 1_382.5,
    aboveIncome: 1_382.5325,
  },
])(
  '$relationshipStatus deeming threshold',
  ({ relationshipStatus, threshold, belowIncome, exactIncome, aboveIncome }) => {
    it('applies the lower rate $1 below the threshold', () => {
      expect(
        calculateDeemedIncome(
          threshold - 1,
          relationshipStatus,
          pensionRules2026_07,
        ).annualDeemedIncomeNominal,
      ).toBeCloseTo(belowIncome, 12)
    })

    it('applies the lower rate exactly at the threshold', () => {
      expect(
        calculateDeemedIncome(
          threshold,
          relationshipStatus,
          pensionRules2026_07,
        ).annualDeemedIncomeNominal,
      ).toBeCloseTo(exactIncome, 12)
    })

    it('applies the upper rate to the first dollar above the threshold', () => {
      const result = calculateDeemedIncome(
        threshold + 1,
        relationshipStatus,
        pensionRules2026_07,
      )

      expect(result.assetsDeemedAtUpperRateNominal).toBe(1)
      expect(result.annualDeemedIncomeNominal).toBeCloseTo(aboveIncome, 12)
    })
  },
)
