import { australianRuleRepository } from '../rules/repository'
import type {
  DebtRecycleScenarioCase,
  DebtRecyclingComparisonInput,
  DebtRecyclingScenarioMatrixResult,
  DirectInvestScenarioCase,
  HighestFamilyOutcome,
  InvestmentOwnership,
  InvestmentRealisationStrategy,
  OffsetScenarioCase,
  RecyclingTrancheStrategy,
  ScenarioComparisonEntry,
  ScenarioComparisonGroup,
} from '../types/debtRecycling'
import {
  calculateDebtRecyclingBaselineComparison,
  simulateBaselineScenario,
  simulateDebtRecycleScenario,
  type DebtRecyclingComparisonRuleResolver,
} from './debtRecyclingComparison'

export const STRATEGY_WEALTH_TIE_TOLERANCE_REAL = 0.005

const REALISATION_STRATEGIES: readonly InvestmentRealisationStrategy[] = [
  'buy_and_hold',
  'annual_sell_rebuy',
]

const TRANCHE_STRATEGIES: readonly RecyclingTrancheStrategy[] = [
  { type: 'fixed', trancheNominal: 25_000 },
  { type: 'fixed', trancheNominal: 50_000 },
  { type: 'fixed', trancheNominal: 100_000 },
  { type: 'fixed', trancheNominal: 200_000 },
  { type: 'ladder' },
]

export function ownershipId(ownership: InvestmentOwnership): string {
  return ownership.type === 'person'
    ? `person:${ownership.personId}`
    : `joint50:${ownership.personAId}:${ownership.personBId}`
}

export function trancheStrategyId(strategy: RecyclingTrancheStrategy): string {
  return strategy.type === 'fixed'
    ? `fixed:${strategy.trancheNominal}`
    : 'ladder'
}

function supportedOwnerships(
  input: DebtRecyclingComparisonInput,
): InvestmentOwnership[] {
  if (input.relationshipStatus === 'single') {
    return [{ type: 'person', personId: input.people[0]!.personId }]
  }
  if (input.people.length !== 2) {
    throw new RangeError('couple comparisons require exactly two people')
  }
  const [personA, personB] = input.people
  return [
    { type: 'person', personId: personA!.personId },
    { type: 'person', personId: personB!.personId },
    {
      type: 'joint50',
      personAId: personA!.personId,
      personBId: personB!.personId,
    },
  ]
}

function markHighest<T extends { result: { afterTaxStrategyWealthReal: number } }>(
  cases: T[],
): { cases: Array<T & { isTiedHighestOutcome: boolean }>; highest: Array<T & { isTiedHighestOutcome: true }> } {
  const highestIds = new Set(
    identifyHighestOutcomeIds(
      cases.map((scenario, index) => ({
        id: String(index),
        afterTaxStrategyWealthReal:
          scenario.result.afterTaxStrategyWealthReal,
      })),
    ),
  )
  const marked = cases.map((scenario, index) => ({
    ...scenario,
    isTiedHighestOutcome: highestIds.has(String(index)),
  }))
  return {
    cases: marked,
    highest: marked.filter(
      (scenario): scenario is T & { isTiedHighestOutcome: true } =>
        scenario.isTiedHighestOutcome,
    ),
  }
}

export function identifyHighestOutcomeIds(
  cases: readonly { id: string; afterTaxStrategyWealthReal: number }[],
): string[] {
  if (cases.length === 0) return []
  const highestWealth = Math.max(
    ...cases.map((scenario) => scenario.afterTaxStrategyWealthReal),
  )
  return cases
    .filter(
      (scenario) =>
        highestWealth - scenario.afterTaxStrategyWealthReal <=
        STRATEGY_WEALTH_TIE_TOLERANCE_REAL,
    )
    .map((scenario) => scenario.id)
}

function comparisonGroups<T>(
  cases: readonly T[],
  groupId: (scenario: T) => string,
  toEntry: (scenario: T) => ScenarioComparisonEntry,
): ScenarioComparisonGroup[] {
  const grouped = new Map<string, T[]>()
  for (const scenario of cases) {
    const id = groupId(scenario)
    grouped.set(id, [...(grouped.get(id) ?? []), scenario])
  }
  return [...grouped.entries()].map(([id, scenarios]) => {
    const highest = Math.max(
      ...scenarios.map(
        (scenario) => toEntry(scenario).afterTaxStrategyWealthReal,
      ),
    )
    return {
      id,
      entries: scenarios.map((scenario) => {
        const entry = toEntry(scenario)
        const difference = entry.afterTaxStrategyWealthReal - highest
        return {
          ...entry,
          differenceFromHighestOutcomeReal: difference,
          isTiedHighestOutcome:
            Math.abs(difference) <= STRATEGY_WEALTH_TIE_TOLERANCE_REAL,
        }
      }),
    }
  })
}

