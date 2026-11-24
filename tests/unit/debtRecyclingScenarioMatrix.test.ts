import { describe, expect, it } from 'vitest'

import {
  calculateDebtRecyclingScenarioMatrix,
  identifyHighestOutcomeIds,
  ownershipId,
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
      prioritiseOffsetDuringAccumulation: false,
      mortgageAtRetirement: 'continue_repayments',
    },
    monthlyExcessCash: 10_000,
    people,
    ownership: { type: 'person', personId: 'a' },
    debtRecyclingOwnership: { type: 'person', personId: 'a' },
    recyclingTrancheStrategy: { type: 'fixed', trancheNominal: 25_000 },
    assumptions: {
      nonSuperNominalReturnAfterFeesBeforeTax: 0.08,
      incomeReturnShare: 0.4,
      frankingCreditRate: 0.3,
      inflation: 0.025,
    },
  }
}

function fullyFundedInput(): DebtRecyclingComparisonInput {
  return {
    ...input('single'),
    mortgage: {
      ...input('single').mortgage,
      currentPrincipalBalance: 900_000,
      currentOffsetBalance: 900_000,
      scheduledMonthlyRepaymentExcludingFees: 6_000,
    },
    monthlyExcessCash: 0,
  }
}

describe('standalone debt-recycling scenario matrix', () => {
  it('produces three selected-strategy wealth series whose final points reconcile to terminal results', () => {
    const result = calculateDebtRecyclingScenarioMatrix(fullyFundedInput())
    const terminalResults = [result.selected.offset, result.selected.directInvest, result.selected.debtRecycle]

    expect(result.selectedWealthSeries.map((item) => item.label)).toEqual([
      'Offset', 'Invest directly', 'Debt recycle',
    ])
    result.selectedWealthSeries.forEach((series, index) => {
      expect(series.snapshots[0]!.date).toBe(fullyFundedInput().asOfDate)
      expect(series.snapshots.at(-1)!.date).toBe(result.comparisonDate)
      for (let point = 1; point < series.snapshots.length; point += 1) {
        const previous = series.snapshots[point - 1]!.date
        const current = series.snapshots[point]!.date
        const monthIndex = (value: string) =>
          Number(value.slice(0, 4)) * 12 + Number(value.slice(5, 7)) - 1
        expect(monthIndex(current) - monthIndex(previous)).toBe(12)
      }
      expect(series.snapshots.at(-1)!.afterTaxWealthReal).toBeCloseTo(
        terminalResults[index]!.afterTaxStrategyWealthReal,
        8,
      )
    })
  })

  it('shows identical paths and the expected split counts when opening cash fully funds $900k of debt', () => {
    const result = calculateDebtRecyclingScenarioMatrix(fullyFundedInput())
    const fixedCases = result.debtRecycle.cases.filter((item) => item.trancheStrategy.type === 'fixed')
    const fixed = fixedCases.map((item) => item.result.wealthSnapshots)
    const ladderResult = result.debtRecycle.cases.find((item) => item.trancheStrategy.type === 'ladder')!.result
    const ladder = ladderResult.wealthSnapshots

    for (const snapshots of fixed) {
      expect(snapshots.map((point) => point.afterTaxWealthReal)).toEqual(
        fixed[0]!.map((point) => point.afterTaxWealthReal),
      )
      expect(snapshots[0]).toMatchObject({
        privateDebtNominal: 0,
        deductibleDebtNominal: 900_000,
        recyclingPoolNominal: 0,
      })
    }
    expect(ladder[0]).toMatchObject({
      privateDebtNominal: 0,
      deductibleDebtNominal: 900_000,
      recyclingPoolNominal: 0,
      investmentMarketValueNominal: 900_000,
      aggregateInvestmentCostBaseNominal: 900_000,
    })
    expect(ladder.map((point) => point.afterTaxWealthReal)).toEqual(
      fixed[0]!.map((point) => point.afterTaxWealthReal),
    )
    expect(ladderResult.totalRecycledNominal).toBe(900_000)
    expect(ladderResult.investmentMarketValueNominal).toBeGreaterThanOrEqual(900_000)
    expect(ladderResult.ladderRolloverCount).toBe(0)
    expect(ladderResult.recyclingEvents.every((event) => event.date === fullyFundedInput().asOfDate)).toBe(true)
    expect(ladderResult.recyclingEvents.map((event) => event.targetTrancheNominal)).toEqual([
      25_000, 50_000, 100_000, 200_000, 400_000, 125_000,
    ])
    expect(ladderResult.maximumInvestmentLoanSplits).toBe(6)
    expect(ladderResult.loanSplitsRequired).toBe(6)
    expect(Object.fromEntries(fixedCases.map((item) => [
      item.trancheStrategy.type === 'fixed' ? item.trancheStrategy.trancheNominal : 0,
      item.result.maximumInvestmentLoanSplits,
    ]))).toEqual({
      25000: 36,
      50000: 18,
      100000: 9,
      200000: 5,
    })
    expect(new Set(result.debtRecycle.cases.map((item) => item.result.afterTaxStrategyWealthReal)).size).toBe(1)
    expect(result.debtRecycle.trancheComparisons[0]!.entries.map((entry) => entry.maximumInvestmentLoanSplits)).toEqual([
      36, 18, 9, 5, 6,
    ])
    expect(result.debtRecycle.trancheComparisons[0]!.entries.map((entry) => entry.loanSplitsRequired)).toEqual([
      36, 18, 9, 5, 6,
    ])
  })

  it('exposes the structural $460k split counts independently of recycling events', () => {
    const fixture = input('single')
    fixture.mortgage = {
      ...fixture.mortgage,
      currentPrincipalBalance: 460_000,
      scheduledMonthlyRepaymentExcludingFees: 3_200,
      annualInterestRate: 0.058,
      currentOffsetBalance: 30_000,
    }
    fixture.monthlyExcessCash = 2_000
    const result = calculateDebtRecyclingScenarioMatrix(fixture)

    expect(result.debtRecycle.trancheComparisons[0]!.entries.map((entry) => entry.loanSplitsRequired)).toEqual([
      19, 10, 5, 3, 5,
    ])
    expect(result.debtRecycle.trancheComparisons[0]!.entries.map((entry) => entry.recyclingEventCount)).not.toEqual([
      19, 10, 5, 3, 5,
    ])
  })

  it('selects chart cases by current Direct owner, DR owner and DR approach only', () => {
    const fixture = input()
    fixture.ownership = { type: 'person', personId: 'b' }
    fixture.debtRecyclingOwnership = { type: 'person', personId: 'a' }
    fixture.recyclingTrancheStrategy = { type: 'ladder' }
    const result = calculateDebtRecyclingScenarioMatrix(fixture)
    const offset = result.offset.cases.find((item) => ownershipId(item.directOwnership) === ownershipId(fixture.ownership))!
    const direct = result.directInvest.cases.find((item) => ownershipId(item.directOwnership) === ownershipId(fixture.ownership))!
    const debtRecycle = result.debtRecycle.cases.find((item) =>
      ownershipId(item.directOwnership) === ownershipId(fixture.ownership) &&
      ownershipId(item.debtRecyclingOwnership) === ownershipId(fixture.debtRecyclingOwnership) &&
      item.trancheStrategy.type === 'ladder',
    )!

    expect(result.selectedWealthSeries).toHaveLength(3)
    expect(result.selectedWealthSeries[0]!.snapshots).toBe(offset.result.wealthSnapshots)
    expect(result.selectedWealthSeries[1]!.snapshots).toBe(direct.result.wealthSnapshots)
    expect(result.selectedWealthSeries[2]!.snapshots).toBe(debtRecycle.result.wealthSnapshots)

    const fixedResult = calculateDebtRecyclingScenarioMatrix({ ...fixture, recyclingTrancheStrategy: { type: 'fixed', trancheNominal: 25_000 } })
    expect(fixedResult.selectedWealthSeries[2]!.snapshots).not.toEqual(result.selectedWealthSeries[2]!.snapshots)
    const partnerOwnedResult = calculateDebtRecyclingScenarioMatrix({ ...fixture, debtRecyclingOwnership: { type: 'person', personId: 'b' } })
    expect(partnerOwnedResult.selectedWealthSeries[2]!.snapshots).not.toEqual(result.selectedWealthSeries[2]!.snapshots)
    expect(partnerOwnedResult.selectedWealthSeries.slice(0, 2)).toEqual(result.selectedWealthSeries.slice(0, 2))
  })

  it('deflates annual and terminal snapshots by their exact elapsed months from the as-of date', () => {
    const fixture = fullyFundedInput()
    const result = calculateDebtRecyclingScenarioMatrix(fixture)
    const fixedResult = result.debtRecycle.cases.find((item) => item.trancheStrategy.type === 'fixed' && item.trancheStrategy.trancheNominal === 25_000)!.result
    const yearOne = fixedResult.wealthSnapshots[1]!
    const terminal = fixedResult.wealthSnapshots.at(-1)!

    expect(yearOne.afterTaxWealthReal).toBeCloseTo(
      yearOne.afterTaxWealthNominal / (1 + fixture.assumptions.inflation),
      8,
    )
    expect(terminal.afterTaxWealthReal).toBeCloseTo(
      terminal.afterTaxWealthNominal / (1 + fixture.assumptions.inflation) ** (fixedResult.monthsSimulated / 12),
      8,
    )
    expect(terminal.afterTaxWealthReal).not.toBeCloseTo(
      terminal.afterTaxWealthNominal / (1 + fixture.assumptions.inflation) ** ((fixedResult.monthsSimulated - 1) / 12),
      4,
    )
  })

  it('ranks unrounded after-tax wealth and preserves genuine sub-cent differences', () => {
    expect(
      identifyHighestOutcomeIds([
        { id: 'larger-portfolio', afterTaxStrategyWealthReal: 100.001 },
        { id: 'lower-portfolio', afterTaxStrategyWealthReal: 100.007 },
      ]),
    ).toEqual(['lower-portfolio'])
  })

  it('builds 3 Direct Invest and 45 DR couple configurations with unique stable IDs', () => {
    const result = calculateDebtRecyclingScenarioMatrix(input())

    expect(result.directInvest.cases).toHaveLength(3)
    expect(result.debtRecycle.cases).toHaveLength(45)
    expect(new Set(result.directInvest.cases.map(({ id }) => id)).size).toBe(3)
    expect(new Set(result.debtRecycle.cases.map(({ id }) => id)).size).toBe(45)
    expect(result.debtRecycle.cases.some(({ id }) => id.includes('annual_sell'))).toBe(false)
  })

  it('limits a single person to 1 Direct Invest and 5 DR cases', () => {
    const result = calculateDebtRecyclingScenarioMatrix(input('single'))

    expect(result.directInvest.cases).toHaveLength(1)
    expect(result.debtRecycle.cases).toHaveLength(5)
    expect(
      [...result.directInvest.cases, ...result.debtRecycle.cases].every(
        (scenario) => scenario.directOwnership.type === 'person' && scenario.directOwnership.personId === 'a',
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
      expect(offset.directOwnership).toEqual(scenario.directOwnership)
      expect(scenario.afterTaxWealthDifferenceVsOffsetReal).toBe(
        scenario.result.afterTaxStrategyWealthReal -
          offset.result.afterTaxStrategyWealthReal,
      )
    }
    for (const scenario of result.debtRecycle.cases) {
      const offset = offsets.get(scenario.matchedOffsetCaseId)!
      const direct = directs.get(scenario.matchedDirectInvestCaseId)!
      expect(offset.directOwnership).toEqual(scenario.directOwnership)
      expect(direct.directOwnership).toEqual(scenario.directOwnership)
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

    expect(result.directInvest.highestOutcomeCases).toHaveLength(1)
    expect(result.debtRecycle.highestOutcomeCases).toHaveLength(5)
    expect(result.overall.highestProjectedOutcomes.length).toBeGreaterThan(1)
  })

  it('returns both ownership sensitivities and five-way approach comparisons', () => {
    const result = calculateDebtRecyclingScenarioMatrix(input())

    expect(result.directInvest.ownershipComparisons).toHaveLength(1)
    expect(result.directInvest.ownershipComparisons[0]?.entries).toHaveLength(3)
    expect(result.debtRecycle.directOwnershipComparisons).toHaveLength(15)
    expect(result.debtRecycle.debtRecyclingOwnershipComparisons).toHaveLength(15)
    expect(result.debtRecycle.trancheComparisons).toHaveLength(9)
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
    selectedInput.recyclingTrancheStrategy = {
      type: 'fixed',
      trancheNominal: 100_000,
    }
    const result = calculateDebtRecyclingScenarioMatrix(selectedInput)

    expect(result.selected.debtRecycle.debtRecyclingOwnership).toEqual(
      selectedInput.debtRecyclingOwnership,
    )
    expect(result.selected.debtRecycle.directOwnership).toEqual(selectedInput.ownership)
    expect(result.selected.debtRecycle.trancheStrategy).toEqual({
      type: 'fixed',
      trancheNominal: 100_000,
    })
  })

  it('changes a DR outcome with Direct ownership once non-borrowed holdings exist', () => {
    const result = calculateDebtRecyclingScenarioMatrix(input())
    const cases = result.debtRecycle.cases.filter((scenario) =>
      scenario.debtRecyclingOwnership.type === 'person' &&
      scenario.debtRecyclingOwnership.personId === 'a' &&
      scenario.trancheStrategy.type === 'fixed' &&
      scenario.trancheStrategy.trancheNominal === 25_000,
    )

    expect(new Set(cases.map((scenario) => scenario.result.afterTaxStrategyWealthReal)).size).toBeGreaterThan(1)
  })

  it('allows Direct ownership to have no effect before any direct holding exists', () => {
    const scenario = input()
    scenario.mortgage.currentPrincipalBalance = 25_200
    scenario.mortgage.currentOffsetBalance = 25_000
    scenario.mortgage.annualInterestRate = 0
    scenario.mortgage.scheduledMonthlyRepaymentExcludingFees = 2_100
    scenario.monthlyExcessCash = 0
    scenario.assumptions.nonSuperNominalReturnAfterFeesBeforeTax = 0.08
    scenario.assumptions.incomeReturnShare = 0
    const result = calculateDebtRecyclingScenarioMatrix(scenario)
    const cases = result.debtRecycle.cases.filter((item) =>
      item.debtRecyclingOwnership.type === 'person' &&
      item.debtRecyclingOwnership.personId === 'a' &&
      item.trancheStrategy.type === 'fixed' &&
      item.trancheStrategy.trancheNominal === 25_000,
    )

    expect(cases).toHaveLength(3)
    for (const item of cases.slice(1)) {
      expect(item.result.afterTaxStrategyWealthReal).toBeCloseTo(
        cases[0]!.result.afterTaxStrategyWealthReal,
        10,
      )
    }
  })
})
