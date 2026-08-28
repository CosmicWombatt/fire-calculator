import { describe, expect, it } from 'vitest'

import {
  calculateDebtRecyclingScenarioMatrix,
  identifyHighestOutcomeIds,
} from '../../src/model/debtRecyclingScenarioMatrix'
import type { DebtRecyclingComparisonInput } from '../../src/types/debtRecycling'

function input(
  relationshipStatus: 'single' | 'couple' = 'couple',
): DebtRecyclingComparisonInput {
  const people =
    relationshipStatus === 'single'
      ? [{ personId: 'a', taxableNonInvestmentIncome: 180_000 }]
      : [
          { personId: 'a', taxableNonInvestmentIncome: 180_000 },
          { personId: 'b', taxableNonInvestmentIncome: 60_000 },
        ]
  return {
    asOfDate: '2026-07-01',
    relationshipStatus,
    mortgage: {
      id: 'mortgage-1',
      name: 'Home loan',
      type: 'mortgage',
      currentPrincipalBalance: 100_000,
      scheduledMonthlyRepaymentExcludingFees: 10_000,
      annualInterestRate: 0.06,
      annualFees: 0,
      repaymentType: 'principalAndInterest',
      currentOffsetBalance: 0,
      minimumRingfencedOffsetBalance: 0,
      mortgageAtRetirement: 'continue_repayments',
    },
    monthlyExcessCash: 10_000,
    people,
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
  }
}

