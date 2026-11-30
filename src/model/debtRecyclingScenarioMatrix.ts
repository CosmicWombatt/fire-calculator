import { australianRuleRepository } from '../rules/repository'
import { buildVersionsUsed, summariseResolution } from '../rules/ruleSetSummary'
import type { DebtRecycleScenarioCase, DebtRecyclingComparisonInput, DebtRecyclingScenarioMatrixResult, DebtRecyclingStrategyWealthSeries, DirectInvestScenarioCase, HighestFamilyOutcome, InvestmentOwnership, OffsetScenarioCase, RecyclingTrancheStrategy, ScenarioComparisonEntry, ScenarioComparisonGroup } from '../types/debtRecycling'
import type { ISODate } from '../types/inputs'
import { assessRuleCurrency } from './assessRuleCurrency'
import { addCalendarMonths, getProjectionStartMonth, lastDayOfMonth } from './dates'
import { calculateDebtRecyclingBaselineComparison, simulateBaselineScenario, simulateDebtRecycleScenario, type DebtRecyclingComparisonRuleResolver } from './debtRecyclingComparison'
import { MODEL_VERSION } from './modelVersion'

export { buildDebtRecyclingYears } from './debtRecyclingYears'
export type { DebtRecyclingYearFlows, DebtRecyclingYearRow } from '../types/debtRecycling'

export const STRATEGY_WEALTH_TIE_TOLERANCE_REAL = 0.005
export const DEBT_RECYCLING_APPROACHES: readonly RecyclingTrancheStrategy[] = [
  { type: 'fixed', trancheNominal: 25_000 }, { type: 'fixed', trancheNominal: 50_000 },
  { type: 'fixed', trancheNominal: 100_000 }, { type: 'fixed', trancheNominal: 200_000 }, { type: 'ladder' },
]
export const ownershipId = (value: InvestmentOwnership): string => value.type === 'person' ? `person:${value.personId}` : `joint50:${value.personAId}:${value.personBId}`
export const trancheStrategyId = (value: RecyclingTrancheStrategy): string => value.type === 'fixed' ? `fixed:${value.trancheNominal}` : 'ladder'

function ownerships(input: DebtRecyclingComparisonInput): InvestmentOwnership[] {
  if (input.relationshipStatus === 'single') return [{ type: 'person', personId: input.people[0]!.personId }]
  if (input.people.length !== 2) throw new RangeError('couple comparisons require exactly two people')
  return [{ type: 'person', personId: input.people[0]!.personId }, { type: 'person', personId: input.people[1]!.personId }, { type: 'joint50', personAId: input.people[0]!.personId, personBId: input.people[1]!.personId }]
}
export function identifyHighestOutcomeIds(cases: readonly { id: string; afterTaxStrategyWealthReal: number }[]): string[] {
  if (cases.length === 0) return []
  const highest = Math.max(...cases.map((item) => item.afterTaxStrategyWealthReal))
  return cases.filter((item) => highest - item.afterTaxStrategyWealthReal <= STRATEGY_WEALTH_TIE_TOLERANCE_REAL).map((item) => item.id)
}
function markHighest<T extends { id: string; result: { afterTaxStrategyWealthReal: number } }>(cases: T[]) {
  const ids = new Set(identifyHighestOutcomeIds(cases.map((item) => ({ id: item.id, afterTaxStrategyWealthReal: item.result.afterTaxStrategyWealthReal }))))
  const marked = cases.map((item) => ({ ...item, isTiedHighestOutcome: ids.has(item.id) }))
  return { cases: marked, highest: marked.filter((item) => item.isTiedHighestOutcome) }
}
function comparisonGroups<T>(cases: readonly T[], id: (item: T) => string, entry: (item: T) => ScenarioComparisonEntry): ScenarioComparisonGroup[] {
  const grouped = new Map<string, T[]>()
  for (const item of cases) grouped.set(id(item), [...(grouped.get(id(item)) ?? []), item])
  return [...grouped].map(([groupId, items]) => {
    const entries = items.map(entry); const highest = Math.max(...entries.map((item) => item.afterTaxStrategyWealthReal))
    return { id: groupId, entries: entries.map((item) => ({ ...item, differenceFromHighestOutcomeReal: item.afterTaxStrategyWealthReal - highest, isTiedHighestOutcome: highest - item.afterTaxStrategyWealthReal <= STRATEGY_WEALTH_TIE_TOLERANCE_REAL })) }
  })
}
const directEntry = (item: DirectInvestScenarioCase): ScenarioComparisonEntry => ({ scenarioId: item.id, directOwnership: item.directOwnership, afterTaxStrategyWealthReal: item.result.afterTaxStrategyWealthReal, differenceFromHighestOutcomeReal: 0, isTiedHighestOutcome: false })
const debtEntry = (item: DebtRecycleScenarioCase): ScenarioComparisonEntry => ({ scenarioId: item.id, directOwnership: item.directOwnership, debtRecyclingOwnership: item.debtRecyclingOwnership, trancheStrategy: item.trancheStrategy, afterTaxStrategyWealthReal: item.result.afterTaxStrategyWealthReal, differenceFromHighestOutcomeReal: 0, isTiedHighestOutcome: false, recyclingEventCount: item.result.recyclingEventCount, totalRecycledNominal: item.result.totalRecycledNominal, firstRecyclingDate: item.result.firstRecyclingDate, lastRecyclingDate: item.result.lastRecyclingDate, averageMonthsBetweenRecyclingEvents: item.result.averageMonthsBetweenRecyclingEvents, loanSplitsRequired: item.result.loanSplitsRequired, maximumInvestmentLoanSplits: item.result.maximumInvestmentLoanSplits })

