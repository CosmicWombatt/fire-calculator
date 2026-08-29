import { describe, expect, it } from 'vitest'

import {
  calculateDebtRecyclingBaselineComparison,
  calculateMonthlyDeductibleInterestTaxBenefit,
} from '../../src/model/debtRecyclingComparison'
import { medicareRules2026_27 } from '../../src/rules/medicare/2026-27'
import { residentIncomeTaxRules2026_27 } from '../../src/rules/tax/2026-27'
import type { DebtRecyclingComparisonInput } from '../../src/types/debtRecycling'

function input(
  overrides: Partial<DebtRecyclingComparisonInput> = {},
): DebtRecyclingComparisonInput {
  return {
    asOfDate: '2026-07-01',
    relationshipStatus: 'single',
    mortgage: {
      id: 'mortgage-1',
      name: 'Home loan',
      type: 'mortgage',
      currentPrincipalBalance: 100_000,
      scheduledMonthlyRepaymentExcludingFees: 10_000,
      annualInterestRate: 0,
      annualFees: 0,
      repaymentType: 'principalAndInterest',
      currentOffsetBalance: 0,
      minimumRingfencedOffsetBalance: 0,
      mortgageAtRetirement: 'continue_repayments',
    },
    monthlyExcessCash: 10_000,
    people: [{ personId: 'a', taxableNonInvestmentIncome: 0 }],
    ownership: { type: 'person', personId: 'a' },
    debtRecyclingOwnership: { type: 'person', personId: 'a' },
    recyclingTrancheStrategy: { type: 'fixed', trancheNominal: 25_000 },
    assumptions: {
      nonSuperNominalReturnAfterFeesBeforeTax: 0,
      incomeReturnShare: 0,
      frankingCreditRate: 0,
      inflation: 0,
    },
    ...overrides,
  }
}

