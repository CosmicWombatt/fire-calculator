import { describe, expect, it } from 'vitest'
import {
  accessibilityPeriods,
  firstAccessiblePoint,
  preSuperBridgeReference,
} from '../helpers/preSuperBridgeReference'

// Checks the hand reference itself on tiny hand-worked cases. It is not compared
// with the engine here.

// An annual rate whose monthly equivalent is exactly 1%: (1.01)^12 − 1 (§4.4).
const ONE_PERCENT_MONTHLY_ANNUAL = Math.pow(1.01, 12) - 1

describe('preSuperBridgeReference', () => {
  it('zero return, 3-month bridge, single person', () => {
    // Access at the end of month 3: bridge months 0, 1, 2 carry the cash flows;
    // month 3's return (0) is included, its cash flows are post-access.
    // 10,000 − 1,000 − 1,000 − 1,000 = 7,000. PV = 3 × 1,000 = 3,000.
    const r = preSuperBridgeReference({
      openingCapital: 10_000,
      accessMonthIndexByPerson: [3],
      projectionMonths: 120,
      annualReturn: 0,
      inflation: 0,
      monthsFromAsOfToCandidate: 0,
      living: { kind: 'real', monthlyAsOf: 1_000 },
    })
    expect(r.firstAccessPoint).toEqual({
      monthIndex: 3,
      instant: 'end_of_month',
      returnPeriodsFromCandidateStart: 4,
    })
    expect(r.trace.map((m) => m.closing)).toEqual([9_000, 8_000, 7_000, 7_000])
    expect(r.trace[3].living).toBe(0)
    expect(r.residualNominal).toBe(7_000)
    expect(r.analyticalPreSuperLivingCapitalAtFire).toBe(3_000)
    expect(r.optimisticPreSuperBound).toBe(3_000)
    expect(r.projectedResidualNominal).toBe(7_000)
    expect(r.allMonthsFunded).toBe(true)
  })

  it('constant 1% monthly return, 2-month bridge', () => {
    // Month 0: 10,000 × 1.01 = 10,100 − 100 = 10,000.
    // Month 1: 10,000 × 1.01 = 10,100 − 100 = 10,000.
    // Month 2 (access month): return only → 10,100.
    // PV = 100/1.01 + 100/1.0201 = 99.00990099 + 98.02960494 = 197.03950593.
    // Projected: (10,000 − 197.03950593) × 1.01^3 = 9,802.96049407 × 1.030301 = 10,100.
    const r = preSuperBridgeReference({
      openingCapital: 10_000,
      accessMonthIndexByPerson: [2],
      projectionMonths: 120,
      annualReturn: ONE_PERCENT_MONTHLY_ANNUAL,
      inflation: 0,
      monthsFromAsOfToCandidate: 0,
      living: { kind: 'nominal', schedule: [100, 100, 100] },
    })
    expect(r.trace[0].monthlyReturn).toBeCloseTo(0.01, 12)
    expect(r.trace[0].closing).toBeCloseTo(10_000, 8)
    expect(r.trace[1].closing).toBeCloseTo(10_000, 8)
    expect(r.residualNominal).toBeCloseTo(10_100, 8)
    expect(r.analyticalPreSuperLivingCapitalAtFire).toBeCloseTo(197.03950593, 6)
    expect(r.projectedResidualNominal).toBeCloseTo(10_100, 8)
  })

  it('couple with pay_off, mortgage schedule and inflation, zero return', () => {
    // Person A accesses at the end of month 2, Person B at the end of month 5.
    // Inflation is 1% a month, so living at month m is 100 × 1.01^m: 100, 101.
    // Opening: 5,000 − payoff 1,000 = 4,000.
    // Month 0: 4,000 − 100 − 50 = 3,850. Month 1: 3,850 − 101 − 50 = 3,699.
    // Month 2: access month, zero return, no bridge cash flows → residual 3,699.
    // Living PV 201, mortgage 1,000 (undiscounted payoff) + 100 → bound 1,301.
    // Projected: 5,000 − 1,301 = 3,699. Real at month 2: 3,699 / 1.0201 = 3,626.11508675.
    const r = preSuperBridgeReference({
      openingCapital: 5_000,
      accessMonthIndexByPerson: [2, 5],
      projectionMonths: 12,
      annualReturn: 0,
      inflation: ONE_PERCENT_MONTHLY_ANNUAL,
      monthsFromAsOfToCandidate: 0,
      living: { kind: 'real', monthlyAsOf: 100 },
      mortgageSchedule: Array(12).fill(50),
      remainingPayoff: 1_000,
    })
    expect(r.trace[0].payoff).toBe(1_000)
    expect(r.trace[0].closing).toBeCloseTo(3_850, 8)
    expect(r.trace[1].living).toBeCloseTo(101, 10)
    expect(r.residualNominal).toBeCloseTo(3_699, 8)
    expect(r.analyticalPreSuperLivingCapitalAtFire).toBeCloseTo(201, 8)
    expect(r.analyticalPreSuperMortgageCapitalAtFire).toBe(1_100)
    expect(r.optimisticPreSuperBound).toBeCloseTo(1_301, 8)
    expect(r.projectedResidualNominal).toBeCloseTo(3_699, 8)
    expect(r.residualReal).toBeCloseTo(3_626.11508675, 6)
    expect(r.periods).toEqual([
      { startMonthIndex: 0, endMonthIndex: 2 },
      { startMonthIndex: 2, endMonthIndex: 5 },
      { startMonthIndex: 5, endMonthIndex: 12 },
    ])
  })

  it('start_of_month access: empty bridge, payoff is post-access', () => {
    const r = preSuperBridgeReference({
      openingCapital: 5_000,
      accessMonthIndexByPerson: [-1, 40],
      projectionMonths: 120,
      annualReturn: 0.07,
      inflation: 0.03,
      monthsFromAsOfToCandidate: 6,
      living: { kind: 'real', monthlyAsOf: 100 },
      remainingPayoff: 1_000,
    })
    expect(r.firstAccessPoint).toEqual({
      monthIndex: 0,
      instant: 'start_of_month',
      returnPeriodsFromCandidateStart: 0,
    })
    expect(r.trace).toEqual([])
    expect(r.residualNominal).toBe(5_000)
    expect(r.optimisticPreSuperBound).toBe(0)
  })

  it('first access after projectionEndDate: whole horizon is pre-super; unfunded month flagged', () => {
    // 3 projected months, access in month 5. 250 − 100 − 100 − 100 = −50, month 2 unfunded.
    const r = preSuperBridgeReference({
      openingCapital: 250,
      accessMonthIndexByPerson: [5],
      projectionMonths: 3,
      annualReturn: 0,
      inflation: 0,
      monthsFromAsOfToCandidate: 0,
      living: { kind: 'real', monthlyAsOf: 100 },
    })
    expect(r.firstAccessPoint).toBeNull()
    expect(r.trace.map((m) => m.closing)).toEqual([150, 50, -50])
    expect(r.trace.map((m) => m.funded)).toEqual([true, true, false])
    expect(r.allMonthsFunded).toBe(false)
    expect(r.residualNominal).toBe(-50)
    expect(r.projectedResidualNominal).toBe(-50)
  })

  it('deflator base counts whole months from the as-of month (§4.4)', () => {
    // monthsFromAsOfToCandidate 12, inflation 3%: month 0 living = 1,000 × 1.03 = 1,030;
    // month 1 living = 1,000 × 1.03^(13/12). Zero return, access at end of month 1.
    // Bridge: one cash flow (month 0). Residual = 10,000 − 1,030 = 8,970 nominal,
    // valued at month 1: real = 8,970 / 1.03^(13/12).
    // 1.03^(1/12) = 1.002466269772; 1.03^(13/12) = 1.032540257865;
    // real = 8,970 / 1.032540257865 = 8,687.31261
    // Bound = 1,030 nominal, real from the candidate month = 1,030 / 1.03 = 1,000.
    const r = preSuperBridgeReference({
      openingCapital: 10_000,
      accessMonthIndexByPerson: [1],
      projectionMonths: 24,
      annualReturn: 0,
      inflation: 0.03,
      monthsFromAsOfToCandidate: 12,
      living: { kind: 'real', monthlyAsOf: 1_000 },
    })
    expect(r.trace[0].living).toBeCloseTo(1_030, 10)
    expect(r.residualNominal).toBeCloseTo(8_970, 10)
    expect(r.residualValuationMonthIndex).toBe(1)
    expect(r.residualReal).toBeCloseTo(8_970 / 1.032540257865, 6)
    expect(r.residualReal).toBeCloseTo(8_687.31261, 4)
    expect(r.optimisticPreSuperBoundReal).toBeCloseTo(1_000, 10)
  })

  it('dated returns: simulated residual equals the analytical projection', () => {
    const annual = [0.05, 0.12, -0.2, 0.08, 0.03, 0.1, 0.0]
    const r = preSuperBridgeReference({
      openingCapital: 300_000,
      accessMonthIndexByPerson: [6, 30],
      projectionMonths: 60,
      annualReturn: annual,
      inflation: 0.025,
      monthsFromAsOfToCandidate: 17,
      living: { kind: 'real', monthlyAsOf: 4_500 },
      mortgageSchedule: [2_100, 2_100, 2_100, 2_100, 2_100, 2_100, 2_100],
      remainingPayoff: 0,
    })
    expect(r.trace).toHaveLength(7)
    expect(r.projectedResidualNominal).toBeCloseTo(r.residualNominal, 6)
  })
})

describe('firstAccessiblePoint and accessibilityPeriods', () => {
  it('access during the candidate month is one return period (§14.1)', () => {
    expect(firstAccessiblePoint([0], 12)).toEqual({
      monthIndex: 0,
      instant: 'end_of_month',
      returnPeriodsFromCandidateStart: 1,
    })
  })

  it('same-month access gives an empty middle period', () => {
    expect(accessibilityPeriods([4, 4], 10)).toEqual([
      { startMonthIndex: 0, endMonthIndex: 4 },
      { startMonthIndex: 4, endMonthIndex: 4 },
      { startMonthIndex: 4, endMonthIndex: 10 },
    ])
  })
})
