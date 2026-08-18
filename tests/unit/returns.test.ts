import { describe, expect, it } from 'vitest'

import {
  annualEffectiveRateToMonthly,
  calculateRealAnnualReturn,
} from '../../src/model/returns'

describe('annualEffectiveRateToMonthly', () => {
  it('converts an effective annual rate using geometric compounding', () => {
    expect(annualEffectiveRateToMonthly(0.12)).toBeCloseTo(
      0.009488792934583046,
      15,
    )
  })

  it('reproduces the annual rate after twelve months of compounding', () => {
    const annualRate = 0.073
    const monthlyRate = annualEffectiveRateToMonthly(annualRate)

    expect((1 + monthlyRate) ** 12 - 1).toBeCloseTo(annualRate, 14)
  })

  it('does not approximate an investment return by dividing by twelve', () => {
    expect(annualEffectiveRateToMonthly(0.12)).not.toBeCloseTo(0.12 / 12, 6)
  })

  it('supports zero and a total annual loss', () => {
    expect(annualEffectiveRateToMonthly(0)).toBe(0)
    expect(annualEffectiveRateToMonthly(-1)).toBe(-1)
  })

  it.each([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])(
    'rejects the non-finite rate %s',
    (rate) => {
      expect(() => annualEffectiveRateToMonthly(rate)).toThrow(RangeError)
    },
  )

  it('rejects rates below a total loss', () => {
    expect(() => annualEffectiveRateToMonthly(-1.01)).toThrow(RangeError)
  })
})

describe('calculateRealAnnualReturn', () => {
  it('removes inflation geometrically from the nominal return', () => {
    expect(calculateRealAnnualReturn(0.08, 0.03)).toBeCloseTo(
      0.04854368932038833,
      15,
    )
  })

  it('returns zero when nominal return equals inflation', () => {
    expect(calculateRealAnnualReturn(0.025, 0.025)).toBe(0)
  })

  it('supports a negative real return', () => {
    expect(calculateRealAnnualReturn(0.01, 0.03)).toBeCloseTo(
      -0.01941747572815533,
      15,
    )
  })

  it('rejects inflation at or below negative one', () => {
    expect(() => calculateRealAnnualReturn(0.05, -1)).toThrow(RangeError)
    expect(() => calculateRealAnnualReturn(0.05, -1.01)).toThrow(RangeError)
  })

  it('rejects invalid nominal returns and non-finite inflation', () => {
    expect(() => calculateRealAnnualReturn(-1.01, 0.02)).toThrow(RangeError)
    expect(() => calculateRealAnnualReturn(0.05, Number.NaN)).toThrow(
      RangeError,
    )
  })
})
