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
      prioritiseOffsetDuringAccumulation: false,
      mortgageAtRetirement: 'continue_repayments',
    },
    monthlyExcessCash: 1_000,
    people: [{ personId: 'a', taxableNonInvestmentIncome: 180_000 }],
    ownership: { type: 'person', personId: 'a' },
    debtRecyclingOwnership: { type: 'person', personId: 'a' },
    recyclingTrancheStrategy: { type: 'fixed', trancheNominal: 25_000 },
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
  directOwnership: { type: 'person', personId: 'a' },
}

const debtStrategy: BreakevenStrategy = {
  family: 'debt_recycle',
  directOwnership: { type: 'person', personId: 'a' },
  debtRecyclingOwnership: { type: 'person', personId: 'a' },
  trancheStrategy: { type: 'fixed', trancheNominal: 50_000 },
}

describe('generic breakeven solver safeguards', () => {
  it('finds a linear crossing only within one cent of zero', () => {
    const difference = (rate: number) => 1_000 * rate
    const result = solveBreakevenDifference(difference, '2030-01-01')

    expect(result.status).toBe('found')
    if (result.status !== 'found') return
    expect(result.breakevenAnnualNominalReturn).toBeCloseTo(0, 5)
    expect(Math.abs(result.wealthDifferenceAtSolutionReal)).toBeLessThanOrEqual(0.01)
    expect(result.wealthDifferenceAtSolutionReal).toBe(
      difference(result.breakevenAnnualNominalReturn),
    )
  })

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

  it('continues bisecting a smooth steep crossing until its residual is within one cent', () => {
    const difference = (rate: number) => 1e7 * (rate - 0.0312345)
    const result = solveBreakevenDifference(difference, '2030-01-01')

    expect(result.status).toBe('found')
    if (result.status !== 'found') return
    expect(Math.abs(result.wealthDifferenceAtSolutionReal)).toBeLessThanOrEqual(0.01)
    expect(result.wealthDifferenceAtSolutionReal).toBe(
      difference(result.breakevenAnnualNominalReturn),
    )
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
      (rate) => rate + 1,
      '2030-01-01',
    )

    expect(result.status).toBe('no_crossing')
  })

  it('finds a near-zero endpoint without a sign change', () => {
    const result = solveBreakevenDifference(
      (rate) => (rate + 0.2) * 1_000 + 0.005,
      '2030-01-01',
    )

    expect(result).toMatchObject({
      status: 'found',
      breakevenAnnualNominalReturn: -0.2,
      iterations: 0,
      wealthDifferenceAtSolutionReal: 0.005,
    })
  })

  it('checks monotonicity before returning a near-zero endpoint', () => {
    const result = solveBreakevenDifference(
      (rate) => rate ** 2 * 1_000 + 0.005 - 40 + 100 * (rate + 0.2),
      '2030-01-01',
    )

    expect(result.status).toBe('non_monotonic')
  })

  it('checks monotonicity before reporting no sign change', () => {
    const result = solveBreakevenDifference((rate) => rate ** 2 + 1, '2030-01-01')

    expect(result.status).toBe('non_monotonic')
  })

  it('rejects a dip that reverses the direction between adjacent samples', () => {
    const difference = (rate: number) =>
      1_000 * rate - 5_000 * Math.max(0, 0.1 - Math.abs(rate - 0.05))

    expect(difference(0.2)).toBeGreaterThan(difference(-0.2))
    expect(difference(-0.1) - difference(0)).toBeGreaterThan(0.01)
    expect(solveBreakevenDifference(difference, '2030-01-01').status).toBe('non_monotonic')
  })

  it('rejects a step change whose residual stays outside the wealth tolerance', () => {
    const result = solveBreakevenDifference(
      (rate) => (rate < 0.03 ? -10 : 10),
      '2030-01-01',
    )

    expect(result.status).toBe('non_monotonic')
  })

  it('throws for a non-finite interior sample', () => {
    expect(() => solveBreakevenDifference(
      (rate) => (rate === 0 ? NaN : rate + 1),
      '2030-01-01',
    )).toThrow('breakeven difference must be finite')
  })

  it('throws for a non-finite midpoint after sampling', () => {
    expect(() => solveBreakevenDifference(
      (rate) => (rate === 0.05 ? Infinity : 1_000 * (rate - 0.04)),
      '2030-01-01',
    )).toThrow('breakeven difference must be finite')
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

  it('preserves income share, both owners and tranche through trial runs', () => {
    const scenarioInput = input()
    const selected = calculateDebtRecyclingBaselineComparison(scenarioInput)
    const evaluation = evaluateBreakevenDifference(
      scenarioInput,
      debtStrategy,
      0.1,
      selected.comparisonDate,
      selected.offset.monthsSimulated,
    )
    expect(evaluation.annualNominalReturn).toBe(0.1)
    expect(scenarioInput.assumptions.incomeReturnShare).toBe(0.4)
    expect(debtStrategy).toEqual({
      family: 'debt_recycle',
      directOwnership: { type: 'person', personId: 'a' },
      debtRecyclingOwnership: { type: 'person', personId: 'a' },
      trancheStrategy: { type: 'fixed', trancheNominal: 50_000 },
    })
    expect(Number.isFinite(evaluation.wealthDifferenceReal)).toBe(true)
  })
})
