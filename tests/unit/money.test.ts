import { describe, expect, it } from 'vitest'

import { toAsOfReal, toNominalAtDate } from '../../src/model/money'

describe('money basis conversion', () => {
  it('converts an as-of real amount to a future nominal amount', () => {
    // Independently calculated compound value after ten annual periods.
    expect(toNominalAtDate(100_000, 10, 0.025)).toBeCloseTo(
      128_008.45441963566,
      10,
    )
  })

  it('converts a future nominal amount back to as-of real dollars', () => {
    const nominalAmount = 100_000 * 1.025 ** 10

    expect(toAsOfReal(nominalAmount, 10, 0.025)).toBeCloseTo(100_000, 10)
  })

  it('supports fractional years for monthly projection horizons', () => {
    expect(toNominalAtDate(1_000, 1 / 12, 0.12)).toBeCloseTo(
      1_009.488792934583,
      12,
    )
  })

  it('supports zero and negative inflation without rounding', () => {
    expect(toNominalAtDate(1_234.56789, 40, 0)).toBe(1_234.56789)
    expect(toNominalAtDate(1_000, 2, -0.1)).toBeCloseTo(810, 12)
    expect(toAsOfReal(810, 2, -0.1)).toBeCloseTo(1_000, 12)
  })

  it('round-trips without applying display rounding', () => {
    const amount = 12_345.678901234
    const nominalAmount = toNominalAtDate(amount, 7.25, 0.031)

    expect(toAsOfReal(nominalAmount, 7.25, 0.031)).toBeCloseTo(amount, 10)
    expect(nominalAmount).not.toBe(Math.round(nominalAmount))
  })

  it('supports past dates with a negative year offset', () => {
    expect(toNominalAtDate(1_030, -1, 0.03)).toBeCloseTo(1_000, 12)
  })

  it('rejects inflation rates that cannot produce an invertible factor', () => {
    expect(() => toNominalAtDate(100, 1, -1)).toThrow(RangeError)
    expect(() => toAsOfReal(100, 1, -1.01)).toThrow(RangeError)
  })

  it('rejects non-finite amounts, horizons, and rates', () => {
    expect(() => toNominalAtDate(Number.NaN, 1, 0.03)).toThrow(RangeError)
    expect(() => toNominalAtDate(100, Number.POSITIVE_INFINITY, 0.03)).toThrow(
      RangeError,
    )
    expect(() => toAsOfReal(100, 1, Number.NaN)).toThrow(RangeError)
  })

  it('rejects overflow rather than returning infinity', () => {
    expect(() => toNominalAtDate(Number.MAX_VALUE, 2, 1)).toThrow(RangeError)
  })
})
