import {
  addCalendarMonths,
  compareISODates,
  firstDayOfMonth,
  isFirstDayOfMonth,
} from '../model/dates'
import { superRules2026_27 } from '../rules/super/2026-27'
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

export function getPreservationAge(dateOfBirth: ISODate): number {
  for (const cohort of superRules2026_27.preservationAgeCohorts.value) {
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
  const age65Date = addCalendarMonths(dateOfBirth, superRules2026_27.unrestrictedAccessAge.value * 12)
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
