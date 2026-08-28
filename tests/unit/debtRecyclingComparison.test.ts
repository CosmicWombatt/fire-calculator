import { describe, expect, it } from 'vitest'

import {
  calculateBaselineMortgagePayoff,
  calculateDebtRecyclingBaselineComparison,
} from '../../src/model/debtRecyclingComparison'
import type { DebtRecyclingComparisonInput } from '../../src/types/debtRecycling'
import type { MortgageInput } from '../../src/types/inputs'

function mortgage(overrides: Partial<MortgageInput> = {}): MortgageInput {
  return {
    id: 'mortgage-1',
    name: 'Home loan',
    type: 'mortgage',
    currentPrincipalBalance: 300,
    scheduledMonthlyRepaymentExcludingFees: 102,
    annualInterestRate: 0.12,
    annualFees: 0,
    repaymentType: 'principalAndInterest',
    currentOffsetBalance: 0,
    minimumRingfencedOffsetBalance: 0,
    mortgageAtRetirement: 'continue_repayments',
    ...overrides,
  }
}

function input(
  overrides: Partial<DebtRecyclingComparisonInput> = {},
): DebtRecyclingComparisonInput {
  return {
    asOfDate: '2026-07-01',
    relationshipStatus: 'single',
    mortgage: mortgage(),
    monthlyExcessCash: 100,
    people: [{ personId: 'a', taxableNonInvestmentIncome: 200_000 }],
    ownership: { type: 'person', personId: 'a' },
    debtRecyclingOwnership: { type: 'person', personId: 'a' },
    recyclingTrancheStrategy: { type: 'fixed', trancheNominal: 25_000 },
    realisationStrategy: 'buy_and_hold',
    assumptions: {
      nonSuperNominalReturnAfterFeesBeforeTax: 0,
      incomeReturnShare: 0,
      frankingCreditRate: 0,
      inflation: 0,
    },
    ...overrides,
  }
}

describe('baseline comparison horizon', () => {
  it('derives payoff using no offset benefit', () => {
    // With no offset the worked closing balances are 201, 101.01, 0.0201, 0.
    // The entered $10,000 offset is deliberately ignored for this horizon.
    const result = calculateBaselineMortgagePayoff(
      mortgage({ currentOffsetBalance: 10_000 }),
      '2026-07-01',
    )

    expect(result.monthsUntilPayoff).toBe(4)
    expect(result.comparisonDate).toBe('2026-10-01')
  })

  it('rejects a repayment that cannot amortise the baseline mortgage', () => {
    expect(() =>
      calculateBaselineMortgagePayoff(
        mortgage({ scheduledMonthlyRepaymentExcludingFees: 3 }),
        '2026-07-01',
      ),
    ).toThrow('scheduled monthly repayment does not amortise the mortgage')
  })
})

describe('offset and direct-invest baseline comparison', () => {
  it('uses one fixed horizon and continues after an early offset payoff', () => {
    const result = calculateDebtRecyclingBaselineComparison(input())

    expect(result.comparisonDate).toBe('2026-10-01')
    expect(result.offset.comparisonDate).toBe(result.comparisonDate)
    expect(result.directInvest.comparisonDate).toBe(result.comparisonDate)
    expect(result.offset.monthsSimulated).toBe(4)
    expect(result.directInvest.monthsSimulated).toBe(4)
    expect(result.offset.mortgagePayoffDate).toBe('2026-09-01')
    expect(result.directInvest.mortgagePayoffDate).toBe('2026-10-01')
  })

  it('routes offset cash and post-payoff repayment cash exactly', () => {
    const result = calculateDebtRecyclingBaselineComparison(input()).offset

    // Three pre-payoff excess-cash deposits create $300 offset cash. In month
    // four, the former $102 repayment plus $100 excess cash is invested.
    expect(result.cashOffsetNominal).toBe(300)
    expect(result.investmentMarketValueNominal).toBe(202)
    expect(result.aggregateInvestmentCostBaseNominal).toBe(202)
    expect(result.totalInvestmentContributionsNominal).toBe(202)
    expect(result.mortgageDebtNominal).toBe(0)
    expect(result.afterTaxStrategyWealthNominal).toBe(502)
  })

  it('invests monthly excess cash directly while the mortgage remains', () => {
    const result =
      calculateDebtRecyclingBaselineComparison(input()).directInvest

    expect(result.cashOffsetNominal).toBe(0)
    expect(result.investmentMarketValueNominal).toBe(400)
    expect(result.aggregateInvestmentCostBaseNominal).toBe(400)
    expect(result.totalInvestmentContributionsNominal).toBe(400)
    expect(result.afterTaxStrategyWealthNominal).toBe(400)
  })

  it('keeps the common starting offset as cash without double counting it', () => {
    const result = calculateDebtRecyclingBaselineComparison(
      input({ mortgage: mortgage({ currentOffsetBalance: 50 }) }),
    )

    expect(result.directInvest.cashOffsetNominal).toBe(50)
    // The common offset repays the direct mortgage in May. June receives the
    // $102 released repayment plus the usual $100 excess contribution.
    expect(result.directInvest.investmentMarketValueNominal).toBe(502)
    expect(result.directInvest.afterTaxStrategyWealthNominal).toBe(552)
  })

  it('gives both strategies the same external monthly excess cash', () => {
    const result = calculateDebtRecyclingBaselineComparison(input())

    expect(result.offset.totalExternalExcessCashNominal).toBe(400)
    expect(result.directInvest.totalExternalExcessCashNominal).toBe(400)
  })

  it('reconciles after-tax wealth exactly to returned components', () => {
    const result = calculateDebtRecyclingBaselineComparison(input())

    for (const scenario of [result.offset, result.directInvest]) {
      expect(scenario.afterTaxStrategyWealthNominal).toBe(
        scenario.cashOffsetNominal +
          scenario.investmentMarketValueNominal -
          scenario.mortgageDebtNominal -
          scenario.terminalEmbeddedCgtTaxNominal,
      )
    }
  })

  it("converts nominal wealth to today's dollars with the shared convention", () => {
    const result = calculateDebtRecyclingBaselineComparison(
      input({ assumptions: { ...input().assumptions, inflation: 0.12 } }),
    ).offset

    // July to the October comparison month is 3/12 of a year.
    expect(result.afterTaxStrategyWealthReal).toBeCloseTo(
      result.afterTaxStrategyWealthNominal / 1.12 ** (3 / 12),
      12,
    )
    expect(result.afterTaxStrategyWealthReal).not.toBe(
      result.afterTaxStrategyWealthNominal,
    )
  })
})

