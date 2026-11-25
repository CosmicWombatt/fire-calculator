import {
  addCalendarMonths,
  compareISODates,
  firstDayOfMonth,
  isFirstDayOfMonth,
  lastDayOfMonth,
} from '../model/dates'
import type { RuleRepository, SuperRuleSet } from '../rules/repository'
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

type SuperAccessRuleRepository = Pick<RuleRepository<unknown, SuperRuleSet, unknown>, 'resolveSuper'>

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

function resolveAccessThreshold(
  dateOfBirth: ISODate,
  startMonth: ISODate,
  rules: SuperAccessRuleRepository,
  valueName: 'preservationAgeCohorts' | 'unrestrictedAccessAge',
  getAge: (ruleSet: SuperRuleSet) => number,
): { age: number; date: ISODate } {
  for (let month = startMonth; ; month = addCalendarMonths(month, 1)) {
    const monthEnd = lastDayOfMonth(month)
    const resolution = rules.resolveSuper(monthEnd)
    if (resolution.status === 'missing') throw new ProjectionRuleGapError('super', monthEnd)

    const age = getAge(resolution.value)
    const threshold = addCalendarMonths(dateOfBirth, age * 12)
    if (compareISODates(threshold, monthEnd) <= 0) {
      return { age, date: month === startMonth ? threshold : laterDate(threshold, month) }
    }
    // Access ages are held nominally beyond their own known horizon. Use the
    // value's own provenance where the repository gives it: the family flag
    // is also set when an unrelated value is past its horizon.
    const valueStatus = resolution.values[valueName]?.status
    const beyondHorizon = valueStatus === undefined
      ? resolution.projectedBeyondKnownHorizon
      : valueStatus !== 'explicit'
    if (beyondHorizon) {
      return { age, date: laterDate(threshold, month) }
    }
  }
}

export function getEarliestModelledSuperAccess(
  dateOfBirth: ISODate,
  retirementDate: ISODate,
  rules: SuperAccessRuleRepository,
  asOfDate: ISODate,
): ModelledSuperAccessPoint {
  if (compareISODates(retirementDate, dateOfBirth) < 0) {
    throw new RangeError('retirementDate must not be before dateOfBirth')
  }

  if (!isFirstDayOfMonth(retirementDate)) {
    throw new RangeError('retirementDate must be a first-of-month date')
  }

  const startMonth = firstDayOfMonth(asOfDate)
  const { age: preservationAge, date: preservationDate } = resolveAccessThreshold(
    dateOfBirth,
    startMonth,
    rules,
    'preservationAgeCohorts',
    (ruleSet) => getPreservationAge(dateOfBirth, ruleSet),
  )
  const { date: unrestrictedAccessDate } = resolveAccessThreshold(
    dateOfBirth,
    startMonth,
    rules,
    'unrestrictedAccessAge',
    (ruleSet) => ruleSet.unrestrictedAccessAge.value,
  )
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