describe('standalone debt-recycling scenario matrix', () => {
  it('ranks unrounded after-tax wealth and preserves genuine sub-cent differences', () => {
    expect(
      identifyHighestOutcomeIds([
        { id: 'larger-portfolio', afterTaxStrategyWealthReal: 100.001 },
        { id: 'lower-portfolio', afterTaxStrategyWealthReal: 100.007 },
      ]),
    ).toEqual(['lower-portfolio'])
  })

  it('builds 6 Direct Invest and 30 DR couple configurations', () => {
    const result = calculateDebtRecyclingScenarioMatrix(input())

    expect(result.directInvest.cases).toHaveLength(6)
    expect(result.debtRecycle.cases).toHaveLength(30)
    expect(new Set(result.directInvest.cases.map(({ id }) => id)).size).toBe(6)
    expect(new Set(result.debtRecycle.cases.map(({ id }) => id)).size).toBe(30)
  })

  it('limits a single person to 2 Direct Invest and 10 DR cases', () => {
    const result = calculateDebtRecyclingScenarioMatrix(input('single'))

    expect(result.directInvest.cases).toHaveLength(2)
    expect(result.debtRecycle.cases).toHaveLength(10)
    expect(
      [...result.directInvest.cases, ...result.debtRecycle.cases].every(
        ({ ownership }) =>
          ownership.type === 'person' && ownership.personId === 'a',
      ),
    ).toBe(true)
  })

  it('uses one comparison date and identical external cash throughout', () => {
    const result = calculateDebtRecyclingScenarioMatrix(input())
    const allResults = [
      ...result.offset.cases.map(({ result: scenario }) => scenario),
      ...result.directInvest.cases.map(({ result: scenario }) => scenario),
      ...result.debtRecycle.cases.map(({ result: scenario }) => scenario),
    ]

    expect(
      allResults.every(
        (scenario) => scenario.comparisonDate === result.comparisonDate,
      ),
    ).toBe(true)
    expect(
      new Set(
        allResults.map(
          (scenario) => scenario.totalExternalExcessCashNominal,
        ),
      ).size,
    ).toBe(1)
  })

  it('uses matching Offset and Direct Invest comparators for every case', () => {
    const result = calculateDebtRecyclingScenarioMatrix(input())
    const offsets = new Map(result.offset.cases.map((scenario) => [scenario.id, scenario]))
    const directs = new Map(result.directInvest.cases.map((scenario) => [scenario.id, scenario]))

    for (const scenario of result.directInvest.cases) {
      const offset = offsets.get(scenario.matchedOffsetCaseId)!
      expect(offset.ownership).toEqual(scenario.ownership)
      expect(offset.realisationStrategy).toBe(scenario.realisationStrategy)
      expect(scenario.afterTaxWealthDifferenceVsOffsetReal).toBe(
        scenario.result.afterTaxStrategyWealthReal -
          offset.result.afterTaxStrategyWealthReal,
      )
    }
    for (const scenario of result.debtRecycle.cases) {
      const offset = offsets.get(scenario.matchedOffsetCaseId)!
      const direct = directs.get(scenario.matchedDirectInvestCaseId)!
      expect(offset.ownership).toEqual(scenario.ownership)
      expect(direct.ownership).toEqual(scenario.ownership)
      expect(offset.realisationStrategy).toBe(scenario.realisationStrategy)
      expect(direct.realisationStrategy).toBe(scenario.realisationStrategy)
      expect(
        scenario.afterTaxWealthDifferenceVsMatchedDirectInvestReal,
      ).toBe(
        scenario.result.afterTaxStrategyWealthReal -
          direct.result.afterTaxStrategyWealthReal,
      )
    }
  })

  it('identifies family and overall highs from unrounded real wealth', () => {
    const result = calculateDebtRecyclingScenarioMatrix(input())
    const directMaximum = Math.max(
      ...result.directInvest.cases.map(
        ({ result: scenario }) => scenario.afterTaxStrategyWealthReal,
      ),
    )
    const debtMaximum = Math.max(
      ...result.debtRecycle.cases.map(
        ({ result: scenario }) => scenario.afterTaxStrategyWealthReal,
      ),
    )
    const overallMaximum = Math.max(
      ...result.overall.familyHighestOutcomes.map(
        ({ afterTaxStrategyWealthReal }) => afterTaxStrategyWealthReal,
      ),
    )

    expect(
      result.directInvest.highestOutcomeCases[0]!.result
        .afterTaxStrategyWealthReal,
    ).toBeCloseTo(directMaximum, 12)
    expect(
      result.debtRecycle.highestOutcomeCases[0]!.result
        .afterTaxStrategyWealthReal,
    ).toBeCloseTo(debtMaximum, 12)
    expect(
      result.overall.highestProjectedOutcomes.every(
        ({ afterTaxStrategyWealthReal }) =>
          Math.abs(afterTaxStrategyWealthReal - overallMaximum) <= 0.005,
      ),
    ).toBe(true)
    expect(
      result.overall.bestDebtRecycleDifferenceVsBestDirectInvestReal,
    ).toBeCloseTo(debtMaximum - directMaximum, 12)
  })

  it('returns deterministic ties instead of an iteration-order winner', () => {
    const zeroInput = input('single')
    zeroInput.mortgage.annualInterestRate = 0
    zeroInput.assumptions.nonSuperNominalReturnAfterFeesBeforeTax = 0
    zeroInput.assumptions.inflation = 0
    const result = calculateDebtRecyclingScenarioMatrix(zeroInput)

    expect(result.directInvest.highestOutcomeCases).toHaveLength(2)
    expect(result.debtRecycle.highestOutcomeCases).toHaveLength(10)
    expect(result.overall.highestProjectedOutcomes.length).toBeGreaterThan(1)
  })

  it('returns ownership, realisation and five-way tranche comparisons', () => {
    const result = calculateDebtRecyclingScenarioMatrix(input())

    expect(result.directInvest.ownershipComparisons).toHaveLength(2)
    expect(result.directInvest.ownershipComparisons[0]?.entries).toHaveLength(3)
    expect(result.directInvest.realisationComparisons).toHaveLength(3)
    expect(result.directInvest.realisationComparisons[0]?.entries).toHaveLength(2)
    expect(result.debtRecycle.ownershipComparisons).toHaveLength(10)
    expect(result.debtRecycle.realisationComparisons).toHaveLength(15)
    expect(result.debtRecycle.trancheComparisons).toHaveLength(6)
    expect(result.debtRecycle.trancheComparisons[0]?.entries).toHaveLength(5)
    expect(
      result.debtRecycle.trancheComparisons.every((group) =>
        group.entries.some(({ isTiedHighestOutcome }) => isTiedHighestOutcome),
      ),
    ).toBe(true)
  })

  it('retains the specifically selected configuration separately', () => {
    const selectedInput = input()
    selectedInput.ownership = { type: 'person', personId: 'b' }
    selectedInput.debtRecyclingOwnership = {
      type: 'joint50',
      personAId: 'a',
      personBId: 'b',
    }
    selectedInput.realisationStrategy = 'annual_sell_rebuy'
    selectedInput.recyclingTrancheStrategy = {
      type: 'fixed',
      trancheNominal: 100_000,
    }
    const result = calculateDebtRecyclingScenarioMatrix(selectedInput)

    expect(result.selected.debtRecycle.ownership).toEqual(
      selectedInput.debtRecyclingOwnership,
    )
    expect(result.selected.debtRecycle.realisationStrategy).toBe(
      'annual_sell_rebuy',
    )
    expect(result.selected.debtRecycle.trancheStrategy).toEqual({
      type: 'fixed',
      trancheNominal: 100_000,
    })
  })
})
