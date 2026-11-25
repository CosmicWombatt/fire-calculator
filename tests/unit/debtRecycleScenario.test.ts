import { describe, expect, it } from 'vitest'

import {
  calculateDebtRecyclingBaselineComparison,
} from '../../src/model/debtRecyclingComparison'
import { DEBT_BALANCE_EPSILON } from '../../src/model/debtRecycling'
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
      prioritiseOffsetDuringAccumulation: false,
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

function controlledBinaryCarryInput(): DebtRecyclingComparisonInput {
  return input({
    mortgage: {
      ...input().mortgage,
      currentPrincipalBalance: 460_000,
      scheduledMonthlyRepaymentExcludingFees: 3_200,
      annualInterestRate: 0.058,
      currentOffsetBalance: 30_000,
    },
    monthlyExcessCash: 2_000,
    people: [{ personId: 'a', taxableNonInvestmentIncome: 0 }],
    recyclingTrancheStrategy: { type: 'ladder' },
    assumptions: {
      nonSuperNominalReturnAfterFeesBeforeTax: 0,
      incomeReturnShare: 0,
      frankingCreditRate: 0,
      inflation: 0,
    },
  })
}

function auditedOwnershipInput(
  debtRecyclingOwner: 'you' | 'partner',
): DebtRecyclingComparisonInput {
  return input({
    asOfDate: '2026-07-31',
    relationshipStatus: 'couple',
    mortgage: {
      ...input().mortgage,
      currentPrincipalBalance: 929_000,
      scheduledMonthlyRepaymentExcludingFees: 5_450,
      annualInterestRate: 0.0574,
      currentOffsetBalance: 188_000,
    },
    monthlyExcessCash: 3_320,
    people: [
      { personId: 'you', taxableNonInvestmentIncome: 221_548 },
      { personId: 'partner', taxableNonInvestmentIncome: 120_000 },
    ],
    ownership: { type: 'person', personId: 'partner' },
    debtRecyclingOwnership: {
      type: 'person',
      personId: debtRecyclingOwner,
    },
    recyclingTrancheStrategy: { type: 'ladder' },
    assumptions: {
      nonSuperNominalReturnAfterFeesBeforeTax: 0.08,
      incomeReturnShare: 0.35,
      frankingCreditRate: 0.17,
      inflation: 0.0252,
    },
  })
}

