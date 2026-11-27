import { buildDebtRecyclingYears, ownershipId, trancheStrategyId } from '../../model/debtRecyclingScenarioMatrix'
import type { DebtRecyclingComparisonInput, DebtRecyclingScenarioMatrixResult, DebtRecyclingYearRow } from '../../types/debtRecycling'
import { cents, csvRows } from '../csv'
import {
  cashOffsetColumn,
  closingWealthColumn,
  deductibleDebtColumn,
  investmentBalanceColumns,
  isDebtRecycle,
  mortgageColumn,
  privateDebtColumn,
  recyclingCashColumn,
  strategyLabel,
  trancheLabel,
  wealthColumns,
} from './debtRecyclingYearsView'

export type DebtRecyclingExportKind = 'csv' | 'summary'

export function selectedDebtRecyclingCases(result: DebtRecyclingScenarioMatrixResult, input: DebtRecyclingComparisonInput) {
  const direct = result.directInvest.cases.find((item) => ownershipId(item.directOwnership) === ownershipId(input.ownership))!
  const debtRecycle = result.debtRecycle.cases.find((item) =>
    ownershipId(item.directOwnership) === ownershipId(input.ownership) &&
    ownershipId(item.debtRecyclingOwnership) === ownershipId(input.debtRecyclingOwnership) &&
    trancheStrategyId(item.trancheStrategy) === trancheStrategyId(input.recyclingTrancheStrategy))!
  const offset = result.offset.cases.find((item) => item.id === debtRecycle.matchedOffsetCaseId)!
  return { offset, direct, debtRecycle }
}

const yearlyCsvColumns = [
  ...wealthColumns,
  closingWealthColumn,
  { ...cashOffsetColumn, appliesTo: 'baseline' },
  { ...recyclingCashColumn, appliesTo: 'recycling' },
  ...investmentBalanceColumns,
  { ...mortgageColumn, appliesTo: 'baseline' },
  { ...privateDebtColumn, appliesTo: 'recycling' },
  { ...deductibleDebtColumn, appliesTo: 'recycling' },
  { label: 'Investment purchases', value: (row: DebtRecyclingYearRow) => row.flows.investmentPurchases },
  { label: 'Deductible interest', value: (row: DebtRecyclingYearRow) => row.flows.deductibleInterest },
  { label: 'Franking credits', value: (row: DebtRecyclingYearRow) => row.flows.frankingCredits },
]

export function buildDebtRecyclingYearlyCsv(
  result: DebtRecyclingScenarioMatrixResult,
  input: DebtRecyclingComparisonInput,
): string {
  const header = [
    'Strategy', 'Period start', 'Period end', ...yearlyCsvColumns.map(({ label }) => label),
    "Today's-dollar factor at period end",
  ]
  const rows = result.selectedWealthSeries.flatMap((series) => {
    const recycling = isDebtRecycle(series)
    const family = recycling ? 'recycling' : 'baseline'
    const label = strategyLabel(series)
    const strategy = recycling ? `${label} (${trancheLabel(input.recyclingTrancheStrategy)})` : label

    return buildDebtRecyclingYears(series, 'future').map((row) => [
      strategy,
      row.periodStart,
      row.periodEnd,
      ...yearlyCsvColumns.map((column) =>
        !('appliesTo' in column) || column.appliesTo === family ? cents(column.value(row)) : ''),
      row.todayDollarFactorAtPeriodEnd.toFixed(10),
    ])
  })
  return csvRows([header, ...rows])
}

export function buildDebtRecyclingScenarioSummary(
  result: DebtRecyclingScenarioMatrixResult,
  input: DebtRecyclingComparisonInput,
): string {
  const { offset, direct, debtRecycle } = selectedDebtRecyclingCases(result, input)
  function headline(
    { afterTaxStrategyWealthNominal, afterTaxStrategyWealthReal }: typeof offset.result | typeof debtRecycle.result,
    afterTaxWealthDifferenceVsOffsetReal: number,
  ) {
    return { afterTaxStrategyWealthNominal, afterTaxStrategyWealthReal, afterTaxWealthDifferenceVsOffsetReal }
  }

  return JSON.stringify({
    format: 'ocker-calcs-scenario-summary',
    formatVersion: 1,
    calculator: 'debt_recycling',
    modelVersion: result.modelVersion,
    asOfDate: result.asOfDate,
    ruleVersions: result.ruleSetSummary.versionsUsed,
    inputs: input,
    results: {
      comparisonDate: result.comparisonDate,
      trancheStrategy: debtRecycle.trancheStrategy,
      offset: headline(offset.result, 0),
      directInvest: headline(direct.result, direct.afterTaxWealthDifferenceVsOffsetReal),
      debtRecycle: headline(debtRecycle.result, debtRecycle.afterTaxWealthDifferenceVsOffsetReal),
    },
  }, null, 2)
}

export function debtRecyclingExportFileName(
  kind: DebtRecyclingExportKind,
  { asOfDate, modelVersion }: DebtRecyclingScenarioMatrixResult,
): string {
  const [name, extension] = kind === 'csv' ? ['yearly', 'csv'] : ['summary', 'json']
  return `ocker-calcs-debt-recycling-${name}-${asOfDate}-v${modelVersion}.${extension}`
}
