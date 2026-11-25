import { describe, expect, it } from 'vitest'

import { superRules2026_27 } from '../../src/rules/super/2026-27'
import { getPreservationAge } from '../../src/super/preservation'

describe.each([
  ['1960-06-30', 55],
  ['1960-07-01', 56],
  ['1961-06-30', 56],
  ['1961-07-01', 57],
  ['1962-06-30', 57],
  ['1962-07-01', 58],
  ['1963-06-30', 58],
  ['1963-07-01', 59],
  ['1964-06-30', 59],
  ['1964-07-01', 60],
] as const)(
  'preservation-age DOB boundary %s',
  (dateOfBirth, expectedPreservationAge) => {
    it(`uses preservation age ${expectedPreservationAge}`, () => {
      expect(getPreservationAge(dateOfBirth, superRules2026_27)).toBe(expectedPreservationAge)
    })
  },
)
