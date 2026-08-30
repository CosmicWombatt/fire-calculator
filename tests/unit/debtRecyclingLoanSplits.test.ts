import { describe, expect, it } from 'vitest'

import {
  buildFixedPlannedLoanSplits,
  buildSteppedPlannedLoanSplits,
} from '../../src/model/debtRecyclingLoanSplits'

describe('standalone Debt Recycling planned loan splits', () => {
  it.each([
    [200_000, [25_000, 50_000, 125_000]],
    [400_000, [25_000, 50_000, 100_000, 225_000]],
    [423_000, [25_000, 50_000, 100_000, 200_000, 48_000]],
    [460_000, [25_000, 50_000, 100_000, 200_000, 85_000]],
    [900_000, [25_000, 50_000, 100_000, 200_000, 400_000, 125_000]],
    [929_000, [25_000, 50_000, 100_000, 200_000, 400_000, 154_000]],
  ])('partitions a $%s Stepped loan exactly without duplicate standard rungs', (loan, expected) => {
    const planned = buildSteppedPlannedLoanSplits(loan)

    expect(planned.map((split) => split.openingNominal)).toEqual(expected)
    expect(planned.reduce((sum, split) => sum + split.openingNominal, 0)).toBe(loan)
    expect(planned.filter((split) => split.isFinalResidual)).toHaveLength(1)
    const standardRungs = planned.flatMap((split) =>
      split.standardRungNominal === undefined ? [] : [split.standardRungNominal],
    )
    expect(new Set(standardRungs).size).toBe(standardRungs.length)
    expect(planned.every((split) => split.openingNominal > 0)).toBe(true)
  })

  it.each([
    [460_000, 25_000, 19],
    [460_000, 50_000, 10],
    [460_000, 100_000, 5],
    [460_000, 200_000, 3],
    [900_000, 25_000, 36],
    [900_000, 50_000, 18],
    [900_000, 100_000, 9],
    [900_000, 200_000, 5],
  ])('constructs $%s fixed at $%s as %s physical splits', (loan, size, count) => {
    const planned = buildFixedPlannedLoanSplits(loan, size)

    expect(planned).toHaveLength(count)
    expect(planned.reduce((sum, split) => sum + split.openingNominal, 0)).toBe(loan)
    expect(planned.filter((split) => split.isFinalResidual)).toHaveLength(
      loan % size === 0 ? 0 : 1,
    )
  })
})
