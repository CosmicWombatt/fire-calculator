import { addCalendarMonths } from '../../model/dates'
import { buildDebtRecyclingYears } from '../../model/debtRecyclingScenarioMatrix'
import type { DebtRecyclingStrategyWealthSeries, DebtRecyclingYearRow } from '../../types/debtRecycling'
import { formatWholeDollars } from '../displayMoney'

const month = new Intl.DateTimeFormat('en-AU', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
})

export function formatMonth(date: string): string {
  const [year, monthNumber] = date.split('-').map(Number)
  return month.format(new Date(Date.UTC(year!, monthNumber! - 1, 1)))
}

export function trancheLabel(value: { type: 'fixed'; trancheNominal: number } | { type: 'ladder' }): string {
  return value.type === 'ladder' ? 'Stepped' : `$${value.trancheNominal / 1_000}k splits`
}

export function strategyLabel(series: DebtRecyclingStrategyWealthSeries): string {
  return series.strategyId === 'offset' ? 'Prioritise offset' : series.label
}

export function isDebtRecycle(series: DebtRecyclingStrategyWealthSeries): boolean {
  return series.strategyId.startsWith('debt_recycle:')
}

type YearColumn = { label: string; value: (row: DebtRecyclingYearRow) => number }

export const wealthColumns: YearColumn[] = [
  { label: 'Opening wealth', value: (row) => row.openingAfterTaxWealth },
  { label: 'Cash put in', value: (row) => row.flows.cashPutIn },
  { label: 'Investment return before tax', value: (row) => row.flows.investmentReturnBeforeTax },
  { label: 'Investment income tax', value: (row) => row.flows.investmentIncomeTax },
  { label: 'Interest tax benefit', value: (row) => row.flows.deductibleInterestTaxBenefit },
  { label: 'Interest charged', value: (row) => row.flows.interestCharged },
  { label: 'CGT on sales', value: (row) => row.flows.realisedCgt },
  { label: 'Change in estimated CGT on investments still held', value: (row) => row.flows.changeInEmbeddedCgt },
]

export const closingWealthColumn: YearColumn = { label: 'Closing wealth', value: (row) => row.closing.afterTaxWealth }

export const cashOffsetColumn: YearColumn = { label: 'Cash in offset', value: (row) => row.closing.cashOffset }
export const recyclingCashColumn: YearColumn = { ...cashOffsetColumn, label: 'Recycling cash' }

export const investmentBalanceColumns: YearColumn[] = [
  { label: 'Investments', value: (row) => row.closing.investmentMarketValue },
  { label: 'Estimated CGT on investments still held', value: (row) => row.closing.embeddedCgt },
]

export const mortgageColumn: YearColumn = { label: 'Mortgage', value: (row) => row.closing.privateDebt }
export const privateDebtColumn: YearColumn = { ...mortgageColumn, label: 'Private debt' }
export const deductibleDebtColumn: YearColumn = { label: 'Deductible debt', value: (row) => row.closing.deductibleDebt }

export function buildDebtRecyclingYearsView(series: readonly DebtRecyclingStrategyWealthSeries[]) {
  return series.map((strategy) => {
    const rows = buildDebtRecyclingYears(strategy, 'today')
    const recycling = isDebtRecycle(strategy)
    const columns = [
      ...wealthColumns,
      { label: 'Inflation adjustment', value: (row: DebtRecyclingYearRow) => row.inflationAdjustment },
      closingWealthColumn,
      recycling ? recyclingCashColumn : cashOffsetColumn,
      ...investmentBalanceColumns,
      ...(recycling ? [privateDebtColumn, deductibleDebtColumn] : [mortgageColumn]),
    ].filter(({ value }) => rows.some((row) => value(row) !== 0))

    return {
      caption: strategyLabel(strategy),
      columns: columns.map(({ label }) => label),
      rows: rows.map((row) => ({
        // The anniversary is the first day after the year's last simulated month.
        year: `Year to ${formatMonth(addCalendarMonths(row.periodEnd, -1))}`,
        cells: columns.map(({ value }) => formatWholeDollars(value(row))),
      })),
    }
  })
}