describe('investment realisation strategies', () => {
  const positiveGrowthInput = input({
    asOfDate: '2026-07-01',
    mortgage: mortgage({
      currentPrincipalBalance: 2_000,
      scheduledMonthlyRepaymentExcludingFees: 100,
    }),
    assumptions: {
      nonSuperNominalReturnAfterFeesBeforeTax: 0.12,
      incomeReturnShare: 0,
      frankingCreditRate: 0,
      inflation: 0,
    },
  })

  it('buy and hold defers voluntary CGT but includes terminal embedded tax', () => {
    const result = calculateDebtRecyclingBaselineComparison(
      positiveGrowthInput,
    ).directInvest

    expect(result.cumulativeRealisedGainNominal).toBe(0)
    expect(result.cumulativeRealisedCgtTaxNominal).toBe(0)
    expect(result.terminalEmbeddedCgtTaxNominal).toBeGreaterThan(0)
  })

  it('annual sell/rebuy realises gains, funds tax internally, and resets cost base', () => {
    const result = calculateDebtRecyclingBaselineComparison({
      ...positiveGrowthInput,
      realisationStrategy: 'annual_sell_rebuy',
    }).directInvest

    expect(result.cumulativeRealisedGainNominal).toBeGreaterThan(0)
    expect(result.cumulativeRealisedCgtTaxNominal).toBeGreaterThan(0)
    expect(result.investmentMarketValueNominal).toBeLessThan(
      calculateDebtRecyclingBaselineComparison(positiveGrowthInput)
        .directInvest.investmentMarketValueNominal,
    )
  })

  it('retains terminal CGT on growth after the final annual rebuy', () => {
    const result = calculateDebtRecyclingBaselineComparison({
      ...positiveGrowthInput,
      realisationStrategy: 'annual_sell_rebuy',
    }).directInvest

    expect(result.terminalEmbeddedCgtTaxNominal).toBeGreaterThan(0)
  })

  it('shows the value of CGT deferral in a positive-growth scenario', () => {
    const buyAndHold = calculateDebtRecyclingBaselineComparison(
      positiveGrowthInput,
    ).directInvest
    const annual = calculateDebtRecyclingBaselineComparison({
      ...positiveGrowthInput,
      realisationStrategy: 'annual_sell_rebuy',
    }).directInvest

    expect(buyAndHold.afterTaxStrategyWealthNominal).toBeGreaterThan(
      annual.afterTaxStrategyWealthNominal,
    )
  })

  it('converges when there is no capital gain', () => {
    const buyAndHold = calculateDebtRecyclingBaselineComparison(input())
    const annual = calculateDebtRecyclingBaselineComparison({
      ...input(),
      realisationStrategy: 'annual_sell_rebuy',
    })

    expect(annual.offset.afterTaxStrategyWealthNominal).toBe(
      buyAndHold.offset.afterTaxStrategyWealthNominal,
    )
    expect(annual.directInvest.afterTaxStrategyWealthNominal).toBe(
      buyAndHold.directInvest.afterTaxStrategyWealthNominal,
    )
  })
})
