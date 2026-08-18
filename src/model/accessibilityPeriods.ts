import {
  calendarMonthsBetween,
  compareISODates,
  firstDayOfMonth,
  isFirstDayOfMonth,
} from './dates'
import type { ISODate } from '../types/inputs'

export type MonthInstant = 'start_of_month' | 'end_of_month'

export interface PersonSuperAccessDate {
  personId: string
  exactAccessDate: ISODate
}

export interface AccessibleSuperPoint {
  month: ISODate
  instant: MonthInstant
  returnPeriodsFromCandidateStart: number
}

export interface SuperAccessibilityEvent extends AccessibleSuperPoint {
  personIdsBecomingAccessible: readonly string[]
  accessiblePersonIdsAfterEvent: readonly string[]
  exactAccessDates: Readonly<Record<string, ISODate>>
}

export interface AccessibilityPeriods {
  candidateMonth: ISODate
  accessiblePersonIdsAtCandidateStart: readonly string[]
  firstAccessibleSuperPointAtCandidate: AccessibleSuperPoint | null
  accessibilityEvents: readonly SuperAccessibilityEvent[]
  subsequentAccessibilityEvents: readonly SuperAccessibilityEvent[]
}

/**
 * Builds super-access transitions only. Age Pension eligibility is deliberately
 * outside this timeline because it is a separate legal and modelling concept.
 */
export function buildAccessibilityPeriods(
  candidateMonth: ISODate,
  personAccessDates: readonly PersonSuperAccessDate[],
): AccessibilityPeriods {
  if (!isFirstDayOfMonth(candidateMonth)) {
    throw new RangeError('candidateMonth must be a first-of-month date')
  }

  assertUniquePersonIds(personAccessDates)

  const orderedAccessDates = [...personAccessDates].sort(comparePersonAccess)
  const accessibleAtStart = orderedAccessDates.filter(
    ({ exactAccessDate }) =>
      compareISODates(exactAccessDate, candidateMonth) <= 0,
  )
  const futureAccessDates = orderedAccessDates.filter(
    ({ exactAccessDate }) =>
      compareISODates(exactAccessDate, candidateMonth) > 0,
  )

  const accessiblePersonIds = accessibleAtStart.map(({ personId }) => personId)
  const events: SuperAccessibilityEvent[] = []

  if (accessibleAtStart.length > 0) {
    events.push({
      month: candidateMonth,
      instant: 'start_of_month',
      returnPeriodsFromCandidateStart: 0,
      personIdsBecomingAccessible: [...accessiblePersonIds],
      accessiblePersonIdsAfterEvent: [...accessiblePersonIds],
      exactAccessDates: toExactAccessDateRecord(accessibleAtStart),
    })
  }

  for (let index = 0; index < futureAccessDates.length; ) {
    const accessMonth = firstDayOfMonth(futureAccessDates[index].exactAccessDate)
    const sameMonth: PersonSuperAccessDate[] = []

    while (
      index < futureAccessDates.length &&
      firstDayOfMonth(futureAccessDates[index].exactAccessDate) === accessMonth
    ) {
      sameMonth.push(futureAccessDates[index])
      accessiblePersonIds.push(futureAccessDates[index].personId)
      index += 1
    }

    events.push({
      month: accessMonth,
      instant: 'end_of_month',
      returnPeriodsFromCandidateStart:
        calendarMonthsBetween(candidateMonth, accessMonth) + 1,
      personIdsBecomingAccessible: sameMonth.map(({ personId }) => personId),
      accessiblePersonIdsAfterEvent: [...accessiblePersonIds],
      exactAccessDates: toExactAccessDateRecord(sameMonth),
    })
  }

  const firstEvent = events[0]

  return {
    candidateMonth,
    accessiblePersonIdsAtCandidateStart: accessibleAtStart.map(
      ({ personId }) => personId,
    ),
    firstAccessibleSuperPointAtCandidate:
      firstEvent === undefined
        ? null
        : {
            month: firstEvent.month,
            instant: firstEvent.instant,
            returnPeriodsFromCandidateStart:
              firstEvent.returnPeriodsFromCandidateStart,
          },
    accessibilityEvents: events,
    subsequentAccessibilityEvents: events.slice(1),
  }
}

export function firstAccessibleSuperPointAtCandidate(
  candidateMonth: ISODate,
  personAccessDates: readonly PersonSuperAccessDate[],
): AccessibleSuperPoint | null {
  return buildAccessibilityPeriods(candidateMonth, personAccessDates)
    .firstAccessibleSuperPointAtCandidate
}

function comparePersonAccess(
  left: PersonSuperAccessDate,
  right: PersonSuperAccessDate,
): number {
  const dateComparison = compareISODates(
    left.exactAccessDate,
    right.exactAccessDate,
  )

  return dateComparison === 0
    ? left.personId.localeCompare(right.personId)
    : dateComparison
}

function toExactAccessDateRecord(
  accessDates: readonly PersonSuperAccessDate[],
): Readonly<Record<string, ISODate>> {
  return Object.fromEntries(
    accessDates.map(({ personId, exactAccessDate }) => [
      personId,
      exactAccessDate,
    ]),
  )
}

function assertUniquePersonIds(
  accessDates: readonly PersonSuperAccessDate[],
): void {
  const personIds = new Set<string>()

  for (const { personId } of accessDates) {
    if (personIds.has(personId)) {
      throw new RangeError(`duplicate personId: ${personId}`)
    }
    personIds.add(personId)
  }
}
