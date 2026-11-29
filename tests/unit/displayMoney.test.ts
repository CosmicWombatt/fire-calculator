import { describe, expect, it } from 'vitest'

import {
  formatDetailMoney,
  formatHeadlineMoney,
  formatMoney,
  formatSignedDetailMoney,
  formatWholeDollars,
  roundDetailAmount,
  roundHeadlineAmount,
} from '../../src/features/displayMoney'

describe('projected money rounding', () => {
  it.each([
    [940_000.4, 940_000],
    [1_234_567.89, 1_230_000],
    [1_235_000, 1_240_000],
    [-1_235_000, -1_240_000],
    [999_500, 1_000_000],
    [5_678, 5_680],
    [45.6, 46],
    [0.4, 0],
    [-0.4, 0],
    [0, 0],
  ])('rounds headline %s to %s', (value, expected) => {
    expect(Object.is(roundHeadlineAmount(value), expected)).toBe(true)
  })

  it.each([
    [1_234_549.99, 1_234_500],
    [1_234_550, 1_234_600],
    [-1_234_550, -1_234_600],
    [49.99, 0],
    [-49.99, 0],
    [-50, -100],
    [150, 200],
  ])('rounds detail %s to %s', (value, expected) => {
    expect(Object.is(roundDetailAmount(value), expected)).toBe(true)
  })

  it('formats amounts with Australian dollar notation and no decimals', () => {
    expect(formatMoney(-0)).toBe('$0')
    expect(formatHeadlineMoney(1_234_567.89)).toBe('$1,230,000')
    expect(formatDetailMoney(80_049)).toBe('$80,000')
  })

  it.each([
    [1234.5, '$1,235'],
    [-1234.5, '−$1,235'],
    [-0.4, '$0'],
    [0, '$0'],
  ])('formats whole dollars %s as %s', (value, expected) => {
    expect(formatWholeDollars(value)).toBe(expected)
  })

  it.each([
    [12_345, '+$12,300'],
    [-12_355, '−$12,400'],
    [49, '$0'],
    [-49, '$0'],
  ])('formats signed detail %s as %s', (value, expected) => {
    expect(formatSignedDetailMoney(value)).toBe(expected)
  })
})
