import type { LedgerAccountYear, ProjectionYear } from '../../model/projectionYears'
import type { LedgerFlow } from '../../types/projection'
import { formatWholeDollars } from '../displayMoney'
import { personLabel } from './fireResultView'

interface YearHeading {
  year: string
  ages: string
  markers: string[]
}

export interface ProjectionTable {
  caption: string
  columnGroups?: { label: string; columns: string[] }[]
  columns: string[]
  rows: (YearHeading & { cells: string[] })[]
}

const monthFormatter = new Intl.DateTimeFormat('en-AU', {
  month: 'short', year: 'numeric', timeZone: 'UTC',
})

function formatMonth(date: string): string {
  return monthFormatter.format(new Date(date)).replace(/^Sept /, 'Sep ')
}

const personIncomeColumns = [
  ['grossEmploymentIncome', 'Gross employment income'],
  ['incomeTax', 'Income tax'],
  ['medicareLevy', 'Medicare levy'],
  ['division293Tax', 'Division 293 tax'],
  ['netEmploymentIncome', 'Net employment income'],
] as const

const householdIncomeColumns = [
  ['agePension', 'Age Pension'],
  ['nonSuperOrdinaryInvestmentTax', 'Investment tax in retirement'],
] as const

const spendingColumns = [
  ['expenses', 'Living expenses'],
  ['mortgagePayments', 'Mortgage'],
  ['householdSpending', 'Total household spending'],
  ['retirementPortfolioWithdrawals', 'Withdrawn from investments and super'],
  ['unfundedCashFlow', 'Unfunded'],
] as const

// Keep the same order as LedgerFlow.
const flowLabels = {
  investmentReturn: 'Investment return',
  surplusInvested: 'Savings invested',
  excessOffsetReleased: 'Released from offset',
  investmentTax: 'Investment tax or refund',
  soldForSpending: 'Sold to fund spending',
  soldForMortgagePayoff: 'Sold to pay off mortgage',
  soldForReserve: 'Moved to retirement cash reserve',
  contributions: 'Contributions',
  contributionsTax: 'Contributions tax',
  division293: 'Division 293 tax paid from super',
  withdrawnForSpending: 'Withdrawn for spending',
  withdrawnForMortgagePayoff: 'Withdrawn to pay off mortgage',
  withdrawnForTax: 'Withdrawn to pay tax',
  phaseTransfer: 'Moved to retirement phase',
  surplusRetained: 'Savings kept in offset',
  released: 'Released to investments',
  usedForMortgagePayoff: 'Used to pay off mortgage',
  carved: 'Set aside from investments',
  interest: 'Interest charged',
  repayment: 'Repayments',
  recycled: 'Converted to deductible',
  reclassified: 'Converted from deductible',
  paidOffFromOffset: 'Paid off from offset',
  paidOffFromAssets: 'Paid off from investments and super',
} satisfies Record<LedgerFlow, string>

export function buildProjectionByYearView(years: readonly ProjectionYear[], peopleInOrder: readonly { id: string }[]) {
  const people = peopleInOrder.map(({ id }, index) => ({ id, label: personLabel(id, index) }))
  const headings: YearHeading[] = years.map((row) => {
    const { financialYearEnding, firstMonth, lastMonth, partial, retiredFromMonth, firstUnfundedMonth } = row
    const financialYear = `${financialYearEnding - 1}–${String(financialYearEnding).slice(-2)}`
    const months = []
    if (partial && firstMonth.slice(5, 7) !== '07') months.push(`from ${formatMonth(firstMonth)}`)
    if (partial && lastMonth.slice(5, 7) !== '06') months.push(`to ${formatMonth(lastMonth)}`)
    const markers = []
    if (retiredFromMonth) markers.push(`Estimated retirement: ${formatMonth(retiredFromMonth)}`)
    if (firstUnfundedMonth) markers.push(`First unfunded month: ${formatMonth(firstUnfundedMonth)}`)
    return {
      year: months.length ? `${financialYear} (${months.join(' ')})` : financialYear,
      ages: people.map(({ id, label }) =>
        `${people.length === 1 ? 'Age' : label} ${Math.floor(row.exactAgeAtEndByPerson[id]!)}`).join(' · '),
      markers,
    }
  })
  const tables: ProjectionTable[] = [
    {
      caption: 'Income and tax',
      columnGroups: people.map(({ label }) => ({ label, columns: personIncomeColumns.map(([, title]) => title) })),
      columns: householdIncomeColumns.map(([, label]) => label),
      rows: years.map((row, index) => ({
        ...headings[index]!,
        cells: [
          ...people.flatMap(({ id }) => personIncomeColumns.map(([key]) => row.people[id]![key])),
          ...householdIncomeColumns.map(([key]) => row.household[key]),
        ].map(formatWholeDollars),
      })),
    },
    {
      caption: 'Spending',
      columns: spendingColumns.map(([, label]) => label),
      rows: years.map((row, index) => ({
        ...headings[index]!,
        cells: spendingColumns.map(([key]) => formatWholeDollars(row.household[key])),
      })),
    },
  ]

  const accountYears = years.map(({ accounts }) => accounts)
  const showInflation = years[0]?.basis === 'today'

  function addBalanceTable(caption: string, accounts: LedgerAccountYear[], labels: Partial<Record<LedgerFlow, string>> = {}) {
    const flows = (Object.keys(flowLabels) as LedgerFlow[]).filter((flow) =>
      accounts.some((account) => (account.flows[flow] ?? 0) !== 0))
    if (!flows.length && !accounts.some(({ opening, closing }) => opening !== 0 || closing !== 0)) return

    tables.push({
      caption,
      columns: ['Opening', ...flows.map((flow) => labels[flow] ?? flowLabels[flow]),
        ...(showInflation ? ['Inflation adjustment'] : []), 'Closing'],
      rows: accounts.map((account, index) => ({
        ...headings[index]!,
        cells: [
          account.opening, ...flows.map((flow) => account.flows[flow] ?? 0),
          ...(showInflation ? [account.inflationAdjustment] : []), account.closing,
        ].map(formatWholeDollars),
      })),
    })
  }

  for (const { id, label } of people) {
    addBalanceTable(`${label}: Investments outside super`, accountYears.map((accounts) => accounts.nonSuperByPerson[id]!))
    addBalanceTable(`${label}: Super (accumulation)`, accountYears.map((accounts) => accounts.superAccumulationByPerson[id]!))
    addBalanceTable(`${label}: Super (retirement phase)`, accountYears.map((accounts) => accounts.superRetirementByPerson[id]!),
      { phaseTransfer: 'Moved from accumulation' })
  }
  addBalanceTable('Emergency cash kept aside', accountYears.map(({ emergencyFund }) => emergencyFund))
  addBalanceTable('Excess offset', accountYears.map(({ mortgageExcessOffset }) => mortgageExcessOffset))
  addBalanceTable('Retirement cash reserve', accountYears.map(({ retirementCashReserve }) => retirementCashReserve))
  addBalanceTable('Mortgage: private debt', accountYears.map(({ privateDebt }) => privateDebt))
  addBalanceTable('Mortgage: deductible debt', accountYears.map(({ deductibleDebt }) => deductibleDebt),
    { recycled: 'Converted from private', reclassified: 'Converted back to private' })

  return {
    tables,
    unfundedHelp: years.some(({ firstUnfundedMonth }) => firstUnfundedMonth !== null)
      ? "From this month, the projection can't fund every cost. Later rows assume the shortfall stays unpaid."
      : null,
  }
}
