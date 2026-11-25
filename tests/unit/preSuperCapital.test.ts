import { describe, expect, it } from 'vitest'

import {
  calculatePreSuperCapital,
  type PreSuperCapitalInput,
} from '../../src/model/preSuperCapital'
import type { MortgageInput } from '../../src/types/inputs'

function mortgage(overrides: Partial<MortgageInput> = {}): MortgageInput {
  return {
    id: 'mortgage',
    name: 'Mortgage',
    type: 'mortgage',
    currentPrincipalBalance: 1_000,
    scheduledMonthlyRepaymentExcludingFees: 110,
    annualInterestRate: 0.12,
    annualFees: 120,
    repaymentType: 'principalAndInterest',
    currentOffsetBalance: 0,
    minimumRingfencedOffsetBalance: 0,
    prioritiseOffsetDuringAccumulation: overrides.mortgageAtRetirement === 'pay_off',
    mortgageAtRetirement: 'continue_repayments',
    ...overrides,
  }
}

function input(overrides: Partial<PreSuperCapitalInput> = {}): PreSuperCapitalInput {
  return {
    candidateRetirementMonth: '2050-09-01',
    projectionEndDate: '2051-09-01',
    asOfDate: '2050-09-01',
    personSuperAccessDates: [
      { personId: 'person-a', exactAccessDate: '2050-11-17' },
    ],
    expenses: [{ id: 'living', name: 'Living', annualAmount: 1_200 }],
    debts: [],
    debtStates: [],
    annualInflationRate: 0,
    nominalMonthlyNonSuperReturns: [0, 0, 0, 0],
    ...overrides,
  }
}

describe('calculatePreSuperCapital living bridge', () => {
  it('returns no living bridge when super is accessible at retirement opening', () => {
    const result = calculatePreSuperCapital(
      input({
        personSuperAccessDates: [
          { personId: 'person-a', exactAccessDate: '2050-08-17' },
        ],
      }),
    )

    expect(result.firstAccessibleSuperPointAtCandidate).toEqual({
      month: '2050-09-01',
      instant: 'start_of_month',
      returnPeriodsFromCandidateStart: 0,
    })
    expect(result.preSuperLivingCashFlowsNominal).toEqual([])
    expect(result.preSuperLivingCapitalAtFire).toBe(0)
  })

  it('excludes the retirement-month expense when access occurs later that month', () => {
    const result = calculatePreSuperCapital(
      input({
        personSuperAccessDates: [
          { personId: 'person-a', exactAccessDate: '2050-09-17' },
        ],
      }),
    )

    expect(result.firstAccessibleSuperPointAtCandidate).toMatchObject({
      month: '2050-09-01',
      instant: 'end_of_month',
      returnPeriodsFromCandidateStart: 1,
    })
    expect(result.preSuperLivingCashFlowsNominal).toEqual([])
    expect(result.preSuperLivingCapitalAtFire).toBe(0)
  })

  it('includes only months before a later end-of-month access point', () => {
    const result = calculatePreSuperCapital(input())

    // September and October expenses precede November end-of-month access.
    expect(result.preSuperLivingCashFlowsNominal).toEqual([100, 100])
    expect(result.preSuperLivingCapitalAtFire).toBe(200)
  })

  it('uses end-of-month PV timing over multiple months', () => {
    const result = calculatePreSuperCapital(
      input({ nominalMonthlyNonSuperReturns: [0.1, 0.1, 0.1, 0.1] }),
    )

    // $110 at month 1 and $121 at month 2 would each have PV $100. Here the
    // level $100 flows have independently calculated PV $173.55371900826447.
    expect(result.preSuperLivingCapitalAtFire).toBeCloseTo(
      173.55371900826447,
      12,
    )
  })

  it('sums nominal cash flows without discounting at zero return', () => {
    const result = calculatePreSuperCapital(input())

    expect(result.preSuperLivingCapitalAtFire).toBe(200)
    expect(result.totalPreSuperCapitalAtFire).toBe(200)
  })

  it('uses the dated monthly return schedule in the production PV path', () => {
    const result = calculatePreSuperCapital(input({
      personSuperAccessDates: [{ personId: 'person-a', exactAccessDate: '2050-12-17' }],
      nominalMonthlyNonSuperReturns: [0.004, 0.005, 0.006],
    }))
    const expected = 100 / 1.004 + 100 / (1.004 * 1.005) + 100 / (1.004 * 1.005 * 1.006)
    expect(result.preSuperLivingCapitalAtFire).toBeCloseTo(expected, 12)
  })
})

