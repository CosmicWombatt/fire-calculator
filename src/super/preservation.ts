import {
  addCalendarMonths,
  compareISODates,
  firstDayOfMonth,
  isFirstDayOfMonth,
} from '../model/dates'
import { australianRuleRepository, type RuleRepository, type SuperRuleSet } from '../rules/repository'
import { ProjectionRuleGapError } from '../rules/ruleGapError'
import type { ISODate } from '../types/inputs'

export type SuperAccessInstant = 'start_of_month' | 'end_of_month'

export interface ModelledSuperAccessPoint {
  preservationAge: number
  preservationDate: ISODate
  age65Date: ISODate // Historical field name for the unrestricted access date.
  exactAccessDate: ISODate
  accessMonth: ISODate
  accessInstant: SuperAccessInstant
  accessibleAtStartOfMonth: boolean
  accessibleForEndOfMonth: true
}

export function resolveSuperAccessRules(
  asOfDate: ISODate,
  rules: Pick<RuleRepository<unknown, SuperRuleSet, unknown>, 'resolveSuper'> = australianRuleRepository,
): SuperRuleSet {
  const resolution = rules.resolveSuper(asOfDate)
  if (resolution.status === 'missing') throw new ProjectionRuleGapError('super', asOfDate)
  return resolution.value
}

export function getPreservationAge(dateOfBirth: ISODate, rules: SuperRuleSet): number {
  for (const cohort of rules.preservationAgeCohorts.value) {
    if (compareISODates(dateOfBirth, cohort.bornFrom) >= 0) {
      return cohort.preservationAge
    }
  }

  throw new RangeError('dateOfBirth is outside the supported date range')
}

export function getPreservationDate(dateOfBirth: ISODate, rules: SuperRuleSet): ISODate {
  return addCalendarMonths(dateOfBirth, getPreservationAge(dateOfBirth, rules) * 12)
}

export function isAtOrAbovePreservationAge(
  dateOfBirth: ISODate,
  atDate: ISODate,
  rules: SuperRuleSet,
): boolean {
  if (compareISODates(atDate, dateOfBirth) < 0) {
    throw new RangeError('atDate must not be before dateOfBirth')
  }

  return compareISODates(atDate, getPreservationDate(dateOfBirth, rules)) >= 0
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
  rules: SuperRuleSet,
): ModelledSuperAccessPoint {
  if (compareISODates(retirementDate, dateOfBirth) < 0) {
    throw new RangeError('retirementDate must not be before dateOfBirth')
  }

  if (!isFirstDayOfMonth(retirementDate)) {
    throw new RangeError('retirementDate must be a first-of-month date')
  }

  const preservationAge = getPreservationAge(dateOfBirth, rules)
  const preservationDate = addCalendarMonths(dateOfBirth, preservationAge * 12)
  const unrestrictedAccessDate = addCalendarMonths(dateOfBirth, rules.unrestrictedAccessAge.value * 12)
  const retirementConditionAccessDate = laterDate(
    retirementDate,
    preservationDate,
  )
  const exactAccessDate = earlierDate(
    retirementConditionAccessDate,
    unrestrictedAccessDate,
  )
  const accessibleAtStartOfMonth = isFirstDayOfMonth(exactAccessDate)

  return {
    preservationAge,
    preservationDate,
    age65Date: unrestrictedAccessDate,
    exactAccessDate,
    accessMonth: firstDayOfMonth(exactAccessDate),
    accessInstant: accessibleAtStartOfMonth
      ? 'start_of_month'
      : 'end_of_month',
    accessibleAtStartOfMonth,
    accessibleForEndOfMonth: true,
  }
}