describe('standalone debt-recycle scenario', () => {
  it('accumulates pool cash and recycles in the threshold-crossing month', () => {
    const result = calculateDebtRecyclingBaselineComparison(input()).debtRecycle

    // July closes with a $10k pool, August with $20k, and September's $10k
    // deposit triggers a $25k recycle before interest and repayment.
    expect(result.firstRecyclingDate).toBe('2026-09-01')
    expect(result.recyclingEvents[0]).toMatchObject({
      targetTrancheNominal: 25_000,
      recycledAmountNominal: 25_000,
      privateDebtBeforeNominal: 80_000,
      privateDebtAfterNominal: 55_000,
      deductibleDebtBeforeNominal: 0,
      deductibleDebtAfterNominal: 25_000,
      recyclingPoolBeforeNominal: 30_000,
      recyclingPoolAfterNominal: 5_000,
    })
  })

  it('uses opening allocatable offset cash for immediate fixed recycling', () => {
    const result = calculateDebtRecyclingBaselineComparison(
      input({
        mortgage: { ...input().mortgage, currentOffsetBalance: 40_000 },
      }),
    ).debtRecycle

    expect(result.commonStartingOffsetNominal).toBe(40_000)
    expect(result.recyclingEvents[0]?.recyclingPoolBeforeNominal).toBe(40_000)
    expect(result.recyclingEvents[0]?.date).toBe('2026-07-01')
    expect(result.recyclingEvents[0]?.recycledAmountNominal).toBe(25_000)
  })

  it('applies opening fixed recycling before first-month interest and return', () => {
    const result = calculateDebtRecyclingBaselineComparison(input({
      mortgage: {
        ...input().mortgage,
        currentPrincipalBalance: 30_000,
        scheduledMonthlyRepaymentExcludingFees: 30_300,
        annualInterestRate: 0.12,
        currentOffsetBalance: 25_000,
      },
      monthlyExcessCash: 0,
      people: [{ personId: 'a', taxableNonInvestmentIncome: 0 }],
      assumptions: {
        nonSuperNominalReturnAfterFeesBeforeTax: 1.01 ** 12 - 1,
        incomeReturnShare: 0,
        frankingCreditRate: 0,
        inflation: 0,
      },
    })).debtRecycle

    expect(result.firstRecyclingDate).toBe('2026-07-01')
    expect(result.cumulativeDeductibleInterestNominal).toBeCloseTo(250, 10)
    expect(result.investmentMarketValueNominal).toBeCloseTo(25_250, 10)
  })

  it('conserves debt character at every recycle event', () => {
    const result = calculateDebtRecyclingBaselineComparison(input()).debtRecycle

    for (const event of result.recyclingEvents) {
      expect(
        event.privateDebtBeforeNominal - event.privateDebtAfterNominal,
      ).toBeCloseTo(event.recycledAmountNominal, 10)
      expect(
        event.deductibleDebtAfterNominal -
          event.deductibleDebtBeforeNominal,
      ).toBeCloseTo(event.recycledAmountNominal, 10)
      expect(
        event.privateDebtBeforeNominal + event.deductibleDebtBeforeNominal,
      ).toBeCloseTo(
        event.privateDebtAfterNominal + event.deductibleDebtAfterNominal,
        10,
      )
    }
  })

  it('uses a final partial recycle and never recycles after private debt is zero', () => {
    const result = calculateDebtRecyclingBaselineComparison(input()).debtRecycle
    const finalEvent = result.recyclingEvents.at(-1)!

    expect(finalEvent.recycledAmountNominal).toBeLessThan(25_000)
    expect(finalEvent.recycledAmountNominal).toBe(
      finalEvent.privateDebtBeforeNominal,
    )
    expect(finalEvent.privateDebtAfterNominal).toBe(0)
    expect(
      result.recyclingEvents.filter(
        (event) => event.date > finalEvent.date,
      ),
    ).toHaveLength(0)
  })

  it('moves every recycled dollar into investment value and cost base', () => {
    const result = calculateDebtRecyclingBaselineComparison(input()).debtRecycle

    expect(result.totalRecycledNominal).toBeGreaterThan(0)
    expect(result.investmentMarketValueNominal).toBe(100_000)
    expect(result.aggregateInvestmentCostBaseNominal).toBe(100_000)
  })

  it('finishes at the common horizon and invests released repayment cash', () => {
    const result = calculateDebtRecyclingBaselineComparison(input())

    expect(result.debtRecycle.comparisonDate).toBe(result.comparisonDate)
    expect(result.debtRecycle.monthsSimulated).toBe(10)
    expect(result.debtRecycle.mortgagePayoffDate).toBe(result.comparisonDate)
    expect(result.debtRecycle.totalInvestmentContributionsNominal).toBe(100_000)
  })

  it('continues after early payoff without later mortgage interest or repayment', () => {
    const result = calculateDebtRecyclingBaselineComparison(
      input({
        mortgage: {
          ...input().mortgage,
          currentPrincipalBalance: 300,
          scheduledMonthlyRepaymentExcludingFees: 102,
          annualInterestRate: 0.12,
        },
        monthlyExcessCash: 100,
      }),
    )
    const scenario = result.debtRecycle

    expect(result.comparisonDate).toBe('2026-10-01')
    expect(scenario.mortgagePayoffDate).toBe('2026-09-01')
    expect(scenario.monthsSimulated).toBe(4)
    expect(scenario.investmentMarketValueNominal).toBe(503)
    expect(scenario.totalInvestmentContributionsNominal).toBe(503)
    // Interest is $2 private in July, $2 deductible in August and $1
    // deductible in September. October has no mortgage interest.
    expect(scenario.cumulativeGrossMortgageInterestNominal).toBe(5)
  })

  it('gives all three strategies exactly the same external excess cash', () => {
    const result = calculateDebtRecyclingBaselineComparison(input())

    expect(result.offset.totalExternalExcessCashNominal).toBe(100_000)
    expect(result.directInvest.totalExternalExcessCashNominal).toBe(100_000)
    expect(result.debtRecycle.totalExternalExcessCashNominal).toBe(100_000)
  })

  it('reconciles terminal wealth without adding tax benefits twice', () => {
    const result = calculateDebtRecyclingBaselineComparison(input()).debtRecycle

    expect(result.afterTaxStrategyWealthNominal).toBe(
      result.cashOffsetNominal +
        result.investmentMarketValueNominal -
        result.grossMortgageDebtNominal -
        result.terminalEmbeddedCgtTaxNominal,
    )
  })

  it('executes multiple fixed tranches in the same month', () => {
    const result = calculateDebtRecyclingBaselineComparison(
      input({
        mortgage: {
          ...input().mortgage,
          currentPrincipalBalance: 300_000,
          scheduledMonthlyRepaymentExcludingFees: 30_000,
        },
        monthlyExcessCash: 100_000,
      }),
    ).debtRecycle
    const firstMonthEvents = result.recyclingEvents.filter(
      (event) => event.date === '2026-07-01',
    )

    expect(firstMonthEvents).toHaveLength(4)
    expect(firstMonthEvents.map((event) => event.targetTrancheNominal)).toEqual([
      25_000, 25_000, 25_000, 25_000,
    ])
  })

  it('accumulates recycling flows in real dollars using each transaction month', () => {
    const annualInflation = 0.12
    const result = calculateDebtRecyclingBaselineComparison(
      input({
        mortgage: {
          ...input().mortgage,
          currentPrincipalBalance: 100_000,
          scheduledMonthlyRepaymentExcludingFees: 50_000,
        },
        monthlyExcessCash: 25_000,
        assumptions: {
          ...input().assumptions,
          inflation: annualInflation,
        },
      }),
    ).debtRecycle

    expect(result.recyclingEvents.map((event) => ({
      date: event.date,
      amount: event.recycledAmountNominal,
    }))).toEqual([
      { date: '2026-07-01', amount: 25_000 },
      { date: '2026-08-01', amount: 25_000 },
    ])
    expect(result.totalRecycledNominal).toBe(50_000)

    // July is the as-of month (0/12 years); August is one month later.
    // These expectations deliberately reproduce the documented formula,
    // independently of the production conversion helper.
    const julyReal = 25_000
    const augustReal = 25_000 / (1 + annualInflation) ** (1 / 12)
    const expectedRealTotal = julyReal + augustReal
    const incorrectlyTerminalDeflated =
      50_000 / (1 + annualInflation) ** (2 / 12)

    expect(julyReal).toBeGreaterThan(augustReal)
    expect(result.totalRecycledReal).toBeCloseTo(expectedRealTotal, 10)
    expect(result.totalRecycledReal).not.toBeCloseTo(
      incorrectlyTerminalDeflated,
      10,
    )
  })

  it('cascades opening Ladder cash across consecutive targets immediately', () => {
    const result = calculateDebtRecyclingBaselineComparison(
      input({
        mortgage: {
          ...input().mortgage,
          currentPrincipalBalance: 500_000,
          scheduledMonthlyRepaymentExcludingFees: 5_000,
          currentOffsetBalance: 75_000,
        },
        monthlyExcessCash: 0,
        recyclingTrancheStrategy: { type: 'ladder' },
      }),
    ).debtRecycle

    expect(result.recyclingEvents.slice(0, 2).map((event) => ({
      eventType: event.eventType,
      target: event.targetTrancheNominal,
      date: event.date,
    }))).toEqual([
      { eventType: 'recycle', target: 25_000, date: '2026-07-01' },
      { eventType: 'recycle', target: 50_000, date: '2026-07-01' },
    ])
    expect(result.wealthSnapshots[0]).toMatchObject({
      privateDebtNominal: 425_000,
      deductibleDebtNominal: 75_000,
      recyclingPoolNominal: 0,
      activeLadderHoldingCount: 2,
      nextLadderTargetNominal: 100_000,
    })
  })

  it('cascades a later monthly $75k inflow through $25k and $50k in that month', () => {
    const result = calculateDebtRecyclingBaselineComparison(input({
      mortgage: {
        ...input().mortgage,
        currentPrincipalBalance: 500_000,
        scheduledMonthlyRepaymentExcludingFees: 5_000,
      },
      monthlyExcessCash: 75_000,
      recyclingTrancheStrategy: { type: 'ladder' },
    })).debtRecycle

    expect(result.recyclingEvents.slice(0, 2).map((event) => ({
      date: event.date,
      type: event.eventType,
      target: event.targetTrancheNominal,
    }))).toEqual([
      { date: '2026-07-01', type: 'recycle', target: 25_000 },
      { date: '2026-07-01', type: 'recycle', target: 50_000 },
    ])
  })

  it('uses cash for the next target without selling a young Ladder holding', () => {
    const result = calculateDebtRecyclingBaselineComparison(input({
      mortgage: {
        ...input().mortgage,
        currentPrincipalBalance: 500_000,
        scheduledMonthlyRepaymentExcludingFees: 5_000,
        currentOffsetBalance: 25_000,
      },
      monthlyExcessCash: 50_000,
      recyclingTrancheStrategy: { type: 'ladder' },
    })).debtRecycle

    expect(result.recyclingEvents.slice(0, 2).map((event) => ({
      date: event.date,
      type: event.eventType,
      target: event.targetTrancheNominal,
    }))).toEqual([
      { date: '2026-07-01', type: 'recycle', target: 25_000 },
      { date: '2026-07-01', type: 'recycle', target: 50_000 },
    ])
    expect(result.recyclingEvents[1]?.holdingMonths).toBeUndefined()
    expect(result.ladderRolloverCount).toBeGreaterThanOrEqual(0)
  })

  it('completes a full Ladder cycle and continues $25k then $50k in the same boundary', () => {
    const result = calculateDebtRecyclingBaselineComparison(input({
      mortgage: {
        ...input().mortgage,
        currentPrincipalBalance: 500_000,
        scheduledMonthlyRepaymentExcludingFees: 5_000,
        currentOffsetBalance: 450_000,
      },
      monthlyExcessCash: 0,
      recyclingTrancheStrategy: { type: 'ladder' },
    })).debtRecycle

    expect(result.recyclingEvents.slice(0, 6).map((event) => ({
      date: event.date,
      target: event.targetTrancheNominal,
      cycle: event.ladderCycleNumber,
    }))).toEqual([
      { date: '2026-07-01', target: 25_000, cycle: 1 },
      { date: '2026-07-01', target: 50_000, cycle: 1 },
      { date: '2026-07-01', target: 100_000, cycle: 1 },
      { date: '2026-07-01', target: 200_000, cycle: 1 },
      { date: '2026-07-01', target: 25_000, cycle: 2 },
      { date: '2026-07-01', target: 50_000, cycle: 2 },
    ])
    expect(result.recyclingEvents[3]).toMatchObject({
      completedLadderCycle: true,
      nextLadderTargetNominal: 25_000,
    })
    expect(result.recyclingEvents.slice(0, 6).every((event) => event.eventType === 'recycle')).toBe(true)
    expect(result.wealthSnapshots[0]).toMatchObject({
      privateDebtNominal: 50_000,
      deductibleDebtNominal: 450_000,
      recyclingPoolNominal: 0,
      activeLadderHoldingCount: 2,
      nextLadderTargetNominal: 100_000,
    })
  })

  it('does not sell an eligible Ladder cohort when after-tax funding is insufficient', () => {
    const result = calculateDebtRecyclingBaselineComparison(input({
      mortgage: {
        ...input().mortgage,
        currentPrincipalBalance: 100_000,
        scheduledMonthlyRepaymentExcludingFees: 5_000,
        currentOffsetBalance: 25_000,
      },
      monthlyExcessCash: 0,
      recyclingTrancheStrategy: { type: 'ladder' },
      assumptions: {
        ...input().assumptions,
        nonSuperNominalReturnAfterFeesBeforeTax: -0.9,
      },
    })).debtRecycle

    // At month 13 the cohort is old enough, but its loss-depleted proceeds and
    // the empty pool cannot establish either the $50k rung or a later partial.
    expect(result.recyclingEvents).toHaveLength(1)
    expect(result.ladderRolloverCount).toBe(0)
    expect(result.cumulativeRealisedGainNominal).toBe(0)
    expect(result.cumulativeRealisedCgtTaxNominal).toBe(0)
    expect(result.totalRecycledNominal).toBe(25_000)
    expect(result.investmentMarketValueNominal).toBeCloseTo(
      25_000 * 0.1 ** (20 / 12),
      8,
    )
    expect(result.aggregateInvestmentCostBaseNominal).toBe(25_000)
  })

  it('preserves the month-12 Ladder state and rolls only in month 13', () => {
    const annualInflation = 0.12
    const result = calculateDebtRecyclingBaselineComparison(input({
      mortgage: {
        ...input().mortgage,
        currentPrincipalBalance: 500_000,
        scheduledMonthlyRepaymentExcludingFees: 25_000,
        currentOffsetBalance: 50_000,
      },
      monthlyExcessCash: 0,
      recyclingTrancheStrategy: { type: 'ladder' },
      assumptions: { ...input().assumptions, inflation: annualInflation },
    })).debtRecycle
    const rollover = result.recyclingEvents[1]!

    // The sale is evaluated before month 13's investment update. These are
    // therefore the unsold cohort's state after exactly 12 elapsed months.
    expect(rollover).toMatchObject({
      eventType: 'ladder_rollover',
      date: '2027-08-01',
      holdingMonths: 13,
      marketValueBeforeSaleNominal: 25_000,
      linkedDeductiblePrincipalBeforeNominal: 8_750,
      targetTrancheNominal: 50_000,
      recycledAmountNominal: 41_250,
    })
    expect(rollover.costBaseBeforeSaleNominal).toBeCloseTo(
      25_000 * (1 + annualInflation) ** (13 / 12),
      8,
    )
    expect(result.recyclingEvents.some((event) => event.date === '2027-07-01')).toBe(false)
    expect(result.recyclingEvents).toHaveLength(2)
    expect(result.totalRecycledNominal).toBe(25_000 + 41_250)
    expect(result.totalRecycledReal).toBeCloseTo(
      25_000 + 41_250 / (1 + annualInflation) ** (13 / 12),
      8,
    )
  })

  it('sells the minimal eligible Ladder holdings needed to fund the next target', () => {
    const result = calculateDebtRecyclingBaselineComparison(input({
      mortgage: {
        ...input().mortgage,
        currentPrincipalBalance: 500_000,
        scheduledMonthlyRepaymentExcludingFees: 5_000,
        currentOffsetBalance: 200_000,
      },
      monthlyExcessCash: 0,
      recyclingTrancheStrategy: { type: 'ladder' },
    })).debtRecycle
    const rollover = result.recyclingEvents.find((event) => event.eventType === 'ladder_rollover')!

    expect(rollover).toMatchObject({
      soldHoldingCount: 3,
      soldRungsNominal: [25_000, 50_000, 100_000],
      oldRungNominal: 175_000,
      targetTrancheNominal: 200_000,
      completedLadderCycle: true,
      nextLadderTargetNominal: 25_000,
      marketValueBeforeSaleNominal: 175_000,
      costBaseBeforeSaleNominal: 175_000,
      realisedCgtTaxNominal: 0,
    })
    expect(rollover.recycledAmountNominal).toBeCloseTo(
      rollover.targetTrancheNominal - rollover.linkedDeductiblePrincipalBeforeNominal!,
      8,
    )
    expect(rollover.deductibleDebtAfterNominal - rollover.deductibleDebtBeforeNominal).toBeCloseTo(rollover.recycledAmountNominal, 8)
    expect(rollover.grossDebtAfterNominal).toBeCloseTo(rollover.grossDebtBeforeNominal!, 8)
    // All three holdings were necessary: the first two plus the $25k pool
    // would provide only $100k, short of the $200k target.
    expect(rollover.recyclingPoolBeforeNominal! + 25_000 + 50_000).toBeLessThan(200_000)
    expect(result.debtRecyclingOwnership).toEqual({ type: 'person', personId: 'a' })
  })

  it('funds realised Ladder CGT once from sale proceeds', () => {
    const monthlyGrowth = 0.01
    const result = calculateDebtRecyclingBaselineComparison(input({
      mortgage: {
        ...input().mortgage,
        currentPrincipalBalance: 500_000,
        scheduledMonthlyRepaymentExcludingFees: 25_000,
        currentOffsetBalance: 50_000,
      },
      monthlyExcessCash: 0,
      people: [{ personId: 'a', taxableNonInvestmentIncome: 200_000 }],
      recyclingTrancheStrategy: { type: 'ladder' },
      assumptions: {
        ...input().assumptions,
        nonSuperNominalReturnAfterFeesBeforeTax: (1 + monthlyGrowth) ** 12 - 1,
      },
    })).debtRecycle
    const rollover = result.recyclingEvents.find((event) => event.eventType === 'ladder_rollover')!
    const lowSalaryResult = calculateDebtRecyclingBaselineComparison(input({
      mortgage: {
        ...input().mortgage,
        currentPrincipalBalance: 500_000,
        scheduledMonthlyRepaymentExcludingFees: 25_000,
        currentOffsetBalance: 50_000,
      },
      monthlyExcessCash: 0,
      people: [{ personId: 'a', taxableNonInvestmentIncome: 0 }],
      recyclingTrancheStrategy: { type: 'ladder' },
      assumptions: {
        ...input().assumptions,
        nonSuperNominalReturnAfterFeesBeforeTax: (1 + monthlyGrowth) ** 12 - 1,
      },
    })).debtRecycle
    const lowSalaryRollover = lowSalaryResult.recyclingEvents.find(
      (event) => event.eventType === 'ladder_rollover',
    )!
    const marketValue = 25_000 * (1 + monthlyGrowth) ** 13
    const realisedTax = (marketValue - 25_000) * 0.47
    const proceeds = marketValue - realisedTax

    expect(rollover.marketValueBeforeSaleNominal).toBeCloseTo(marketValue, 8)
    expect(rollover.realisedCgtTaxNominal).toBeCloseTo(realisedTax, 8)
    expect(rollover.afterTaxSaleProceedsNominal).toBeCloseTo(proceeds, 8)
    expect(rollover.recyclingPoolAfterNominal).toBeCloseTo(25_000 + proceeds - 50_000, 8)
    expect(result.cumulativeRealisedCgtTaxNominal).toBeCloseTo(realisedTax, 8)
    expect(lowSalaryRollover.marketValueBeforeSaleNominal).toBeCloseTo(
      rollover.marketValueBeforeSaleNominal!,
      8,
    )
    expect(lowSalaryRollover.costBaseBeforeSaleNominal).toBeCloseTo(
      rollover.costBaseBeforeSaleNominal!,
      8,
    )
    expect(lowSalaryRollover.realisedCgtTaxNominal).toBeCloseTo(
      (marketValue - 25_000) * 0.3,
      8,
    )
    expect(rollover.realisedCgtTaxNominal).toBeGreaterThan(
      lowSalaryRollover.realisedCgtTaxNominal!,
    )
    expect(result.afterTaxStrategyWealthNominal).toBeCloseTo(
      result.cashOffsetNominal + result.investmentMarketValueNominal - result.grossMortgageDebtNominal - result.terminalEmbeddedCgtTaxNominal,
      8,
    )
  })

  it('uses available private debt for a final partial Ladder replacement', () => {
    const result = calculateDebtRecyclingBaselineComparison(input({
      mortgage: {
        ...input().mortgage,
        currentPrincipalBalance: 500_000,
        scheduledMonthlyRepaymentExcludingFees: 5_000,
        currentOffsetBalance: 225_000,
      },
      monthlyExcessCash: 0,
      recyclingTrancheStrategy: { type: 'ladder' },
    })).debtRecycle
    const final = result.recyclingEvents.at(-1)!
    const availablePrivate = final.privateDebtBeforeNominal + final.linkedDeductiblePrincipalBeforeNominal!

    expect(final).toMatchObject({
      eventType: 'ladder_rollover',
      ladderCycleNumber: 2,
      nextTargetNominal: 50_000,
      completedLadderCycle: false,
      privateDebtAfterNominal: 0,
    })
    expect(final.targetTrancheNominal).toBeCloseTo(availablePrivate, 8)
    expect(final.recycledAmountNominal).toBeCloseTo(final.targetTrancheNominal - final.linkedDeductiblePrincipalBeforeNominal!, 8)
    expect(result.recyclingEvents.filter((event) => event.date > final.date)).toHaveLength(0)
  })

  it('starts a new Ladder cycle with a partial first target when that clears private debt', () => {
    const result = calculateDebtRecyclingBaselineComparison(input({
      mortgage: {
        ...input().mortgage,
          currentPrincipalBalance: 390_000,
          scheduledMonthlyRepaymentExcludingFees: 5_000,
          currentOffsetBalance: 400_000,
      },
      monthlyExcessCash: 0,
      recyclingTrancheStrategy: { type: 'ladder' },
    })).debtRecycle
    const completedIndex = result.recyclingEvents.findIndex((event) => event.completedLadderCycle)
    const completed = result.recyclingEvents[completedIndex]!
    const partialFirstRung = result.recyclingEvents[completedIndex + 1]!

    expect(completed).toMatchObject({
      eventType: 'recycle',
      targetTrancheNominal: 200_000,
      nextLadderTargetNominal: 25_000,
    })
    expect(partialFirstRung).toMatchObject({
      date: completed.date,
      eventType: 'recycle',
      ladderCycleNumber: 2,
      privateDebtAfterNominal: 0,
    })
    expect(partialFirstRung.targetTrancheNominal).toBeCloseTo(15_000, 8)
    expect(partialFirstRung.recycledAmountNominal).toBeCloseTo(15_000, 8)
    expect(result.recyclingEvents).toHaveLength(completedIndex + 2)
  })
})

