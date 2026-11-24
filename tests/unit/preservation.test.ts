import { describe, expect, it } from 'vitest'

import { superRules2026_27 } from '../../src/rules/super/2026-27'
import {
  getEarliestModelledSuperAccess,
  getPreservationAge,
  getPreservationDate,
  isAtOrAbovePreservationAge,
} from '../../src/super/preservation'

describe('preservation age', () => {
  it.each([
    ['1964-07-01', '1964-07-01', 60],
    ['1964-06-30', '1963-07-01', 59],
  ] as const)('uses the rule cohort for a birth date of %s', (dateOfBirth, bornFrom, expectedAge) => {
    const cohort = superRules2026_27.preservationAgeCohorts.value.find((cohort) => cohort.bornFrom === bornFrom)

    expect(cohort?.preservationAge).toBe(expectedAge)
    expect(getPreservationAge(dateOfBirth, superRules2026_27)).toBe(cohort?.preservationAge)
  })

  it.each([
    ['1959-12-31', 55],
    ['1960-07-01', 56],
    ['1961-07-01', 57],
    ['1962-07-01', 58],
    ['1963-07-01', 59],
    ['1964-07-01', 60],
    ['1990-05-20', 60],
  ] as const)('derives age %s as %i', (dateOfBirth, expectedAge) => {
    expect(getPreservationAge(dateOfBirth, superRules2026_27)).toBe(expectedAge)
  })

  it('derives the exact preservation birthday', () => {
    expect(getPreservationDate('1990-09-17', superRules2026_27)).toBe('2050-09-17')
  })

  it('checks one day before, on, and one day after preservation age', () => {
    const dateOfBirth = '1990-09-17'

    expect(isAtOrAbovePreservationAge(dateOfBirth, '2050-09-16', superRules2026_27)).toBe(false)
    expect(isAtOrAbovePreservationAge(dateOfBirth, '2050-09-17', superRules2026_27)).toBe(true)
    expect(isAtOrAbovePreservationAge(dateOfBirth, '2050-09-18', superRules2026_27)).toBe(true)
  })
})

describe('earliest modelled super access', () => {
  it('uses the unrestricted access age from the supplied super rules', () => {
    const rules = {
      ...superRules2026_27,
      unrestrictedAccessAge: { ...superRules2026_27.unrestrictedAccessAge, value: 67 },
    }

    expect(getEarliestModelledSuperAccess('1970-01-15', '2040-01-01', rules).exactAccessDate).toBe('2037-01-15')
    expect(getEarliestModelledSuperAccess('1970-01-15', '2040-01-01', superRules2026_27).exactAccessDate).toBe('2035-01-15')
  })

  it('delays access to preservation age when retirement is earlier', () => {
    const access = getEarliestModelledSuperAccess(
      '1990-09-17',
      '2048-01-01',
      superRules2026_27,
    )

    expect(access.exactAccessDate).toBe('2050-09-17')
    expect(access.accessMonth).toBe('2050-09-01')
    expect(access.accessInstant).toBe('end_of_month')
    expect(access.accessibleAtStartOfMonth).toBe(false)
    expect(access.accessibleForEndOfMonth).toBe(true)
  })

  it('allows access from retirement when already at preservation age', () => {
    const access = getEarliestModelledSuperAccess(
      '1990-09-17',
      '2051-02-01',
      superRules2026_27,
    )

    expect(access.exactAccessDate).toBe('2051-02-01')
    expect(access.accessMonth).toBe('2051-02-01')
    expect(access.accessInstant).toBe('start_of_month')
  })

  it('treats a first-day birthday as start-of-month access', () => {
    const access = getEarliestModelledSuperAccess(
      '1990-09-01',
      '2048-01-01',
      superRules2026_27,
    )

    expect(access.exactAccessDate).toBe('2050-09-01')
    expect(access.accessInstant).toBe('start_of_month')
    expect(access.accessibleAtStartOfMonth).toBe(true)
  })

  it('treats a birthday during the month as end-of-month access', () => {
    const access = getEarliestModelledSuperAccess(
      '1990-09-17',
      '2048-01-01',
      superRules2026_27,
    )

    expect(access.accessMonth).toBe('2050-09-01')
    expect(access.exactAccessDate).toBe('2050-09-17')
    expect(access.accessInstant).toBe('end_of_month')
  })

  it('allows access at age 65 even when retirement is later', () => {
    const access = getEarliestModelledSuperAccess(
      '2000-05-20',
      '2070-01-01',
      superRules2026_27,
    )

    expect(access.age65Date).toBe('2065-05-20')
    expect(access.exactAccessDate).toBe('2065-05-20')
    expect(access.accessMonth).toBe('2065-05-01')
    expect(access.accessInstant).toBe('end_of_month')
  })

  it('calculates access independently for people with different DOBs', () => {
    const olderPerson = getEarliestModelledSuperAccess(
      '1985-03-10',
      '2044-01-01',
      superRules2026_27,
    )
    const youngerPerson = getEarliestModelledSuperAccess(
      '1988-11-25',
      '2044-01-01',
      superRules2026_27,
    )

    expect(olderPerson.exactAccessDate).toBe('2045-03-10')
    expect(youngerPerson.exactAccessDate).toBe('2048-11-25')
  })

  it('requires retirement to use the model first-of-month convention', () => {
    expect(() =>
      getEarliestModelledSuperAccess('1990-01-01', '2050-01-02', superRules2026_27),
    ).toThrow(RangeError)
  })
})