function directEntry(scenario: DirectInvestScenarioCase): ScenarioComparisonEntry {
  return {
    scenarioId: scenario.id,
    ownership: scenario.ownership,
    realisationStrategy: scenario.realisationStrategy,
    afterTaxStrategyWealthReal: scenario.result.afterTaxStrategyWealthReal,
    differenceFromHighestOutcomeReal: 0,
    isTiedHighestOutcome: false,
  }
}

function debtRecycleEntry(
  scenario: DebtRecycleScenarioCase,
): ScenarioComparisonEntry {
  return {
    scenarioId: scenario.id,
    ownership: scenario.ownership,
    realisationStrategy: scenario.realisationStrategy,
    trancheStrategy: scenario.trancheStrategy,
    afterTaxStrategyWealthReal: scenario.result.afterTaxStrategyWealthReal,
    differenceFromHighestOutcomeReal: 0,
    isTiedHighestOutcome: false,
    recyclingEventCount: scenario.result.recyclingEventCount,
    totalRecycledNominal: scenario.result.totalRecycledNominal,
    firstRecyclingDate: scenario.result.firstRecyclingDate,
    lastRecyclingDate: scenario.result.lastRecyclingDate,
    averageMonthsBetweenRecyclingEvents:
      scenario.result.averageMonthsBetweenRecyclingEvents,
  }
}