describe('deductible-interest tax and internal cash routing', () => {
  it('calculates the incremental resident-tax and Medicare benefit', () => {
    // At $200k, a $1,200 annual deduction saves 45% income tax plus 2%
    // Medicare: $564 annually, or $47 for the modelled month.
    expect(
      calculateMonthlyDeductibleInterestTaxBenefit(
        [{ personId: 'a', taxableNonInvestmentIncome: 200_000 }],
        'single',
        { type: 'person', personId: 'a' },
        100,
        residentIncomeTaxRules2026_27,
        medicareRules2026_27,
      ),
    ).toBeCloseTo(47, 10)
  })

  it('allocates joint deductible interest exactly 50/50', () => {
    const joint = calculateMonthlyDeductibleInterestTaxBenefit(
      [
        { personId: 'a', taxableNonInvestmentIncome: 200_000 },
        { personId: 'b', taxableNonInvestmentIncome: 200_000 },
      ],
      'couple',
      { type: 'joint50', personAId: 'a', personBId: 'b' },
      100,
      residentIncomeTaxRules2026_27,
      medicareRules2026_27,
    )
    const personA = calculateMonthlyDeductibleInterestTaxBenefit(
      [
        { personId: 'a', taxableNonInvestmentIncome: 200_000 },
        { personId: 'b', taxableNonInvestmentIncome: 200_000 },
      ],
      'couple',
      { type: 'person', personId: 'a' },
      100,
      residentIncomeTaxRules2026_27,
      medicareRules2026_27,
    )

    expect(joint).toBeCloseTo(personA, 10)
  })

  it('routes deductible-interest benefit into the next recycling pool', () => {
    const scenario = calculateDebtRecyclingBaselineComparison(
      input({
        mortgage: {
          ...input().mortgage,
          annualInterestRate: 0.12,
          scheduledMonthlyRepaymentExcludingFees: 1_100,
        },
        monthlyExcessCash: 25_000,
        people: [{ personId: 'a', taxableNonInvestmentIncome: 200_000 }],
      }),
    ).debtRecycle

    expect(scenario.cumulativeDeductibleInterestNominal).toBeGreaterThan(0)
    expect(
      scenario.cumulativeDeductibleInterestTaxBenefitNominal,
    ).toBeGreaterThan(0)
    expect(scenario.recyclingEvents[1]!.recyclingPoolBeforeNominal).toBeGreaterThan(
      25_000,
    )
  })

  it('routes investment cash income to the pool without double-counting it', () => {
    const onePercentMonthly = 1.01 ** 12 - 1
    const scenario = calculateDebtRecyclingBaselineComparison(
      input({
        mortgage: {
          ...input().mortgage,
          scheduledMonthlyRepaymentExcludingFees: 1_000,
        },
        monthlyExcessCash: 25_000,
        assumptions: {
          nonSuperNominalReturnAfterFeesBeforeTax: onePercentMonthly,
          incomeReturnShare: 1,
          frankingCreditRate: 0,
          inflation: 0,
        },
      }),
    ).debtRecycle

    // Month-one $25k holding distributes $250. It is removed from portfolio
    // return and appears once in month two's recyclable pool.
    expect(scenario.recyclingEvents[1]!.recyclingPoolBeforeNominal).toBe(25_250)
  })
})

