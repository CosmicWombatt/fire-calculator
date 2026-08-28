import { describe, expect, it } from 'vitest'

import {
  BREAKEVEN_LOWER_ANNUAL_RETURN,
  BREAKEVEN_UPPER_ANNUAL_RETURN,
  calculateBreakevenReturn,
  evaluateBreakevenDifference,
  solveBreakevenDifference,
} from '../../src/model/debtRecyclingBreakeven'
import { calculateDebtRecyclingBaselineComparison } from '../../src/model/debtRecyclingComparison'
import type {
  BreakevenStrategy,
  DebtRecyclingComparisonInput,
} from '../../src/types/debtRecycling'

function input(overrides: Partial<DebtRecyclingComparisonInput> = {}): DebtRecyclingComparisonInput {
  return {
    asOfDate: '2026-07-01',
    relationshipStatus: 'single',
    mortgage: {
      id: 'mortgage-1',
      name: 'Home loan',
      type: 'mortgage',
      currentPrincipalBalance: 100_000,
      scheduledMonthlyRepaymentExcludingFees: 2_000,
      annualInterestRate: 0.06,
      annualFees: 0,
      repaymentType: 'principalAndInterest',
      currentOffsetBalance: 0,
      minimumRingfencedOffsetBalance: 0,
      mortgageAtRetirement: 'continue_repayments',
    },
    monthlyExcessCash: 1_000,
    people: [{ personId: 'a', taxableNonInvestmentIncome: 180_000 }],
    ownership: { type: 'person', personId: 'a' },
    debtRecyclingOwnership: { type: 'person', personId: 'a' },
    recyclingTrancheStrategy: { type: 'fixed', trancheNominal: 25_000 },
    realisationStrategy: 'buy_and_hold',
    assumptions: {
      nonSuperNominalReturnAfterFeesBeforeTax: 0.08,
      incomeReturnShare: 0.4,
      frankingCreditRate: 0.3,
      inflation: 0.025,
    },
    ...overrides,
  }
}

const directStrategy: BreakevenStrategy = {
  family: 'direct_invest',
  ownership: { type: 'person', personId: 'a' },
  realisationStrategy: 'buy_and_hold',
}

const debtStrategy: BreakevenStrategy = {
  family: 'debt_recycle',
  ownership: { type: 'person', personId: 'a' },
  realisationStrategy: 'buy_and_hold',
  trancheStrategy: { type: 'fixed', trancheNominal: 50_000 },
}

describe('generic breakeven solver safeguards', () => {
  it('finds a deterministic bisection root', () => {
    const result = solveBreakevenDifference(
      (rate) => rate - 0.0375,
      '2030-01-01',
    )

    expect(result.status).toBe('found')
    if (result.status !== 'found') return
    expect(result.breakevenAnnualNominalReturn).toBeCloseTo(0.0375, 6)
    expect(result.iterations).toBeLessThanOrEqual(100)
  })

  it('returns an exact supported-bound endpoint', () => {
    const result = solveBreakevenDifference(
      (rate) => rate - BREAKEVEN_LOWER_ANNUAL_RETURN,
      '2030-01-01',
    )

    expect(result.status).toBe('found')
    if (result.status !== 'found') return
    expect(result.breakevenAnnualNominalReturn).toBe(
      BREAKEVEN_LOWER_ANNUAL_RETURN,
    )
    expect(result.iterations).toBe(0)
  })

  it('does not return a root without a valid bracket', () => {
    const result = solveBreakevenDifference(
      (rate) => rate ** 2 + 1,
      '2030-01-01',
    )

    expect(result.status).toBe('no_crossing')
  })

  it('fails safely for a materially non-monotonic bracket', () => {
    const result = solveBreakevenDifference(
      (rate) => {
        if (rate < -0.15) return -1
        if (rate < -0.05) return 1
        if (rate < 0.05) return -1
        return 1
      },
      '2030-01-01',
    )

    expect(result.status).toBe('non_monotonic')
  })
})

