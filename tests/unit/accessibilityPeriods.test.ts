import { describe, expect, it } from 'vitest'

import {
  buildAccessibilityPeriods,
  firstAccessibleSuperPointAtCandidate,
} from '../../src/model/accessibilityPeriods'

describe('firstAccessibleSuperPointAtCandidate', () => {
  it('uses zero periods when super is accessible at the 1 September opening', () => {
    expect(
      firstAccessibleSuperPointAtCandidate('2050-09-01', [
        { personId: 'person-a', exactAccessDate: '2050-08-17' },
      ]),
    ).toEqual({
      month: '2050-09-01',
      instant: 'start_of_month',
      returnPeriodsFromCandidateStart: 0,
    })
  })

  it('uses one period when preservation age is reached on 17 September', () => {
    expect(
      firstAccessibleSuperPointAtCandidate('2050-09-01', [
        { personId: 'person-a', exactAccessDate: '2050-09-17' },
      ]),
    ).toEqual({
      month: '2050-09-01',
      instant: 'end_of_month',
      returnPeriodsFromCandidateStart: 1,
    })
  })

  it('uses three periods when super first becomes accessible in November', () => {
    expect(
      firstAccessibleSuperPointAtCandidate('2050-09-01', [
        { personId: 'person-a', exactAccessDate: '2050-11-17' },
      ]),
    ).toEqual({
      month: '2050-11-01',
      instant: 'end_of_month',
      returnPeriodsFromCandidateStart: 3,
    })
  })

  it('returns null when there are no super accounts', () => {
    expect(firstAccessibleSuperPointAtCandidate('2050-09-01', [])).toBeNull()
  })
})

describe('buildAccessibilityPeriods', () => {
  it('represents no access, Person A access, then both people access', () => {
    const result = buildAccessibilityPeriods('2050-09-01', [
      { personId: 'person-b', exactAccessDate: '2051-02-03' },
      { personId: 'person-a', exactAccessDate: '2050-11-17' },
    ])

    expect(result.accessiblePersonIdsAtCandidateStart).toEqual([])
    expect(result.accessibilityEvents).toEqual([
      {
        month: '2050-11-01',
        instant: 'end_of_month',
        returnPeriodsFromCandidateStart: 3,
        personIdsBecomingAccessible: ['person-a'],
        accessiblePersonIdsAfterEvent: ['person-a'],
        exactAccessDates: { 'person-a': '2050-11-17' },
      },
      {
        month: '2051-02-01',
        instant: 'end_of_month',
        returnPeriodsFromCandidateStart: 6,
        personIdsBecomingAccessible: ['person-b'],
        accessiblePersonIdsAfterEvent: ['person-a', 'person-b'],
        exactAccessDates: { 'person-b': '2051-02-03' },
      },
    ])
    expect(result.subsequentAccessibilityEvents).toEqual([
      result.accessibilityEvents[1],
    ])
  })

  it('keeps opening access distinct from super becoming accessible later that month', () => {
    const result = buildAccessibilityPeriods('2050-09-01', [
      { personId: 'person-a', exactAccessDate: '2050-09-01' },
      { personId: 'person-b', exactAccessDate: '2050-09-17' },
    ])

    expect(result.accessibilityEvents).toMatchObject([
      {
        instant: 'start_of_month',
        returnPeriodsFromCandidateStart: 0,
        personIdsBecomingAccessible: ['person-a'],
        accessiblePersonIdsAfterEvent: ['person-a'],
      },
      {
        instant: 'end_of_month',
        returnPeriodsFromCandidateStart: 1,
        personIdsBecomingAccessible: ['person-b'],
        accessiblePersonIdsAfterEvent: ['person-a', 'person-b'],
      },
    ])
  })

  it('groups people becoming accessible in the same month into one transition', () => {
    const result = buildAccessibilityPeriods('2050-09-01', [
      { personId: 'person-b', exactAccessDate: '2050-11-20' },
      { personId: 'person-a', exactAccessDate: '2050-11-05' },
    ])

    expect(result.accessibilityEvents).toHaveLength(1)
    expect(result.accessibilityEvents[0]).toMatchObject({
      personIdsBecomingAccessible: ['person-a', 'person-b'],
      accessiblePersonIdsAfterEvent: ['person-a', 'person-b'],
      exactAccessDates: {
        'person-a': '2050-11-05',
        'person-b': '2050-11-20',
      },
    })
  })

  it('rejects non-month candidate dates and duplicate people', () => {
    expect(() => buildAccessibilityPeriods('2050-09-02', [])).toThrow(
      RangeError,
    )
    expect(() =>
      buildAccessibilityPeriods('2050-09-01', [
        { personId: 'person-a', exactAccessDate: '2050-09-17' },
        { personId: 'person-a', exactAccessDate: '2050-11-17' },
      ]),
    ).toThrow(RangeError)
  })
})