describe('standalone debt-recycle scenario', () => {
  it('accumulates pool cash and recycles in the threshold-crossing month', () => {
    const result = calculateDebtRecyclingBaselineComparison(input()).debtRecycle

    // July closes with a $10k pool, August with $20k, and September's $10k
    // deposit funds the first split's remaining $20k before repayment.
    expect(result.firstRecyclingDate).toBe('2026-09-01')
    expect(result.recyclingEvents[0]).toMatchObject({
      targetTrancheNominal: 20_000,
      recycledAmountNominal: 20_000,
      privateDebtBeforeNominal: 80_000,
      privateDebtAfterNominal: 60_000,
      deductibleDebtBeforeNominal: 0,
      deductibleDebtAfterNominal: 20_000,
      recyclingPoolBeforeNominal: 30_000,
      recyclingPoolAfterNominal: 10_000,
    })
    expect(result.recyclingEvents.map((event) => [
      event.date, event.plannedSplitId, event.recycledAmountNominal,
    ])).toEqual([
      ['2026-09-01', 'fixed-25000-1', 20_000],
      ['2026-10-01', 'fixed-25000-2', 17_500],
      ['2026-12-01', 'fixed-25000-3', 12_500],
      ['2027-01-01', 'fixed-25000-4', 10_000],
    ])
    for (const event of result.recyclingEvents) {
      expect(event.targetTrancheNominal).toBe(event.recycledAmountNominal)
    }
    expect(result.recyclingEvents.at(-1)?.privateDebtAfterNominal).toBe(0)
  })

  it('funds the fixed residual only after both earlier planned splits', () => {
    const result = calculateDebtRecyclingBaselineComparison(input({
      mortgage: { ...input().mortgage, currentPrincipalBalance: 60_000 },
    })).debtRecycle
    const events = result.recyclingEvents
    expect(events.map((event) => [event.date, event.plannedSplitId])).toEqual([
      ['2026-09-01', 'fixed-25000-1'],
      ['2026-10-01', 'fixed-25000-2'],
      ['2026-10-01', 'fixed-25000-residual'],
    ])
    expect(events[0]!.recycledAmountNominal).toBeCloseTo(50_000 / 3, 6)
    expect(events[1]!.recycledAmountNominal).toBeCloseTo(12_500, 6)
    expect(events[2]!.recycledAmountNominal).toBeCloseTo(5_000, 6)
    expect(events[2]!.privateDebtAfterNominal).toBe(0)
    expect(events[2]!.recyclingPoolAfterNominal).toBeCloseTo(17_500 / 3, 6)
    expect(result.remainingRecyclingPoolNominal).toBe(0)
  })

  it('earns October growth on the pool cash left after recycling the final fixed split', () => {
    const monthlyGrowthFactor = 1.01
    const result = calculateDebtRecyclingBaselineComparison(input({
      mortgage: { ...input().mortgage, currentPrincipalBalance: 60_000 },
      assumptions: {
        ...input().assumptions,
        nonSuperNominalReturnAfterFeesBeforeTax: monthlyGrowthFactor ** 12 - 1,
      },
    })).debtRecycle

    const septemberContribution = 50_000 / 3
    const octoberRecycled = 12_500 + 5_000
    const octoberDirect = 17_500 / 3
    const terminalValue =
      septemberContribution * monthlyGrowthFactor ** 10 +
      (octoberRecycled + octoberDirect) * monthlyGrowthFactor ** 9 +
      10_000 * (monthlyGrowthFactor ** 8 + monthlyGrowthFactor ** 7) +
      [6, 5, 4, 3, 2, 1].reduce(
        (value, months) => value + 20_000 * monthlyGrowthFactor ** months,
        0,
      )
    expect(result.investmentMarketValueNominal).toBeCloseTo(terminalValue, 6)
  })

  it.each([
    { type: 'fixed', trancheNominal: 25_000 },
    { type: 'ladder' },
  ] as const)('invests excess opening pool before the first snapshot ($type)', (strategy) => {
    const result = calculateDebtRecyclingBaselineComparison(input({
      mortgage: { ...input().mortgage, currentOffsetBalance: 110_000 },
      recyclingTrancheStrategy: strategy,
    })).debtRecycle

    expect(result.afterTaxStrategyWealthNominal).toBe(250_000)
    expect(result.wealthSnapshots[0]).toMatchObject({
      date: '2026-07-01',
      recyclingPoolNominal: 0,
      privateDebtNominal: 0,
      deductibleDebtNominal: 100_000,
      investmentMarketValueNominal: 110_000,
      afterTaxWealthNominal: 10_000,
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
        scheduledMonthlyRepaymentExcludingFees: 2_665.47,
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
    expect(result.cumulativeDeductibleInterestNominal).toBeGreaterThan(250)
    expect(result.investmentMarketValueNominal).toBeCloseTo(
      25_000 * 1.01 ** 12,
      0,
    )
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

  it('keeps a real one-cent private balance on the recycling path', () => {
    const result = calculateDebtRecyclingBaselineComparison(input({
      mortgage: {
        ...input().mortgage,
        currentPrincipalBalance: 25_000.01,
        scheduledMonthlyRepaymentExcludingFees: 1_000,
        currentOffsetBalance: 25_000,
      },
      monthlyExcessCash: 0.005,
    })).debtRecycle

    expect(result.recyclingEvents[0]).toMatchObject({
      date: '2026-07-01',
      recycledAmountNominal: 25_000,
    })
    expect(result.recyclingEvents[0]!.privateDebtAfterNominal).toBeCloseTo(
      0.01,
      10,
    )
    expect(result.recyclingEvents[1]!.date).toBe('2026-08-01')
    expect(result.recyclingEvents[1]!.recycledAmountNominal).toBeGreaterThan(
      0.001,
    )
    expect(result.recyclingEvents[1]!.privateDebtAfterNominal).toBe(0)
  })

  it('normalizes the audited Stepped residual after progressive tax settlement', () => {
    const caseA = calculateDebtRecyclingBaselineComparison(
      auditedOwnershipInput('you'),
    )
    const caseB = calculateDebtRecyclingBaselineComparison(
      auditedOwnershipInput('partner'),
    )
    const finalResidual = caseA.debtRecycle.recyclingEvents.at(-1)!
    const rawResidual =
      finalResidual.privateDebtBeforeNominal -
      finalResidual.recycledAmountNominal

    expect(finalResidual).toMatchObject({
      date: '2036-01-01',
      eventType: 'recycle',
      plannedSplitId: 'stepped-residual',
      privateDebtAfterNominal: 0,
    })
    expect(rawResidual).toBeGreaterThanOrEqual(0)
    expect(rawResidual).toBeLessThan(DEBT_BALANCE_EPSILON)
    expect(finalResidual.recyclingPoolAfterNominal).toBeGreaterThan(0)

    const snapshotsAfterFinalResidual = caseA.debtRecycle.wealthSnapshots.filter(
      (snapshot) => snapshot.date > finalResidual.date,
    )
    expect(snapshotsAfterFinalResidual.length).toBeGreaterThan(10)
    for (const snapshot of snapshotsAfterFinalResidual) {
      expect(snapshot.privateDebtNominal).toBe(0)
      expect(snapshot.recyclingPoolNominal).toBe(0)
    }

    const caseACrossovers = caseA.debtRecycle.wealthSnapshots.filter(
      (snapshot, index) =>
        snapshot.afterTaxWealthReal <
        caseA.directInvest.wealthSnapshots[index]!.afterTaxWealthReal,
    )
    const caseBCrossovers = caseB.debtRecycle.wealthSnapshots.filter(
      (snapshot, index) =>
        snapshot.afterTaxWealthReal <
        caseB.directInvest.wealthSnapshots[index]!.afterTaxWealthReal,
    )

    expect(caseACrossovers).toHaveLength(0)
    expect(caseBCrossovers).toHaveLength(0)
    expect(caseA.debtRecycle.afterTaxStrategyWealthReal).toBeGreaterThan(
      caseA.directInvest.afterTaxStrategyWealthReal,
    )
    expect(
      Math.abs(
        caseB.debtRecycle.afterTaxStrategyWealthReal -
          caseA.debtRecycle.afterTaxStrategyWealthReal,
      ),
    ).toBeLessThan(100_000)

    for (const result of [caseA.debtRecycle, caseB.debtRecycle]) {
      expect(
        result.strategyTaxCheckpoints.reduce(
          (sum, checkpoint) =>
            sum + Object.values(checkpoint.byPerson).reduce(
              (personSum, person) =>
                personSum + person.investmentIncomeTaxNominal,
              0,
            ),
          0,
        ),
      ).toBeCloseTo(result.cumulativeInvestmentIncomeTaxNominal, 8)
      expect(
        result.strategyTaxCheckpoints.reduce(
          (sum, checkpoint) =>
            sum + Object.values(checkpoint.byPerson).reduce(
              (personSum, person) =>
                personSum + person.deductibleInterestTaxBenefitNominal,
              0,
            ),
          0,
        ),
      ).toBeCloseTo(
        result.cumulativeDeductibleInterestTaxBenefitNominal,
        8,
      )
    }

    const partnerBefore135kCrossing =
      caseB.debtRecycle.strategyTaxCheckpoints.find(
        (checkpoint) => checkpoint.financialYearEnding === 2031,
      )!.byPerson.partner!
    const partnerAfter135kCrossing =
      caseB.debtRecycle.strategyTaxCheckpoints.find(
        (checkpoint) => checkpoint.financialYearEnding === 2032,
      )!.byPerson.partner!
    const partnerBefore190kCrossing =
      caseB.debtRecycle.strategyTaxCheckpoints.find(
        (checkpoint) => checkpoint.financialYearEnding === 2043,
      )!.byPerson.partner!
    const partnerAfter190kCrossing =
      caseB.debtRecycle.strategyTaxCheckpoints.find(
        (checkpoint) => checkpoint.financialYearEnding === 2044,
      )!.byPerson.partner!
    const effectiveRate = (person: typeof partnerBefore135kCrossing) =>
      person.investmentIncomeTaxNominal /
      person.grossedUpInvestmentIncomeNominal

    expect(120_000 + partnerBefore135kCrossing.grossedUpInvestmentIncomeNominal)
      .toBeLessThan(135_000)
    expect(120_000 + partnerAfter135kCrossing.grossedUpInvestmentIncomeNominal)
      .toBeGreaterThan(135_000)
    expect(effectiveRate(partnerAfter135kCrossing)).toBeGreaterThan(
      effectiveRate(partnerBefore135kCrossing),
    )
    expect(120_000 + partnerBefore190kCrossing.grossedUpInvestmentIncomeNominal)
      .toBeLessThan(190_000)
    expect(120_000 + partnerAfter190kCrossing.grossedUpInvestmentIncomeNominal)
      .toBeGreaterThan(190_000)
    expect(effectiveRate(partnerAfter190kCrossing)).toBeGreaterThan(
      effectiveRate(partnerBefore190kCrossing),
    )
  })

  it('moves every recycled dollar into investment value and cost base', () => {
    const result = calculateDebtRecyclingBaselineComparison(input()).debtRecycle

    expect(result.totalRecycledNominal).toBeGreaterThan(0)
    expect(result.investmentMarketValueNominal).toBe(140_000)
    expect(result.aggregateInvestmentCostBaseNominal).toBe(140_000)
    expect(result.totalInvestmentContributionsNominal).toBe(140_000)
  })

  it('finishes at the common horizon and invests released repayment cash', () => {
    const result = calculateDebtRecyclingBaselineComparison(input())

    expect(result.debtRecycle.comparisonDate).toBe(result.comparisonDate)
    expect(result.debtRecycle.monthsSimulated).toBe(12)
    expect(result.debtRecycle.mortgagePayoffDate).toBe(
      result.baselineMortgagePayoffDate,
    )
    expect(result.debtRecycle.totalInvestmentContributionsNominal).toBe(140_000)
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

    expect(result.comparisonDate).toBe('2027-07-01')
    expect(scenario.mortgagePayoffDate).toBe('2026-09-01')
    expect(scenario.monthsSimulated).toBe(12)
    expect(scenario.investmentMarketValueNominal).toBe(2_119)
    expect(scenario.totalInvestmentContributionsNominal).toBe(2_119)
    // Interest is $2 private in July, $2 deductible in August and $1
    // deductible in September. October has no mortgage interest.
    expect(scenario.cumulativeGrossMortgageInterestNominal).toBe(5)
  })

  it('gives all three strategies exactly the same external excess cash', () => {
    const result = calculateDebtRecyclingBaselineComparison(input())

    expect(result.offset.totalExternalExcessCashNominal).toBe(120_000)
    expect(result.directInvest.totalExternalExcessCashNominal).toBe(120_000)
    expect(result.debtRecycle.totalExternalExcessCashNominal).toBe(120_000)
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
      { date: '2026-08-01', amount: 12_500 },
      { date: '2026-08-01', amount: 12_500 },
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
    expect(result.recyclingEvents[1]).toMatchObject({
      activeInvestmentLoanSplitsBefore: 1,
      activeInvestmentLoanSplitsAfter: 2,
    })
    expect(result.ladderRolloverCount).toBeGreaterThanOrEqual(0)
  })

  it('uses a fixed five-split physical plan throughout the $460k Stepped simulation', () => {
    const result = calculateDebtRecyclingBaselineComparison(controlledBinaryCarryInput()).debtRecycle

    expect(result.plannedLoanSplits.map((split) => split.openingNominal)).toEqual([
      25_000, 50_000, 100_000, 200_000, 85_000,
    ])
    expect(result.loanSplitsRequired).toBe(5)
    expect(result.plannedLoanSplits.reduce((sum, split) => sum + split.openingNominal, 0)).toBe(460_000)
    expect(new Set(result.plannedLoanSplits.map((split) => split.splitId)).size).toBe(5)
  })

  it('progresses the existing standard splits as a $25k binary carry without duplicates', () => {
    const result = calculateDebtRecyclingBaselineComparison(controlledBinaryCarryInput()).debtRecycle

    expect(result.recyclingEvents.slice(0, 8).map((event) => event.activeStandardRungsAfterNominal)).toEqual([
      [25_000],
      [50_000],
      [50_000, 25_000],
      [100_000],
      [100_000, 25_000],
      [100_000, 50_000],
      [100_000, 50_000, 25_000],
      [200_000],
    ])
    expect(result.recyclingEvents.slice(0, 8).map((event) => event.eventType)).toEqual([
      'recycle', 'ladder_rollover', 'recycle', 'ladder_rollover',
      'recycle', 'ladder_rollover', 'recycle', 'ladder_rollover',
    ])
    for (const event of result.recyclingEvents) {
      const active = event.activeStandardRungsAfterNominal ?? []
      expect(new Set(active).size).toBe(active.length)
    }
    expect(result.loanSplitsRequired).toBe(5)
  })

  it('does not sell an eligible Ladder cohort when after-tax funding is insufficient', () => {
    const result = calculateDebtRecyclingBaselineComparison(input({
      mortgage: {
        ...input().mortgage,
        currentPrincipalBalance: 100_000,
        scheduledMonthlyRepaymentExcludingFees: 4_166.67,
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
    expect(result.maximumInvestmentLoanSplits).toBe(1)
    expect(result.recyclingEvents[0]).toMatchObject({
      activeInvestmentLoanSplitsBefore: 0,
      activeInvestmentLoanSplitsAfter: 1,
    })
    expect(result.investmentMarketValueNominal).toBeCloseTo(
      25_000 * 0.1 ** 2,
      0,
    )
    expect(result.aggregateInvestmentCostBaseNominal).toBeCloseTo(25_000, 0)
  })

  it('blocks an exactly-12-month carry, keeps cash waiting, and carries in month 13', () => {
    const monthlyFreshCash = 25_000 / 13
    const result = calculateDebtRecyclingBaselineComparison(input({
      mortgage: {
        ...input().mortgage,
        currentPrincipalBalance: 200_000,
        scheduledMonthlyRepaymentExcludingFees: 1_000,
        currentOffsetBalance: 25_000,
      },
      monthlyExcessCash: monthlyFreshCash,
      recyclingTrancheStrategy: { type: 'ladder' },
    })).debtRecycle
    const carry = result.recyclingEvents[1]!

    expect(result.recyclingEvents[0]).toMatchObject({
      date: '2026-07-01',
      eventType: 'recycle',
      plannedSplitId: 'stepped-25000',
      activeStandardRungsAfterNominal: [25_000],
    })
    expect(result.recyclingEvents.some((event) => event.date === '2027-07-01')).toBe(false)
    expect(carry).toMatchObject({
      date: '2027-08-01',
      eventType: 'ladder_rollover',
      holdingMonths: 13,
      soldRungsNominal: [25_000],
      plannedSplitId: 'stepped-50000',
      activeStandardRungsAfterNominal: [50_000],
    })
    expect(carry.recyclingPoolBeforeNominal).toBeCloseTo(monthlyFreshCash * 14, 8)
    expect(result.plannedLoanSplits.filter((split) => split.standardRungNominal === 25_000)).toHaveLength(1)
    expect(result.loanSplitsRequired).toBe(3)
  })

  it('uses every required lower rung and preserves net carry debt accounting', () => {
    const result = calculateDebtRecyclingBaselineComparison(controlledBinaryCarryInput()).debtRecycle
    const carry = result.recyclingEvents.find((event) =>
      event.eventType === 'ladder_rollover' &&
      event.activeStandardRungsAfterNominal?.length === 1 &&
      event.activeStandardRungsAfterNominal[0] === 100_000,
    )!
    const linkedPrincipal = carry.linkedDeductiblePrincipalBeforeNominal!
    const target = carry.targetTrancheNominal

    expect(carry).toMatchObject({
      soldHoldingCount: 2,
      soldRungsNominal: [25_000, 50_000],
      oldRungNominal: 75_000,
      plannedSplitId: 'stepped-100000',
      realisedCgtTaxNominal: 0,
      activeInvestmentLoanSplitsBefore: 2,
      activeInvestmentLoanSplitsAfter: 1,
    })
    expect(carry.recycledAmountNominal).toBeCloseTo(target - linkedPrincipal, 8)
    expect(carry.privateDebtAfterNominal).toBeCloseTo(
      carry.privateDebtBeforeNominal + linkedPrincipal - target,
      8,
    )
    expect(carry.deductibleDebtAfterNominal).toBeCloseTo(
      carry.deductibleDebtBeforeNominal - linkedPrincipal + target,
      8,
    )
    expect(carry.grossDebtAfterNominal).toBeCloseTo(carry.grossDebtBeforeNominal!, 8)
    expect(carry.recyclingPoolAfterNominal).toBeCloseTo(
      carry.recyclingPoolBeforeNominal + carry.afterTaxSaleProceedsNominal! - target,
      8,
    )
    expect(result.loanSplitsRequired).toBe(5)
  })

  it('funds realised Stepped carry CGT once from sale proceeds', () => {
    const monthlyGrowth = 0.01
    const carryInput = (taxableIncome: number) => input({
      mortgage: {
        ...input().mortgage,
        currentPrincipalBalance: 200_000,
        scheduledMonthlyRepaymentExcludingFees: 1_000,
        currentOffsetBalance: 25_000,
      },
      monthlyExcessCash: 25_000 / 13,
      people: [{ personId: 'a', taxableNonInvestmentIncome: taxableIncome }],
      recyclingTrancheStrategy: { type: 'ladder' },
      assumptions: {
        ...input().assumptions,
        nonSuperNominalReturnAfterFeesBeforeTax: (1 + monthlyGrowth) ** 12 - 1,
      },
    })
    const result = calculateDebtRecyclingBaselineComparison(carryInput(200_000)).debtRecycle
    const rollover = result.recyclingEvents.find((event) => event.eventType === 'ladder_rollover')!
    const lowSalaryResult = calculateDebtRecyclingBaselineComparison(carryInput(0)).debtRecycle
    const lowSalaryRollover = lowSalaryResult.recyclingEvents.find(
      (event) => event.eventType === 'ladder_rollover',
    )!
    const marketValue = 25_000 * (1 + monthlyGrowth) ** 13
    const realisedTax = (marketValue - 25_000) * 0.47
    const proceeds = marketValue - realisedTax

    expect(rollover.marketValueBeforeSaleNominal).toBeCloseTo(marketValue, 8)
    expect(rollover.realisedCgtTaxNominal).toBeCloseTo(realisedTax, 8)
    expect(rollover.afterTaxSaleProceedsNominal).toBeCloseTo(proceeds, 8)
    expect(rollover.recyclingPoolAfterNominal).toBeCloseTo(
      rollover.recyclingPoolBeforeNominal + proceeds - rollover.targetTrancheNominal,
      8,
    )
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

  it('waits for and directly recycles the planned final residual without inventing a rung', () => {
    const result = calculateDebtRecyclingBaselineComparison(input({
      mortgage: {
        ...input().mortgage,
        currentPrincipalBalance: 200_000,
        scheduledMonthlyRepaymentExcludingFees: 1_000,
        currentOffsetBalance: 200_000,
      },
      monthlyExcessCash: 0,
      recyclingTrancheStrategy: { type: 'ladder' },
    })).debtRecycle

    expect(result.plannedLoanSplits.map((split) => split.openingNominal)).toEqual([
      25_000, 50_000, 125_000,
    ])
    expect(result.recyclingEvents.map((event) => event.targetTrancheNominal)).toEqual([
      25_000, 50_000, 125_000,
    ])
    expect(result.recyclingEvents.at(-1)).toMatchObject({
      date: '2026-07-01',
      eventType: 'recycle',
      plannedSplitId: 'stepped-residual',
      privateDebtAfterNominal: 0,
    })
    expect(result.recyclingEvents.every((event) => event.eventType === 'recycle')).toBe(true)
    expect(result.loanSplitsRequired).toBe(3)
  })
})

describe('deductible-interest tax and internal cash routing', () => {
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

  it('reconciles progressive investment tax and deduction benefit to net strategy tax', () => {
    const common = input({
      relationshipStatus: 'couple',
      people: [
        { personId: 'a', taxableNonInvestmentIncome: 130_000 },
        { personId: 'b', taxableNonInvestmentIncome: 40_000 },
      ],
      ownership: { type: 'person', personId: 'b' },
      mortgage: {
        ...input().mortgage,
        annualInterestRate: 0.08,
        scheduledMonthlyRepaymentExcludingFees: 1_100,
      },
      monthlyExcessCash: 25_000,
      assumptions: {
        nonSuperNominalReturnAfterFeesBeforeTax: 0.08,
        incomeReturnShare: 0.35,
        frankingCreditRate: 0.17,
        inflation: 0.025,
      },
    })
    const owners = [
      { type: 'person', personId: 'a' },
      { type: 'person', personId: 'b' },
      { type: 'joint50', personAId: 'a', personBId: 'b' },
    ] as const

    for (const debtRecyclingOwnership of owners) {
      const result = calculateDebtRecyclingBaselineComparison({
        ...common,
        debtRecyclingOwnership,
      }).debtRecycle
      expect(
        result.cumulativeInvestmentIncomeTaxNominal -
          result.cumulativeDeductibleInterestTaxBenefitNominal,
      ).toBeCloseTo(result.cumulativeNetOrdinaryStrategyTaxNominal, 8)
    }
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