export function calculateDebtRecyclingScenarioMatrix(
  input: DebtRecyclingComparisonInput,
  rules: DebtRecyclingComparisonRuleResolver = australianRuleRepository,
): DebtRecyclingScenarioMatrixResult {
  const selected = calculateDebtRecyclingBaselineComparison(input, rules)
  const comparisonDate = selected.comparisonDate
  const monthsToSimulate = selected.offset.monthsSimulated
  const ownerships = supportedOwnerships(input)
  const offsetCache = new Map<string, OffsetScenarioCase>()
  const selectedOffsetKey = `${ownershipId(input.ownership)}|${input.realisationStrategy}`
  offsetCache.set(selectedOffsetKey, {
    id: `offset|${selectedOffsetKey}`,
    ownership: input.ownership,
    realisationStrategy: input.realisationStrategy,
    result: selected.offset,
    isTiedHighestOutcome: false,
  })
  let ownershipIndependentOffsetResult =
    selected.offset.totalInvestmentContributionsNominal === 0
      ? selected.offset
      : undefined
  const directCases: DirectInvestScenarioCase[] = []
  const debtRecycleCases: DebtRecycleScenarioCase[] = []

  const offsetFor = (
    ownership: InvestmentOwnership,
    realisationStrategy: InvestmentRealisationStrategy,
  ): OffsetScenarioCase => {
    const key = `${ownershipId(ownership)}|${realisationStrategy}`
    const cached = offsetCache.get(key)
    if (cached !== undefined) return cached
    const scenarioInput = { ...input, ownership, realisationStrategy }
    const result =
      ownershipIndependentOffsetResult ??
      simulateBaselineScenario(
        scenarioInput,
        'offset',
        comparisonDate,
        monthsToSimulate,
        rules,
      )
    if (result.totalInvestmentContributionsNominal === 0) {
      ownershipIndependentOffsetResult = result
    }
    const scenario: OffsetScenarioCase = {
      id: `offset|${key}`,
      ownership,
      realisationStrategy,
      result,
      isTiedHighestOutcome: false,
    }
    offsetCache.set(key, scenario)
    return scenario
  }

  for (const ownership of ownerships) {
    for (const realisationStrategy of REALISATION_STRATEGIES) {
      const offset = offsetFor(ownership, realisationStrategy)
      const directInput = { ...input, ownership, realisationStrategy }
      const directResult =
        ownershipId(ownership) === ownershipId(input.ownership) &&
        realisationStrategy === input.realisationStrategy
          ? selected.directInvest
          : simulateBaselineScenario(
              directInput,
              'direct_invest',
              comparisonDate,
              monthsToSimulate,
              rules,
            )
      const directId = `direct_invest|${ownershipId(ownership)}|${realisationStrategy}`
      directCases.push({
        id: directId,
        ownership,
        realisationStrategy,
        result: directResult,
        matchedOffsetCaseId: offset.id,
        afterTaxWealthDifferenceVsOffsetReal:
          directResult.afterTaxStrategyWealthReal -
          offset.result.afterTaxStrategyWealthReal,
        isTiedHighestOutcome: false,
      })

      for (const trancheStrategy of TRANCHE_STRATEGIES) {
        const debtInput = {
          ...input,
          debtRecyclingOwnership: ownership,
          realisationStrategy,
          recyclingTrancheStrategy: trancheStrategy,
        }
        const debtResult =
          ownershipId(ownership) ===
            ownershipId(input.debtRecyclingOwnership) &&
          realisationStrategy === input.realisationStrategy &&
          trancheStrategyId(trancheStrategy) ===
            trancheStrategyId(input.recyclingTrancheStrategy)
            ? selected.debtRecycle
            : simulateDebtRecycleScenario(
                debtInput,
                comparisonDate,
                monthsToSimulate,
                rules,
              )
        debtRecycleCases.push({
          id: `debt_recycle|${ownershipId(ownership)}|${realisationStrategy}|${trancheStrategyId(trancheStrategy)}`,
          ownership,
          realisationStrategy,
          trancheStrategy,
          result: debtResult,
          matchedOffsetCaseId: offset.id,
          matchedDirectInvestCaseId: directId,
          afterTaxWealthDifferenceVsOffsetReal:
            debtResult.afterTaxStrategyWealthReal -
            offset.result.afterTaxStrategyWealthReal,
          afterTaxWealthDifferenceVsMatchedDirectInvestReal:
            debtResult.afterTaxStrategyWealthReal -
            directResult.afterTaxStrategyWealthReal,
          isTiedHighestOutcome: false,
        })
      }
    }
  }

  const offsets = markHighest([...offsetCache.values()])
  const directs = markHighest(directCases)
  const debtRecycles = markHighest(debtRecycleCases)
  const bestDirectWealth =
    directs.highest[0]!.result.afterTaxStrategyWealthReal
  const bestOffsetWealth =
    offsets.highest[0]!.result.afterTaxStrategyWealthReal
  const bestDebtRecycleWealth =
    debtRecycles.highest[0]!.result.afterTaxStrategyWealthReal
  const familyHighestOutcomes: HighestFamilyOutcome[] = [
    ...offsets.highest.map((scenario) => ({
      family: 'offset' as const,
      scenarioId: scenario.id,
      afterTaxStrategyWealthReal: scenario.result.afterTaxStrategyWealthReal,
      isTiedHighestOverall: false,
    })),
    ...directs.highest.map((scenario) => ({
      family: 'direct_invest' as const,
      scenarioId: scenario.id,
      afterTaxStrategyWealthReal: scenario.result.afterTaxStrategyWealthReal,
      isTiedHighestOverall: false,
    })),
    ...debtRecycles.highest.map((scenario) => ({
      family: 'debt_recycle' as const,
      scenarioId: scenario.id,
      afterTaxStrategyWealthReal: scenario.result.afterTaxStrategyWealthReal,
      isTiedHighestOverall: false,
    })),
  ]
  const overallHighest = Math.max(
    ...familyHighestOutcomes.map(
      (scenario) => scenario.afterTaxStrategyWealthReal,
    ),
  )
  const markedFamilyOutcomes = familyHighestOutcomes.map((scenario) => ({
    ...scenario,
    isTiedHighestOverall:
      overallHighest - scenario.afterTaxStrategyWealthReal <=
      STRATEGY_WEALTH_TIE_TOLERANCE_REAL,
  }))

  return {
    comparisonDate,
    selected,
    offset: {
      cases: offsets.cases,
      highestOutcomeCases: offsets.highest,
    },
    directInvest: {
      cases: directs.cases,
      highestOutcomeCases: directs.highest,
      ownershipComparisons: comparisonGroups(
        directs.cases,
        (scenario) => `direct_ownership|${scenario.realisationStrategy}`,
        directEntry,
      ),
      realisationComparisons: comparisonGroups(
        directs.cases,
        (scenario) => `direct_realisation|${ownershipId(scenario.ownership)}`,
        directEntry,
      ),
    },
    debtRecycle: {
      cases: debtRecycles.cases,
      highestOutcomeCases: debtRecycles.highest,
      ownershipComparisons: comparisonGroups(
        debtRecycles.cases,
        (scenario) =>
          `debt_ownership|${scenario.realisationStrategy}|${trancheStrategyId(scenario.trancheStrategy)}`,
        debtRecycleEntry,
      ),
      realisationComparisons: comparisonGroups(
        debtRecycles.cases,
        (scenario) =>
          `debt_realisation|${ownershipId(scenario.ownership)}|${trancheStrategyId(scenario.trancheStrategy)}`,
        debtRecycleEntry,
      ),
      trancheComparisons: comparisonGroups(
        debtRecycles.cases,
        (scenario) =>
          `debt_tranche|${ownershipId(scenario.ownership)}|${scenario.realisationStrategy}`,
        debtRecycleEntry,
      ),
      highestOutcomeDifferenceVsBestDirectInvestReal:
        debtRecycles.highest[0]!.result.afterTaxStrategyWealthReal -
        bestDirectWealth,
    },
    overall: {
      familyHighestOutcomes: markedFamilyOutcomes,
      highestProjectedOutcomes: markedFamilyOutcomes.filter(
        (scenario) => scenario.isTiedHighestOverall,
      ),
      bestDirectInvestDifferenceVsBestOffsetReal:
        bestDirectWealth - bestOffsetWealth,
      bestDebtRecycleDifferenceVsBestOffsetReal:
        bestDebtRecycleWealth - bestOffsetWealth,
      bestDebtRecycleDifferenceVsBestDirectInvestReal:
        bestDebtRecycleWealth - bestDirectWealth,
    },
  }
}
