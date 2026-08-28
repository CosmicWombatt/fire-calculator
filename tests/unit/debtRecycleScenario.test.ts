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

  it('keeps common offset separate and never recycles it', () => {
    const result = calculateDebtRecyclingBaselineComparison(
      input({
        mortgage: { ...input().mortgage, currentOffsetBalance: 40_000 },
      }),
    ).debtRecycle

    expect(result.commonStartingOffsetNominal).toBe(40_000)
    expect(result.recyclingEvents[0]?.recyclingPoolBeforeNominal).toBe(30_000)
    expect(result.cashOffsetNominal).toBeGreaterThanOrEqual(40_000)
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
    expect(scenario.investmentMarketValueNominal).toBe(502)
    expect(scenario.totalInvestmentContributionsNominal).toBe(502)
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

  it('executes the ladder in order and repeats its last rung', () => {
    const result = calculateDebtRecyclingBaselineComparison(
      input({
        mortgage: {
          ...input().mortgage,
          currentPrincipalBalance: 650_000,
          scheduledMonthlyRepaymentExcludingFees: 25_000,
        },
        monthlyExcessCash: 650_000,
        recyclingTrancheStrategy: { type: 'ladder' },
      }),
    ).debtRecycle

    expect(
      result.recyclingEvents
        .slice(0, 6)
        .map((event) => event.targetTrancheNominal),
    ).toEqual([25_000, 50_000, 100_000, 200_000, 200_000, 75_000])
    expect(result.recyclingEvents.every((event) => event.date === '2026-07-01')).toBe(true)
    expect(result.averageMonthsBetweenRecyclingEvents).toBe(0)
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

describe('DR ownership and realisation reuse', () => {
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

  it('reuses Annual Sell/Rebuy without changing recycling debt events', () => {
    const buyAndHold = calculateDebtRecyclingBaselineComparison(growthInput).debtRecycle
    const annual = calculateDebtRecyclingBaselineComparison({
      ...growthInput,
      realisationStrategy: 'annual_sell_rebuy',
    }).debtRecycle

    expect(annual.cumulativeRealisedCgtTaxNominal).toBeGreaterThan(0)
    expect(annual.recyclingEvents).toEqual(buyAndHold.recyclingEvents)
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
    expect(personA.ownership).toEqual({ type: 'person', personId: 'a' })
    expect(personB.ownership).toEqual({ type: 'person', personId: 'b' })
  })
})
