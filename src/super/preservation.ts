import {
  addCalendarMonths,
  compareISODates,
  firstDayOfMonth,
  isFirstDayOfMonth,
} from '../model/dates'
import type { ISODate } from '../types/inputs'

export type SuperAccessInstant = 'start_of_month' | 'end_of_month'

export interface ModelledSuperAccessPoint {
  preservationAge: number
  preservationDate: ISODate
  age65Date: ISODate
  exactAccessDate: ISODate
  accessMonth: ISODate
  accessInstant: SuperAccessInstant
  accessibleAtStartOfMonth: boolean
  accessibleForEndOfMonth: true
}

interface PreservationAgeCohort {
  bornFrom: ISODate
  preservationAge: number
}

// Ordered newest to oldest so the first matching DOB determines the cohort.
const PRESERVATION_AGE_COHORTS: readonly PreservationAgeCohort[] = [
  { bornFrom: '1964-07-01', preservationAge: 60 },
  { bornFrom: '1963-07-01', preservationAge: 59 },
  { bornFrom: '1962-07-01', preservationAge: 58 },
  { bornFrom: '1961-07-01', preservationAge: 57 },
  { bornFrom: '1960-07-01', preservationAge: 56 },
  { bornFrom: '0001-01-01', preservationAge: 55 },
]

export function getPreservationAge(dateOfBirth: ISODate): number {
  for (const cohort of PRESERVATION_AGE_COHORTS) {
    if (compareISODates(dateOfBirth, cohort.bornFrom) >= 0) {
      return cohort.preservationAge
    }
  }

  throw new RangeError('dateOfBirth is outside the supported date range')
}

export function getPreservationDate(dateOfBirth: ISODate): ISODate {
  return addCalendarMonths(dateOfBirth, getPreservationAge(dateOfBirth) * 12)
}

export function isAtOrAbovePreservationAge(
  dateOfBirth: ISODate,
  atDate: ISODate,
): boolean {
  if (compareISODates(atDate, dateOfBirth) < 0) {
    throw new RangeError('atDate must not be before dateOfBirth')
  }

  return compareISODates(atDate, getPreservationDate(dateOfBirth)) >= 0
}

function laterDate(left: ISODate, right: ISODate): ISODate {
  return compareISODates(left, right) >= 0 ? left : right
}

function earlierDate(left: ISODate, right: ISODate): ISODate {
  return compareISODates(left, right) <= 0 ? left : right
}

export function getEarliestModelledSuperAccess(
  dateOfBirth: ISODate,
  retirementDate: ISODate,
): ModelledSuperAccessPoint {
  if (compareISODates(retirementDate, dateOfBirth) < 0) {
    throw new RangeError('retirementDate must not be before dateOfBirth')
  }

  if (!isFirstDayOfMonth(retirementDate)) {
    throw new RangeError('retirementDate must be a first-of-month date')
  }

  const preservationAge = getPreservationAge(dateOfBirth)
  const preservationDate = getPreservationDate(dateOfBirth)
  const age65Date = addCalendarMonths(dateOfBirth, 65 * 12)
  const retirementConditionAccessDate = laterDate(
    retirementDate,
    preservationDate,
  )
  const exactAccessDate = earlierDate(
    retirementConditionAccessDate,
    age65Date,
  )
  const accessibleAtStartOfMonth = isFirstDayOfMonth(exactAccessDate)

  return {
    preservationAge,
    preservationDate,
    age65Date,
    exactAccessDate,
    accessMonth: firstDayOfMonth(exactAccessDate),
    accessInstant: accessibleAtStartOfMonth
      ? 'start_of_month'
      : 'end_of_month',
    accessibleAtStartOfMonth,
    accessibleForEndOfMonth: true,
  }
}
