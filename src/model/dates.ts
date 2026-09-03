import type { ISODate } from '../types/inputs'

interface DateParts {
  year: number
  month: number
  day: number
}

const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/
const parsedISODateCache = new Map<ISODate, DateParts>()

function isLeapYear(year: number): boolean {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)
}

function daysInMonth(year: number, month: number): number {
  if (month === 2) {
    return isLeapYear(year) ? 29 : 28
  }

  return [4, 6, 9, 11].includes(month) ? 30 : 31
}

function parseISODate(date: ISODate): DateParts {
  const cached = parsedISODateCache.get(date)
  if (cached !== undefined) return cached

  const match = ISO_DATE_PATTERN.exec(date)

  if (match === null) {
    throw new RangeError('date must use YYYY-MM-DD format')
  }

  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])

  if (
    year < 1 ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > daysInMonth(year, month)
  ) {
    throw new RangeError(`invalid calendar date: ${date}`)
  }

  const parts = { year, month, day }
  parsedISODateCache.set(date, parts)
  return parts
}

function formatISODate({ year, month, day }: DateParts): ISODate {
  if (year < 1 || year > 9999) {
    throw new RangeError('year must be between 0001 and 9999')
  }

  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

function compareParts(left: DateParts, right: DateParts): -1 | 0 | 1 {
  const leftValue = left.year * 10_000 + left.month * 100 + left.day
  const rightValue = right.year * 10_000 + right.month * 100 + right.day

  if (leftValue < rightValue) return -1
  if (leftValue > rightValue) return 1
  return 0
}

export function compareISODates(left: ISODate, right: ISODate): -1 | 0 | 1 {
  return compareParts(parseISODate(left), parseISODate(right))
}

export function isFirstDayOfMonth(date: ISODate): boolean {
  return parseISODate(date).day === 1
}

export function firstDayOfMonth(date: ISODate): ISODate {
  const { year, month } = parseISODate(date)
  return formatISODate({ year, month, day: 1 })
}

export function lastDayOfMonth(date: ISODate): ISODate {
  const { year, month } = parseISODate(date)
  return formatISODate({ year, month, day: daysInMonth(year, month) })
}

export function addCalendarMonths(date: ISODate, months: number): ISODate {
  if (!Number.isSafeInteger(months)) {
    throw new RangeError('months must be a safe integer')
  }

  const parts = parseISODate(date)
  const monthIndex = parts.year * 12 + parts.month - 1 + months
  const year = Math.floor(monthIndex / 12)
  const month = ((monthIndex % 12) + 12) % 12 + 1
  const day = Math.min(parts.day, daysInMonth(year, month))

  return formatISODate({ year, month, day })
}

export function getProjectionStartMonth(asOfDate: ISODate): ISODate {
  const month = firstDayOfMonth(asOfDate)
  return isFirstDayOfMonth(asOfDate) ? month : addCalendarMonths(month, 1)
}

export function calendarMonthsBetween(
  startMonth: ISODate,
  endMonth: ISODate,
): number {
  const start = parseISODate(startMonth)
  const end = parseISODate(endMonth)

  if (start.day !== 1 || end.day !== 1) {
    throw new RangeError('calendar month identifiers must be first-of-month dates')
  }

  return (end.year - start.year) * 12 + end.month - start.month
}

export function calculateExactAge(
  dateOfBirth: ISODate,
  atDate: ISODate,
): number {
  const birth = parseISODate(dateOfBirth)
  const at = parseISODate(atDate)

  if (compareParts(at, birth) < 0) {
    throw new RangeError('atDate must not be before dateOfBirth')
  }

  let age = at.year - birth.year
  const anniversaryDay = Math.min(birth.day, daysInMonth(at.year, birth.month))

  if (
    at.month < birth.month ||
    (at.month === birth.month && at.day < anniversaryDay)
  ) {
    age -= 1
  }

  return age
}

export function getMonthTargetAgeReached(
  dateOfBirth: ISODate,
  targetAge: number,
): ISODate {
  if (!Number.isSafeInteger(targetAge) || targetAge < 0) {
    throw new RangeError('targetAge must be a non-negative safe integer')
  }

  const birth = parseISODate(dateOfBirth)

  return formatISODate({
    year: birth.year + targetAge,
    month: birth.month,
    day: 1,
  })
}