describe('calculatePreSuperCapital mortgage requirements', () => {
  it('includes living costs and continued repayments through plan end before access', () => {
    const loan = mortgage()
    const result = calculatePreSuperCapital(input({
      candidateRetirementMonth: '2026-08-01',
      projectionEndDate: '2027-03-01',
      asOfDate: '2026-08-01',
      personSuperAccessDates: [{ personId: 'person-a', exactAccessDate: '2050-03-15' }],
      debts: [loan],
      debtStates: [{ debtId: loan.id, openingPrincipalBalanceNominal: 1_000 }],
      nominalMonthlyNonSuperReturns: Array<number>(8).fill(0),
    }))

    expect(result.preSuperLivingCashFlowsNominal).toEqual(Array<number>(8).fill(100))
    expect(result.preSuperContinuedMortgageCashFlowsNominal).toEqual(Array<number>(8).fill(120))
  })

  it('includes only continued repayments before access', () => {
    const loan = mortgage()
    const result = calculatePreSuperCapital(
      input({
        debts: [loan],
        debtStates: [
          { debtId: 'mortgage', openingPrincipalBalanceNominal: 1_000 },
        ],
      }),
    )

    // September and October each require $110 repayment plus $10 fee. The
    // November payment is post-access and excluded.
    expect(result.preSuperContinuedMortgageCashFlowsNominal).toEqual([120, 120])
    expect(result.preSuperMortgageCapitalAtFire).toBe(240)
  })

  it('nets monthly offset releases against continued mortgage cash flows', () => {
    const loan = mortgage({
      currentPrincipalBalance: 10_000,
      scheduledMonthlyRepaymentExcludingFees: 1_000,
      annualInterestRate: 0.06,
      annualFees: 0,
      currentOffsetBalance: 10_000,
      minimumRingfencedOffsetBalance: 5_000,
      prioritiseOffsetDuringAccumulation: true,
    })
    const result = calculatePreSuperCapital(input({
      personSuperAccessDates: [{ personId: 'person-a', exactAccessDate: '2051-09-01' }],
      debts: [loan],
      debtStates: [{
        debtId: loan.id,
        openingPrincipalBalanceNominal: 10_000,
        mortgageExcessOffsetNominal: 5_000,
      }],
      nominalMonthlyNonSuperReturns: Array<number>(12).fill(0),
    }))

    // The first five $1,000 repayments release $1,000 each. The Emergency
    // fund offsets all interest on the remaining principal.
    expect(result.preSuperContinuedMortgageCashFlowsNominal).toEqual([
      0, 0, 0, 0, 0, 1_000, 1_000, 1_000, 1_000, 1_000, 0, 0,
    ])
    expect(result.preSuperMortgageCapitalAtFire).toBe(5_000)
  })

  it('includes full opening principal for pay_off before super access', () => {
    const loan = mortgage({ mortgageAtRetirement: 'pay_off' })
    const result = calculatePreSuperCapital(
      input({
        debts: [loan],
        debtStates: [
          { debtId: 'mortgage', openingPrincipalBalanceNominal: 1_000 },
        ],
      }),
    )

    expect(result.openingMortgagePayoffNominal).toBe(1_000)
    expect(result.preSuperMortgageCapitalAtFire).toBe(1_000)
  })

  it('excludes opening payoff when super is already accessible', () => {
    const loan = mortgage({ mortgageAtRetirement: 'pay_off' })
    const result = calculatePreSuperCapital(
      input({
        personSuperAccessDates: [
          { personId: 'person-a', exactAccessDate: '2050-09-01' },
        ],
        debts: [loan],
        debtStates: [
          { debtId: 'mortgage', openingPrincipalBalanceNominal: 1_000 },
        ],
      }),
    )

    expect(result.openingMortgagePayoffNominal).toBe(0)
    expect(result.preSuperMortgageCapitalAtFire).toBe(0)
  })

  it('does not subtract ring-fenced offset from opening payoff', () => {
    const loan = mortgage({
      mortgageAtRetirement: 'pay_off',
      minimumRingfencedOffsetBalance: 400,
    })
    const result = calculatePreSuperCapital(
      input({
        debts: [loan],
        debtStates: [
          { debtId: 'mortgage', openingPrincipalBalanceNominal: 1_000 },
        ],
      }),
    )

    expect(result.openingMortgagePayoffNominal).toBe(1_000)
    expect(result.preSuperMortgageCapitalAtFire).toBe(1_000)
  })

  it('subtracts only excess offset from the opening payoff requirement', () => {
    const loan = mortgage({
      mortgageAtRetirement: 'pay_off',
      currentOffsetBalance: 500,
      minimumRingfencedOffsetBalance: 100,
    })
    const result = calculatePreSuperCapital(input({
      debts: [loan],
      debtStates: [{
        debtId: 'mortgage',
        openingPrincipalBalanceNominal: 1_000,
        mortgageExcessOffsetNominal: 400,
      }],
    }))
    expect(result.openingMortgagePayoffNominal).toBe(600)
    expect(result.preSuperMortgageCapitalAtFire).toBe(600)
  })
})