describe('DR ownership', () => {
  const growthInput = input({
    mortgage: {
      ...input().mortgage,
      currentPrincipalBalance: 200_000,
      scheduledMonthlyRepaymentExcludingFees: 10_000,
    },
    monthlyExcessCash: 25_000,
    people: [{ personId: 'a', taxableNonInvestmentIncome: 200_000 }],
    assumptions: {
      nonSuperNominalReturnAfterFeesBeforeTax: 0.12,
      incomeReturnShare: 0,
      frankingCreditRate: 0,
      inflation: 0,
    },
  })

  it('reuses Buy & Hold with no voluntary CGT and terminal CGT', () => {
    const result = calculateDebtRecyclingBaselineComparison(growthInput).debtRecycle

    expect(result.cumulativeRealisedCgtTaxNominal).toBe(0)
    expect(result.terminalEmbeddedCgtTaxNominal).toBeGreaterThan(0)
  })

  it('uses the supplied DR owner for deductible-interest tax outcomes', () => {
    const coupleInput: DebtRecyclingComparisonInput = {
      ...growthInput,
      relationshipStatus: 'couple',
      people: [
        { personId: 'a', taxableNonInvestmentIncome: 200_000 },
        { personId: 'b', taxableNonInvestmentIncome: 0 },
      ],
      ownership: { type: 'person', personId: 'a' },
      mortgage: {
        ...growthInput.mortgage,
        annualInterestRate: 0.12,
        scheduledMonthlyRepaymentExcludingFees: 11_000,
      },
    }
    const personA = calculateDebtRecyclingBaselineComparison({
      ...coupleInput,
      debtRecyclingOwnership: { type: 'person', personId: 'a' },
    }).debtRecycle
    const personB = calculateDebtRecyclingBaselineComparison({
      ...coupleInput,
      debtRecyclingOwnership: { type: 'person', personId: 'b' },
    }).debtRecycle

    expect(personA.cumulativeDeductibleInterestTaxBenefitNominal).toBeGreaterThan(
      personB.cumulativeDeductibleInterestTaxBenefitNominal,
    )
    expect(personA.debtRecyclingOwnership).toEqual({ type: 'person', personId: 'a' })
    expect(personB.debtRecyclingOwnership).toEqual({ type: 'person', personId: 'b' })
  })
})
