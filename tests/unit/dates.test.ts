import { describe, expect, it } from 'vitest'

import { calculateExactAge } from '../../src/engine'
import {
  addCalendarMonths,
  calendarMonthsBetween,
  compareISODates,
  firstDayOfMonth,
  getMonthTargetAgeReached,
  getProjectionStartMonth,
  isFirstDayOfMonth,
} from '../../src/model/dates'

describe('month helpers', () => {
  it('identifies and derives first-of-month dates', () => {
    expect(isFirstDayOfMonth('2026-08-01')).toBe(true)
    expect(isFirstDayOfMonth('2026-08-18')).toBe(false)
    expect(firstDayOfMonth('2026-08-18')).toBe('2026-08-01')
  })

  it('keeps a first-of-month as-of date as the projection start', () => {
    expect(getProjectionStartMonth('2026-08-01')).toBe('2026-08-01')
  })

  it('moves a mid-month as-of date to the following month', () => {
    expect(getProjectionStartMonth('2026-08-18')).toBe('2026-09-01')
  })

  it('adds positive, zero, and negative calendar months', () => {
    expect(addCalendarMonths('2026-03-15', 2)).toBe('2026-05-15')
    expect(addCalendarMonths('2026-03-15', 0)).toBe('2026-03-15')
    expect(addCalendarMonths('2026-03-15', -2)).toBe('2026-01-15')
  })

  it('preserves month-end clamping across June, July, and year rollover', () => {
    expect(addCalendarMonths('2026-06-30', 1)).toBe('2026-07-30')
    expect(addCalendarMonths('2026-12-31', 1)).toBe('2027-01-31')
    expect(addCalendarMonths('2028-01-31', 1)).toBe('2028-02-29')
  })

  it('calculates signed calendar-month distances between identifiers', () => {
    expect(calendarMonthsBetween('2025-11-01', '2026-02-01')).toBe(3)
    expect(calendarMonthsBetween('2026-02-01', '2025-11-01')).toBe(-3)
    expect(calendarMonthsBetween('2026-02-01', '2026-02-01')).toBe(0)
  })
})

describe('date comparison', () => {
  it('compares ISO dates chronologically', () => {
    expect(compareISODates('2026-08-17', '2026-08-18')).toBe(-1)
    expect(compareISODates('2026-08-18', '2026-08-18')).toBe(0)
    expect(compareISODates('2027-01-01', '2026-12-31')).toBe(1)
  })
})

describe('age helpers', () => {
  it.each([
    ['2000-02-29', '2026-02-28', 26],
    ['2000-02-29', '2026-02-27', 25],
    ['1984-11-18', '2026-08-01', 41],
  ] as const)('reports age for %s as at %s through the engine', (birth, asOf, age) => {
    expect(calculateExactAge(birth, asOf)).toBe(age)
  })

  it('calculates completed calendar years from the exact birth date', () => {
    expect(calculateExactAge('1990-08-18', '2026-08-17')).toBe(35)
    expect(calculateExactAge('1990-08-18', '2026-08-18')).toBe(36)
    expect(calculateExactAge('1990-08-18', '2026-08-19')).toBe(36)
  })

  it('derives the month in which the target age is reached', () => {
    expect(getMonthTargetAgeReached('1990-08-18', 100)).toBe('2090-08-01')
  })
})

describe('invalid inputs', () => {
  it.each(['2026-2-01', '2026-02-30', '2026-13-01', 'not-a-date'])(
    'rejects invalid ISO date %s',
    (date) => {
      expect(() => firstDayOfMonth(date)).toThrow(RangeError)
    },
  )

  it('requires month identifiers for calendar-month distance', () => {
    expect(() => calendarMonthsBetween('2026-01-02', '2026-02-01')).toThrow(
      RangeError,
    )
  })

  it('rejects non-integer month and target-age values', () => {
    expect(() => addCalendarMonths('2026-01-01', 1.5)).toThrow(RangeError)
    expect(() => getMonthTargetAgeReached('2000-01-01', 65.5)).toThrow(
      RangeError,
    )
  })

  it('rejects age calculations before birth', () => {
    expect(() => calculateExactAge('2000-01-01', '1999-12-31')).toThrow(
      RangeError,
    )
  })
})
