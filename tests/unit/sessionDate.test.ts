import { describe, expect, it } from 'vitest'

import { localTodayISODate } from '../../src/features/calculator/sessionDate'

describe('calculator session date', () => {
  it('uses local calendar fields rather than the UTC calendar date', () => {
    const localDate = new Date(2026, 7, 18, 0, 30)
    expect(localTodayISODate(localDate)).toBe('2026-08-18')
  })
})
