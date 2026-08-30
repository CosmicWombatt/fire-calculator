import { describe, expect, it } from 'vitest'

import {
  currentRecyclingTarget,
  standardRecyclingTrancheTarget,
} from '../../src/model/recyclingTrancheStrategy'

describe('fixed recycling tranche strategies', () => {
  for (const tranche of [25_000, 50_000, 100_000, 200_000] as const) {
    it(`repeats the $${tranche.toLocaleString()} target`, () => {
      expect(
        [0, 1, 2, 8].map((completed) =>
          standardRecyclingTrancheTarget(
            { type: 'fixed', trancheNominal: tranche },
            completed,
          ),
        ),
      ).toEqual([tranche, tranche, tranche, tranche])
    })
  }

  it('uses remaining private debt as the final partial target', () => {
    expect(
      currentRecyclingTarget(
        { type: 'fixed', trancheNominal: 50_000 },
        3,
        30_000,
      ),
    ).toBe(30_000)
    expect(
      currentRecyclingTarget(
        { type: 'fixed', trancheNominal: 50_000 },
        4,
        0,
      ),
    ).toBeNull()
  })
})

describe('ladder recycling tranche strategy', () => {
  it('doubles every established target without resetting or capping at 200k', () => {
    expect(
      [0, 1, 2, 3, 4, 5].map((completed) =>
        standardRecyclingTrancheTarget({ type: 'ladder' }, completed),
      ),
    ).toEqual([25_000, 50_000, 100_000, 200_000, 400_000, 800_000])
  })

  it('depends on completed events rather than elapsed time', () => {
    expect(standardRecyclingTrancheTarget({ type: 'ladder' }, 0)).toBe(25_000)
    expect(standardRecyclingTrancheTarget({ type: 'ladder' }, 0)).toBe(25_000)
    expect(standardRecyclingTrancheTarget({ type: 'ladder' }, 1)).toBe(50_000)
  })

  it('caps the final ladder target at remaining private debt', () => {
    expect(currentRecyclingTarget({ type: 'ladder' }, 5, 75_000)).toBe(75_000)
  })
})
