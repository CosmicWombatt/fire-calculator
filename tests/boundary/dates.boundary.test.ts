import { describe, expect, it } from 'vitest'

import {
  addCalendarMonths,
  calculateExactAge,
  getMonthTargetAgeReached,
  getProjectionStartMonth,
} from '../../src/model/dates'

describe('month and year boundaries', () => {
  it('moves a year-end as-of date into January of the next year', () => {
    expect(getProjectionStartMonth('2026-12-31')).toBe('2027-01-01')
  })

  it('crosses year boundaries in both directions', () => {
    expect(addCalendarMonths('2026-12-01', 1)).toBe('2027-01-01')
    expect(addCalendarMonths('2026-01-01', -1)).toBe('2025-12-01')
  })

  it('clamps end-of-month dates to the destination month', () => {
    expect(addCalendarMonths('2026-01-31', 1)).toBe('2026-02-28')
    expect(addCalendarMonths('2026-03-31', 1)).toBe('2026-04-30')
  })
})

describe('leap-year boundaries', () => {
  it('supports 29 February in Gregorian leap years', () => {
    expect(addCalendarMonths('2024-01-31', 1)).toBe('2024-02-29')
    expect(getProjectionStartMonth('2024-02-29')).toBe('2024-03-01')
  })

  it('rejects 29 February in a non-leap year and the year 1900', () => {
    expect(() => addCalendarMonths('2023-02-29', 1)).toThrow(RangeError)
    expect(() => addCalendarMonths('1900-02-29', 1)).toThrow(RangeError)
  })

  it('recognises the Gregorian 400-year leap-year exception', () => {
    expect(addCalendarMonths('2000-01-31', 1)).toBe('2000-02-29')
  })

  it('treats 28 February as the anniversary of a leap-day birth in non-leap years', () => {
    expect(calculateExactAge('2000-02-29', '2023-02-27')).toBe(22)
    expect(calculateExactAge('2000-02-29', '2023-02-28')).toBe(23)
    expect(calculateExactAge('2000-02-29', '2024-02-29')).toBe(24)
  })

  it('derives February as the target-age month for a leap-day birth', () => {
    expect(getMonthTargetAgeReached('2000-02-29', 60)).toBe('2060-02-01')
  })
})