function buildRuleSetSummary(
  asOfDate: ISODate,
  comparisonDate: ISODate,
  monthsSimulated: number,
  rules: DebtRecyclingComparisonRuleResolver,
): DebtRecyclingScenarioMatrixResult['ruleSetSummary'] {
  const startMonth = getProjectionStartMonth(asOfDate)
  const months = Array.from({ length: monthsSimulated + 1 }, (_, index) => {
    const month = addCalendarMonths(startMonth, index)
    return { month, resolveAt: lastDayOfMonth(month) }
  })
  const endDate = lastDayOfMonth(comparisonDate)
  const resolveTax = rules.resolveTax ?? australianRuleRepository.resolveTax
  const resolveMedicare = rules.resolveMedicare ?? australianRuleRepository.resolveMedicare
  return {
    asOf: {
      tax: summariseResolution(resolveTax(asOfDate)),
      medicare: summariseResolution(resolveMedicare(asOfDate)),
    },
    projectionEnd: {
      tax: summariseResolution(resolveTax(endDate)),
      medicare: summariseResolution(resolveMedicare(endDate)),
    },
    versionsUsed: {
      tax: buildVersionsUsed(months, resolveTax),
      medicare: buildVersionsUsed(months, resolveMedicare),
    },
  }
}

export function calculateDebtRecyclingScenarioMatrix(input: DebtRecyclingComparisonInput, rules: DebtRecyclingComparisonRuleResolver = australianRuleRepository): DebtRecyclingScenarioMatrixResult {
  const selected = calculateDebtRecyclingBaselineComparison(input, rules)
  const supported = ownerships(input); const date = selected.comparisonDate; const months = selected.offset.monthsSimulated
  const offsetCases: OffsetScenarioCase[] = []; const directCases: DirectInvestScenarioCase[] = []; const debtCases: DebtRecycleScenarioCase[] = []
  const unselectedOptions = { recordYearlyFlows: false }
  for (const directOwnership of supported) {
    const scenarioInput = { ...input, ownership: directOwnership }
    const selectedDirect = ownershipId(directOwnership) === ownershipId(input.ownership)
    const offsetResult = selectedDirect ? selected.offset : simulateBaselineScenario(scenarioInput, 'offset', date, months, rules, unselectedOptions)
    const directResult = selectedDirect ? selected.directInvest : simulateBaselineScenario(scenarioInput, 'direct_invest', date, months, rules, unselectedOptions)
    const offsetId = `offset|direct:${ownershipId(directOwnership)}`; const directId = `direct_invest|direct:${ownershipId(directOwnership)}`
    offsetCases.push({ id: offsetId, directOwnership, result: offsetResult, isTiedHighestOutcome: false })
    directCases.push({ id: directId, directOwnership, result: directResult, matchedOffsetCaseId: offsetId, afterTaxWealthDifferenceVsOffsetReal: directResult.afterTaxStrategyWealthReal - offsetResult.afterTaxStrategyWealthReal, isTiedHighestOutcome: false })
    for (const debtRecyclingOwnership of supported) for (const trancheStrategy of DEBT_RECYCLING_APPROACHES) {
      const isSelected = selectedDirect && ownershipId(debtRecyclingOwnership) === ownershipId(input.debtRecyclingOwnership) && trancheStrategyId(trancheStrategy) === trancheStrategyId(input.recyclingTrancheStrategy)
      const result = isSelected ? selected.debtRecycle : simulateDebtRecycleScenario({ ...scenarioInput, debtRecyclingOwnership, recyclingTrancheStrategy: trancheStrategy }, date, months, rules, unselectedOptions)
      debtCases.push({ id: `debt_recycle|direct:${ownershipId(directOwnership)}|recycled:${ownershipId(debtRecyclingOwnership)}|${trancheStrategyId(trancheStrategy)}`, directOwnership, debtRecyclingOwnership, trancheStrategy, result, matchedOffsetCaseId: offsetId, matchedDirectInvestCaseId: directId, afterTaxWealthDifferenceVsOffsetReal: result.afterTaxStrategyWealthReal - offsetResult.afterTaxStrategyWealthReal, afterTaxWealthDifferenceVsMatchedDirectInvestReal: result.afterTaxStrategyWealthReal - directResult.afterTaxStrategyWealthReal, isTiedHighestOutcome: false })
    }
  }
  const offsets = markHighest(offsetCases); const directs = markHighest(directCases); const debts = markHighest(debtCases)
  const bestOffset = offsets.highest[0]!.result.afterTaxStrategyWealthReal; const bestDirect = directs.highest[0]!.result.afterTaxStrategyWealthReal; const bestDebt = debts.highest[0]!.result.afterTaxStrategyWealthReal
  const family: HighestFamilyOutcome[] = [...offsets.highest.map((item) => ({ family: 'offset' as const, scenarioId: item.id, afterTaxStrategyWealthReal: item.result.afterTaxStrategyWealthReal, isTiedHighestOverall: false })), ...directs.highest.map((item) => ({ family: 'direct_invest' as const, scenarioId: item.id, afterTaxStrategyWealthReal: item.result.afterTaxStrategyWealthReal, isTiedHighestOverall: false })), ...debts.highest.map((item) => ({ family: 'debt_recycle' as const, scenarioId: item.id, afterTaxStrategyWealthReal: item.result.afterTaxStrategyWealthReal, isTiedHighestOverall: false }))]
  const highest = Math.max(...family.map((item) => item.afterTaxStrategyWealthReal)); const markedFamily = family.map((item) => ({ ...item, isTiedHighestOverall: highest - item.afterTaxStrategyWealthReal <= STRATEGY_WEALTH_TIE_TOLERANCE_REAL }))
  const selectedWealthSeries: DebtRecyclingStrategyWealthSeries[] = [
    { strategyId: 'offset', label: 'Offset', snapshots: selected.offset.wealthSnapshots },
    { strategyId: 'direct_invest', label: 'Invest directly', snapshots: selected.directInvest.wealthSnapshots },
    { strategyId: `debt_recycle:${trancheStrategyId(input.recyclingTrancheStrategy)}`, label: 'Debt recycle', snapshots: selected.debtRecycle.wealthSnapshots },
  ]
  return {
    modelVersion: MODEL_VERSION,
    asOfDate: input.asOfDate,
    ruleSetSummary: buildRuleSetSummary(input.asOfDate, date, months, rules),
    ruleCurrency: assessRuleCurrency(input.asOfDate),
    comparisonDate: date, selected, selectedWealthSeries, offset: { cases: offsets.cases, highestOutcomeCases: offsets.highest }, directInvest: { cases: directs.cases, highestOutcomeCases: directs.highest, ownershipComparisons: comparisonGroups(directs.cases, () => 'direct_ownership', directEntry) }, debtRecycle: { cases: debts.cases, highestOutcomeCases: debts.highest, directOwnershipComparisons: comparisonGroups(debts.cases, (item) => `dr_direct_ownership|recycled:${ownershipId(item.debtRecyclingOwnership)}|${trancheStrategyId(item.trancheStrategy)}`, debtEntry), debtRecyclingOwnershipComparisons: comparisonGroups(debts.cases, (item) => `dr_recycled_ownership|direct:${ownershipId(item.directOwnership)}|${trancheStrategyId(item.trancheStrategy)}`, debtEntry), trancheComparisons: comparisonGroups(debts.cases, (item) => `debt_tranche|direct:${ownershipId(item.directOwnership)}|recycled:${ownershipId(item.debtRecyclingOwnership)}`, debtEntry), highestOutcomeDifferenceVsBestDirectInvestReal: bestDebt - bestDirect }, overall: { familyHighestOutcomes: markedFamily, highestProjectedOutcomes: markedFamily.filter((item) => item.isTiedHighestOverall), bestDirectInvestDifferenceVsBestOffsetReal: bestDirect - bestOffset, bestDebtRecycleDifferenceVsBestOffsetReal: bestDebt - bestOffset, bestDebtRecycleDifferenceVsBestDirectInvestReal: bestDebt - bestDirect },
  }
}
