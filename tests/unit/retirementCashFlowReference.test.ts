import { describe, expect, it } from 'vitest'
import { superRules2026_27 } from '../../src/rules/super/2026-27'
import {
  retirementCashFlowReference,
  superAccessDate,
  type RetirementCashFlowReferenceInput,
} from '../helpers/retirementCashFlowReference'

// Checks the H3 hand reference itself on tiny hand-worked cases. It does not
// compare with the engine; a later task does that.

const base: RetirementCashFlowReferenceInput = {
  asOfMonth: '2030-01-01',
  fireMonth: '2030-01-01',
  projectionEndMonth: '2030-06-01',
  dateOfBirth: '1980-01-01', // access 2040-01-01, after the horizon
  openingNonSuper: 1200,
  openingSuper: 0,
  annualLivingExpenseToday: 2400, // 200 a month
  retirementMultiplier: 1,
  inflation: 0,
  nonSuperNominalReturn: 0,
  superNominalReturn: 0,
  retirementCashReserveMonths: 0,
  targetEndingBalanceReal: 0,
  transferBalanceCapAtCommencement: superRules2026_27.generalTransferBalanceCap.value,
}

describe('retirementCashFlowReference', () => {
  it('derives the access date from the preservation-age cohort', () => {
    expect(superAccessDate('1970-03-15')).toBe('2030-03-15') // born after 1 July 1964: 60
    expect(superAccessDate('1962-08-01')).toBe('2020-08-01') // 1 July 1962 – 30 June 1963: 58
  })

  it('zero-return draw-down: 1200 at 200 a month lasts exactly six months', () => {
    // Each month: nonSuper opens at 1200 − 200(k − 1), pays 200, closes at
    // 1200 − 200k. Month 6 closes at 0. Ending 0 >= target 0, so feasible.
    const r = retirementCashFlowReference(base)
    expect(r.months.map((m) => m.nonSuper.closing)).toEqual([1000, 800, 600, 400, 200, 0])
    expect(r.months.every((m) => m.livingExpense === 200 && m.spendingMet === 200)).toBe(true)
    expect(r.firstUnfundedMonth).toBeNull()
    expect(r.endingInvestableAssets).toBe(0)
    expect(r.feasible).toBe(true)

    // With 1100, month 6 opens at 100: pays 100, shortfall 100, unfunded.
    const short = retirementCashFlowReference({ ...base, openingNonSuper: 1100 })
    const june = short.months[5]
    expect(june.nonSuper.withdrawal).toBe(100)
    expect(june.shortfall).toBe(100)
    expect(june.unfunded).toBe(true)
    expect(short.firstUnfundedMonth).toBe('2030-06-01')
    expect(short.feasible).toBe(false)
  })

  it('inflation escalation, reserve split and the real ending target', () => {
    // asOf 2029-01, fire = end = 2030-01: 12 months elapsed.
    // Expense = 2400 × 0.5 / 12 × 1.1^(12/12) = 110.
    // Reserve = 12 × 110 × 2 / 12 = 220; invested 1000 − 220 = 780; pays 110
    // → 670. Reserve untouched (normal path, §15.3). Ending 670 + 220 = 890.
    // Target 800 real × 1.1 = 880 → feasible; 810 real → 891 → not.
    const input = {
      ...base,
      asOfMonth: '2029-01-01',
      projectionEndMonth: '2030-01-01',
      openingNonSuper: 1000,
      retirementMultiplier: 0.5,
      inflation: 0.1,
      retirementCashReserveMonths: 2,
      targetEndingBalanceReal: 800,
    }
    const r = retirementCashFlowReference(input)
    const [jan] = r.months
    expect(jan.livingExpense).toBeCloseTo(110, 10)
    expect(r.targetRetirementCashReserve).toBeCloseTo(220, 10)
    expect(jan.nonSuper.startTransfer).toBeCloseTo(-220, 10)
    expect(jan.nonSuper.closing).toBeCloseTo(670, 10)
    expect(jan.retirementCashReserve.closing).toBeCloseTo(220, 10)
    expect(jan.retirementCashReserve.withdrawal).toBe(0)
    expect(r.endingInvestableAssets).toBeCloseTo(890, 10)
    expect(r.targetEndingBalanceNominal).toBeCloseTo(880, 10)
    expect(r.feasible).toBe(true)
    expect(retirementCashFlowReference({ ...input, targetEndingBalanceReal: 810 }).feasible).toBe(false)

    // 200 cannot fund the 220 reserve: the candidate fails (§6.2.3).
    const unfundedReserve = retirementCashFlowReference({ ...input, openingNonSuper: 200 })
    expect(unfundedReserve.reserveFunded).toBe(false)
    expect(unfundedReserve.feasible).toBe(false)
    expect(unfundedReserve.endingInvestableAssets).toBeNull()
    expect(unfundedReserve.firstUnfundedMonth).toBe('2030-01-01') // the split month (§14.10)
  })

  it('withdrawal order switches to super at a mid-month access, never earlier', () => {
    // DOB 1970-03-15 → access 2030-03-15 (end_of_month point in March).
    // Fire 2030-01, end 2030-05, zero returns, 200 a month, super 1000.
    // nonSuper 400: Jan 400→200, Feb 200→0, Mar phase commences at month end
    // (1000 under the cap) and pays 200 → 800, Apr 600, May 400.
    const input = {
      ...base,
      projectionEndMonth: '2030-05-01',
      dateOfBirth: '1970-03-15',
      openingNonSuper: 400,
      openingSuper: 1000,
    }
    const r = retirementCashFlowReference(input)
    expect(r.months.map((m) => m.superAccessibleAtEnd)).toEqual([false, false, true, true, true])
    expect(r.months.map((m) => m.nonSuper.closing)).toEqual([200, 0, 0, 0, 0])
    expect(r.months.map((m) => m.retirementPhaseSuper.closing)).toEqual([0, 0, 800, 600, 400])
    expect(r.months.map((m) => m.phaseCommencement)).toEqual([null, null, 'end_of_month', null, null])
    expect(r.months[2].retirementPhaseSuper.endTransfer).toBe(1000)
    expect(r.feasible).toBe(true)

    // nonSuper 300: Feb has 100 left and super is still inaccessible, so the
    // month is unfunded by 100. March still draws on super.
    const short = retirementCashFlowReference({ ...input, openingNonSuper: 300 })
    expect(short.months[1].shortfall).toBe(100)
    expect(short.months[1].accumulationSuper.withdrawal).toBe(0)
    expect(short.firstUnfundedMonth).toBe('2030-02-01')
    expect(short.months[2].retirementPhaseSuper.withdrawal).toBe(200)
    expect(short.feasible).toBe(false)
  })

  it('return timing, the transfer balance cap split and the third withdrawal tier', () => {
    // R chosen so the retirement-phase monthly factor is exactly 1.01.
    // Accumulation annual = R − 10% × R = 0.9R; ga = (1 + 0.9R)^(1/12).
    // DOB 1970-02-01 → access 2030-02-01, a start_of_month point in Feb.
    // Fire 2030-01, end 2030-04, nonSuper 200 at 0%, 200 a month, cap 500.
    // Jan: acc 1000 → 1000·ga (accumulation return); nonSuper 200 → 0.
    // Feb: start move 500 to retirement phase; rp 500 × 1.01 = 505 − 200 = 305;
    //      acc (1000·ga − 500)·ga untouched. Retirement phase pays only the
    //      200 needed (§15.4: no minimum drawdown).
    // Mar: 305 × 1.01 = 308.05 − 200 = 108.05.
    // Apr: 108.05 × 1.01 = 109.1305, all withdrawn; 90.8695 from acc.
    const R = 1.01 ** 12 - 1
    const ga = (1 + 0.9 * R) ** (1 / 12)
    const r = retirementCashFlowReference({
      ...base,
      projectionEndMonth: '2030-04-01',
      dateOfBirth: '1970-02-01',
      openingNonSuper: 200,
      openingSuper: 1000,
      superNominalReturn: R,
      transferBalanceCapAtCommencement: 500,
    })
    const [jan, feb, mar, apr] = r.months
    expect(jan.accumulationSuper.return).toBeCloseTo(1000 * (ga - 1), 9)
    expect(jan.nonSuper.closing).toBe(0)
    expect(jan.accumulationSuper.withdrawal).toBe(0)

    expect(feb.phaseCommencement).toBe('start_of_month')
    expect(feb.retirementPhaseSuper.startTransfer).toBe(500)
    expect(feb.retirementPhaseSuper.return).toBeCloseTo(5, 9)
    expect(feb.retirementPhaseSuper.withdrawal).toBe(200)
    expect(feb.retirementPhaseSuper.closing).toBeCloseTo(305, 9)
    expect(feb.accumulationSuper.closing).toBeCloseTo((1000 * ga - 500) * ga, 9)

    expect(mar.retirementPhaseSuper.closing).toBeCloseTo(108.05, 9)

    expect(apr.retirementPhaseSuper.withdrawal).toBeCloseTo(109.1305, 9)
    expect(apr.retirementPhaseSuper.closing).toBeCloseTo(0, 9)
    expect(apr.accumulationSuper.withdrawal).toBeCloseTo(90.8695, 9)
    expect(apr.accumulationSuper.closing).toBeCloseTo((1000 * ga - 500) * ga ** 3 - 90.8695, 9)
    expect(r.feasible).toBe(true)
  })

  it('29 February reaches an age on 28 February in a non-leap year (§10.1)', () => {
    expect(superAccessDate('1964-02-29')).toBe('2023-02-28') // cohort 59, 2023 not leap
    expect(superAccessDate('1968-02-29')).toBe('2028-02-29') // cohort 60, 2028 leap
  })

  it('non-super CGT drag at the 30% floor when R > inflation, none when R = inflation', () => {
    // R 5%, i 1%: drag = (0.05 − 0.01) × (30% + 0% Medicare) = 0.012;
    // effective 0.038; monthly factor 1.038^(1/12). One month, 200 expense.
    const oneMonth = { ...base, projectionEndMonth: '2030-01-01', openingNonSuper: 1000, inflation: 0.01 }
    const [jan] = retirementCashFlowReference({ ...oneMonth, nonSuperNominalReturn: 0.05 }).months
    expect(jan.nonSuper.return).toBeCloseTo(1000 * (1.038 ** (1 / 12) - 1), 9)
    expect(jan.nonSuper.closing).toBeCloseTo(1000 * 1.038 ** (1 / 12) - 200, 9)

    // R = i = 1%: zero drag, so the factor is 1.01^(1/12).
    const [same] = retirementCashFlowReference({ ...oneMonth, nonSuperNominalReturn: 0.01 }).months
    expect(same.nonSuper.return).toBeCloseTo(1000 * (1.01 ** (1 / 12) - 1), 9)
  })

  it('negative returns create no drag credit (§7.9.4, §7.9.8)', () => {
    // R −12% for both: accumulation annual −12% (drag 10% × max(0, R) = 0);
    // non-super drag max(0, −0.12 − 0) = 0. Factor 0.88^(1/12) for both.
    const [jan] = retirementCashFlowReference({
      ...base,
      projectionEndMonth: '2030-01-01',
      openingSuper: 1000,
      superNominalReturn: -0.12,
      nonSuperNominalReturn: -0.12,
    }).months
    expect(jan.accumulationSuper.return).toBeCloseTo(1000 * (0.88 ** (1 / 12) - 1), 9)
    expect(jan.nonSuper.return).toBeCloseTo(1200 * (0.88 ** (1 / 12) - 1), 9)
  })

  it('access before fireMonth: start_of_month commencement in the fire month, cap split', () => {
    // DOB 1968-06-10 → access 2028-06-10, before fire 2030-01. Commencement is
    // the fire date. Super 1000, cap 600: rp 600, acc 400. Zero returns, no
    // non-super: Jan rp pays 200 → 400; acc stays 400.
    const [jan] = retirementCashFlowReference({
      ...base,
      projectionEndMonth: '2030-01-01',
      dateOfBirth: '1968-06-10',
      openingNonSuper: 0,
      openingSuper: 1000,
      transferBalanceCapAtCommencement: 600,
    }).months
    expect(jan.phaseCommencement).toBe('start_of_month')
    expect(jan.retirementPhaseSuper.startTransfer).toBe(600)
    expect(jan.accumulationSuper.startTransfer).toBe(-600)
    expect(jan.retirementPhaseSuper.closing).toBe(400)
    expect(jan.accumulationSuper.closing).toBe(400)
    expect(jan.unfunded).toBe(false)
  })

  it('end_of_month commencement where the cap binds', () => {
    // Access 2030-03-15, super 1000, cap 300, nonSuper 400, zero returns.
    // Jan, Feb drain non-super. Mar: move 300 at month end; rp pays 200 → 100;
    // acc 700. Apr: rp 100 → 0, acc pays 100 → 600.
    const r = retirementCashFlowReference({
      ...base,
      projectionEndMonth: '2030-04-01',
      dateOfBirth: '1970-03-15',
      openingNonSuper: 400,
      openingSuper: 1000,
      transferBalanceCapAtCommencement: 300,
    })
    const [, , mar, apr] = r.months
    expect(mar.phaseCommencement).toBe('end_of_month')
    expect(mar.retirementPhaseSuper.endTransfer).toBe(300)
    expect(mar.accumulationSuper.endTransfer).toBe(-300)
    expect(mar.retirementPhaseSuper.closing).toBe(100)
    expect(mar.accumulationSuper.closing).toBe(700)
    expect(apr.retirementPhaseSuper.withdrawal).toBe(100)
    expect(apr.accumulationSuper.withdrawal).toBe(100)
    expect(apr.accumulationSuper.closing).toBe(600)
  })

  it('fractional escalation exponent over several months', () => {
    // asOf 2030-01, fire 2030-04, end 2030-06, i 10%: expenses are
    // 200 × 1.1^(3/12), 200 × 1.1^(4/12), 200 × 1.1^(5/12).
    const r = retirementCashFlowReference({
      ...base,
      fireMonth: '2030-04-01',
      openingNonSuper: 10_000,
      inflation: 0.1,
    })
    const expected = [3, 4, 5].map((k) => 200 * 1.1 ** (k / 12))
    r.months.forEach((m, i) => {
      expect(m.monthsFromAsOf).toBe(i + 3)
      expect(m.livingExpense).toBeCloseTo(expected[i], 10)
    })
    expect(r.endingInvestableAssets).toBeCloseTo(10_000 - expected.reduce((a, b) => a + b, 0), 9)
  })

  it('rejects negative reserve months, multiplier and cap (§6)', () => {
    expect(() => retirementCashFlowReference({ ...base, retirementCashReserveMonths: -1 })).toThrow()
    expect(() => retirementCashFlowReference({ ...base, retirementMultiplier: -0.1 })).toThrow()
    expect(() => retirementCashFlowReference({ ...base, transferBalanceCapAtCommencement: -1 })).toThrow()
  })
})