describe('standalone strategy breakeven', () => {
  it('finds a Direct Invest crossing and reproduces approximately equal wealth', () => {
    const scenarioInput = input()
    const result = calculateBreakevenReturn(scenarioInput, directStrategy)

    expect(result.status).toBe('found')
    if (result.status !== 'found') return
    const selected = calculateDebtRecyclingBaselineComparison(scenarioInput)
    const evaluation = evaluateBreakevenDifference(
      scenarioInput,
      directStrategy,
      result.breakevenAnnualNominalReturn,
      selected.comparisonDate,
      selected.offset.monthsSimulated,
    )
    expect(Math.abs(evaluation.wealthDifferenceReal)).toBeLessThanOrEqual(0.02)
    expect(evaluation.comparisonDate).toBe(selected.comparisonDate)
  })

  it('finds a fixed-configuration Debt Recycle crossing', () => {
    const result = calculateBreakevenReturn(input(), debtStrategy)

    expect(result.status).toBe('found')
    if (result.status !== 'found') return
    expect(result.breakevenAnnualNominalReturn).toBeGreaterThanOrEqual(
      BREAKEVEN_LOWER_ANNUAL_RETURN,
    )
    expect(result.breakevenAnnualNominalReturn).toBeLessThanOrEqual(
      BREAKEVEN_UPPER_ANNUAL_RETURN,
    )
  })

  it('reports no crossing when the required return exceeds the supported range', () => {
    const highRateInput = input()
    highRateInput.mortgage.annualInterestRate = 0.3
    highRateInput.mortgage.scheduledMonthlyRepaymentExcludingFees = 4_000
    const result = calculateBreakevenReturn(highRateInput, directStrategy)

    expect(result.status).toBe('no_crossing')
  })

  it('re-runs matched Offset because its post-payoff investment changes with return', () => {
    const earlyPayoffInput = input()
    earlyPayoffInput.mortgage.currentPrincipalBalance = 300
    earlyPayoffInput.mortgage.scheduledMonthlyRepaymentExcludingFees = 102
    earlyPayoffInput.mortgage.annualInterestRate = 0.12
    earlyPayoffInput.monthlyExcessCash = 100
    const selected = calculateDebtRecyclingBaselineComparison(earlyPayoffInput)
    const low = evaluateBreakevenDifference(
      earlyPayoffInput,
      directStrategy,
      -0.1,
      selected.comparisonDate,
      selected.offset.monthsSimulated,
    )
    const high = evaluateBreakevenDifference(
      earlyPayoffInput,
      directStrategy,
      0.1,
      selected.comparisonDate,
      selected.offset.monthsSimulated,
    )

    expect(low.matchedOffsetAfterTaxWealthReal).not.toBe(
      high.matchedOffsetAfterTaxWealthReal,
    )
  })

  it('preserves income share, owner, realisation and tranche through trial runs', () => {
    const scenarioInput = input()
    const selected = calculateDebtRecyclingBaselineComparison(scenarioInput)
    const buyAndHold = evaluateBreakevenDifference(
      scenarioInput,
      debtStrategy,
      0.1,
      selected.comparisonDate,
      selected.offset.monthsSimulated,
    )
    const annual = evaluateBreakevenDifference(
      scenarioInput,
      { ...debtStrategy, realisationStrategy: 'annual_sell_rebuy' },
      0.1,
      selected.comparisonDate,
      selected.offset.monthsSimulated,
    )

    expect(buyAndHold.annualNominalReturn).toBe(0.1)
    expect(scenarioInput.assumptions.incomeReturnShare).toBe(0.4)
    expect(debtStrategy).toEqual({
      family: 'debt_recycle',
      ownership: { type: 'person', personId: 'a' },
      realisationStrategy: 'buy_and_hold',
      trancheStrategy: { type: 'fixed', trancheNominal: 50_000 },
    })
    expect(annual.wealthDifferenceReal).not.toBe(
      buyAndHold.wealthDifferenceReal,
    )
  })
})
