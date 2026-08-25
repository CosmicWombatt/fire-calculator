import { describe, expect, it } from 'vitest'

import {
  applyReturnSchedule,
  presentValueOfEndOfMonthCashFlowsThroughSchedule,
  futureValueAfterPeriods,
  presentValueOfEndOfMonthCashFlows,
  presentValueOfLevelEndOfMonthAnnuity,
  presentValueOfTerminalAmount,
} from '../../src/model/presentValue'

describe('presentValueOfEndOfMonthCashFlows', () => {
  it('discounts the first cash flow by one period', () => {
    // At 100% per month: 100/2 + 200/4 + 400/8 = 150.
    expect(
      presentValueOfEndOfMonthCashFlows([100, 200, 400], 1),
    ).toBe(150)
  })

  it('supports varying signed nominal cash flows', () => {
    // At 25% per month: 125/1.25 - 62.5/1.25^2 = 100 - 40.
    expect(presentValueOfEndOfMonthCashFlows([125, -62.5], 0.25)).toBe(60)
  })

  it('returns the undiscounted sum at a zero rate', () => {
    expect(presentValueOfEndOfMonthCashFlows([10, 20, 30], 0)).toBe(60)
  })

  it('returns zero for an empty sequence', () => {
    expect(presentValueOfEndOfMonthCashFlows([], 0.05)).toBe(0)
  })

  it('uses the actual sequence of changing monthly discount factors', () => {
    const rates = [0.01, 0.02, 0.03]
    const expected = 100 / 1.01 + 100 / (1.01 * 1.02) + 100 / (1.01 * 1.02 * 1.03)
    expect(presentValueOfEndOfMonthCashFlowsThroughSchedule([100, 100, 100], rates)).toBeCloseTo(expected)
    expect(applyReturnSchedule(expected, rates)).toBeCloseTo(expected * 1.01 * 1.02 * 1.03)
  })

  it('supports a negative monthly discount rate above a total loss', () => {
    // At -50% per month: month 1 is 100/0.5 and month 2 is 100/0.25.
    expect(presentValueOfEndOfMonthCashFlows([100, 100], -0.5)).toBe(600)
  })
})

describe('presentValueOfLevelEndOfMonthAnnuity', () => {
  it('calculates a manually derived end-of-month annuity value', () => {
    // At 100% per month: 100/2 + 100/4 + 100/8 = 87.5.
    expect(presentValueOfLevelEndOfMonthAnnuity(100, 3, 1)).toBe(87.5)
  })

  it('matches an independently enumerated cash-flow example', () => {
    // At 25% per month: 125/1.25 + 125/1.25^2 = 100 + 80.
    expect(presentValueOfLevelEndOfMonthAnnuity(125, 2, 0.25)).toBe(180)
  })

  it('supports zero rates and zero periods', () => {
    expect(presentValueOfLevelEndOfMonthAnnuity(250, 4, 0)).toBe(1_000)
    expect(presentValueOfLevelEndOfMonthAnnuity(250, 0, 0.05)).toBe(0)
  })
})

describe('terminal present value and future value', () => {
  it('discounts a terminal amount by its explicit number of periods', () => {
    // At 100% per month: 800/2^3 = 100.
    expect(presentValueOfTerminalAmount(800, 3, 1)).toBe(100)
  })

  it('uses zero periods only when explicitly supplied', () => {
    expect(presentValueOfTerminalAmount(800, 0, 1)).toBe(800)
  })

  it('projects residual capital with the corresponding future-value identity', () => {
    // At 100% per month: 100 * 2^3 = 800.
    expect(futureValueAfterPeriods(100, 3, 1)).toBe(800)
  })

  it('round-trips a residual amount without rounding', () => {
    const residualAtCandidate = 12_345.678901
    const residualAtFirstAccess = futureValueAfterPeriods(
      residualAtCandidate,
      7,
      0.004,
    )

    expect(
      presentValueOfTerminalAmount(residualAtFirstAccess, 7, 0.004),
    ).toBeCloseTo(residualAtCandidate, 10)
    expect(residualAtFirstAccess).not.toBe(Math.round(residualAtFirstAccess))
  })

  it('supports zero rates', () => {
    expect(presentValueOfTerminalAmount(123.45, 20, 0)).toBe(123.45)
    expect(futureValueAfterPeriods(123.45, 20, 0)).toBe(123.45)
  })
})

describe('invalid mathematical inputs', () => {
  it.each([-1, -1.01, Number.NaN, Number.POSITIVE_INFINITY])(
    'rejects unsupported monthly rate %s',
    (monthlyRate) => {
      expect(() =>
        presentValueOfTerminalAmount(100, 1, monthlyRate),
      ).toThrow(RangeError)
    },
  )

  it.each([-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY])(
    'rejects unsupported period count %s',
    (periods) => {
      expect(() => presentValueOfTerminalAmount(100, periods, 0.01)).toThrow(
        RangeError,
      )
    },
  )

  it('rejects non-finite cash flows and amounts', () => {
    expect(() =>
      presentValueOfEndOfMonthCashFlows([100, Number.NaN], 0.01),
    ).toThrow(RangeError)
    expect(() =>
      presentValueOfLevelEndOfMonthAnnuity(Number.POSITIVE_INFINITY, 2, 0.01),
    ).toThrow(RangeError)
    expect(() => futureValueAfterPeriods(Number.NaN, 2, 0.01)).toThrow(
      RangeError,
    )
  })

  it('rejects numeric overflow instead of returning infinity', () => {
    expect(() => futureValueAfterPeriods(Number.MAX_VALUE, 2, 1)).toThrow(
      RangeError,
    )
  })
})
