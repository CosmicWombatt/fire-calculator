import { buildProjectionExport, type FireInputs, type FireResult } from '../../engine'
import type { ProjectionExportRow } from '../../model/projectionYears'
import type { LedgerAccountMonth, LedgerFlow } from '../../types/projection'
import { personLabel } from './fireResultView'
import {
  balanceLabels,
  householdBalanceAccounts,
  householdIncomeColumns,
  ledgerFlowLabel,
  ledgerFlows,
  personBalanceAccounts,
  personIncomeLabels,
  spendingColumns,
} from './projectionByYearView'

export type FireExportKind = 'csv' | 'summary'

type CsvColumn = { label: string; cell: (row: ProjectionExportRow) => string }

const centsFormatter = new Intl.NumberFormat('en-US', {
  useGrouping: false,
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

function cents(value: number): string {
  // Intl rounds decimal ties away from zero.
  const formatted = centsFormatter.format(value)
  return formatted === '-0.00' ? '0.00' : formatted
}

function csvField(value: string): string {
  return /[,"\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value
}

function afterPrefix(label: string): string {
  // Keep the existing proper names (Medicare, Division 293, Age Pension).
  return /^(?:Medicare|Division 293|Age Pension)\b/.test(label)
    ? label
    : label.charAt(0).toLowerCase() + label.slice(1)
}

const personCashColumns = [
  ['grossEmploymentIncome', personIncomeLabels.grossEmploymentIncome],
  ['incomeTax', personIncomeLabels.incomeTax],
  ['medicareLevy', personIncomeLabels.medicareLevy],
  ['netEmploymentIncome', personIncomeLabels.netEmploymentIncome],
  ['grossConcessionalContributions', ledgerFlowLabel('contributions')],
  ['contributionsTax', ledgerFlowLabel('contributionsTax')],
  ['division293Tax', personIncomeLabels.division293Tax],
] as const

const [agePensionColumn, investmentTaxColumn] = householdIncomeColumns
const [livingExpensesColumn, mortgageColumn, ...retirementSpendingColumns] = spendingColumns
const householdCashColumns = [
  ['employmentIncome', 'Employment income'],
  ['tax', 'Tax'],
  investmentTaxColumn,
  livingExpensesColumn,
  mortgageColumn,
  agePensionColumn,
  ...retirementSpendingColumns,
] as const

export function buildFireProjectionCsv(result: FireResult, _inputs: FireInputs): string {
  const rows = buildProjectionExport(result)
  const people = result.projection[0]?.people ?? []
  const columns: CsvColumn[] = [
    { label: 'Month', cell: ({ month }) => month.slice(0, 7) },
    { label: 'Retired', cell: ({ hasRetired }) => hasRetired ? 'yes' : 'no' },
    { label: "Today's-dollar factor", cell: ({ todayDollarFactor }) => todayDollarFactor.toFixed(10) },
  ]

  const labelledPeople = people.map(({ id }, index) => ({ id, label: personLabel(id, index) }))
  for (const { id, label } of labelledPeople) {
    columns.push({ label: `${label}: age`, cell: (row) => String(Math.floor(row.people[id]!.exactAge)) })
  }
  for (const { id, label } of labelledPeople) {
    for (const [key, title] of personCashColumns) {
      columns.push({ label: `${label}: ${afterPrefix(title)}`, cell: (row) => cents(row.people[id]![key]) })
    }
  }

  function addAccount(
    label: string,
    account: (row: ProjectionExportRow) => LedgerAccountMonth,
    labels?: Partial<Record<LedgerFlow, string>>,
  ) {
    const accounts = rows.map(account)
    const flows = ledgerFlows.filter((flow) => accounts.some(({ flowsNominal }) => (flowsNominal[flow] ?? 0) !== 0))
    if (!flows.length && !accounts.some(({ openingNominal, closingNominal }) => openingNominal !== 0 || closingNominal !== 0)) return

    columns.push({
      label: `${label}: ${afterPrefix(balanceLabels.opening)}`,
      cell: (row) => cents(account(row).openingNominal),
    })
    for (const flow of flows) {
      columns.push({
        label: `${label}: ${afterPrefix(ledgerFlowLabel(flow, labels))}`,
        cell: (row) => cents(account(row).flowsNominal[flow] ?? 0),
      })
    }
    columns.push({
      label: `${label}: ${afterPrefix(balanceLabels.closing)}`,
      cell: (row) => cents(account(row).closingNominal),
    })
  }

  for (const { id, label: person } of labelledPeople) {
    for (const { key, label, labels } of personBalanceAccounts) {
      addAccount(`${person}: ${label}`, ({ ledger }) => ledger[key][id]!, labels)
    }
  }
  for (const { key, label, labels } of householdBalanceAccounts) {
    addAccount(label, ({ ledger }) => ledger[key], labels)
  }
  for (const [key, title] of householdCashColumns) {
    columns.push({ label: `Household: ${afterPrefix(title)}`, cell: (row) => cents(row.household[key]) })
  }

  return [
    columns.map(({ label }) => csvField(label)).join(','),
    ...rows.map((row) => columns.map(({ cell }) => csvField(cell(row))).join(',')),
  ].join('\r\n')
}

export function buildFireScenarioSummary(result: FireResult, inputs: FireInputs): string {
  return JSON.stringify({
    format: 'ocker-calcs-scenario-summary',
    formatVersion: 1,
    calculator: 'fire',
    modelVersion: result.modelVersion,
    asOfDate: result.asOfDate,
    ruleVersions: result.ruleSetSummary.versionsUsed,
    inputs,
    results: {
      financialIndependenceDate: result.financialIndependenceDate,
      strategyReadyDate: result.strategyReadyDate,
      fireDate: result.fireDate,
      fireAgeByPerson: result.fireAgeByPerson,
      fireNumberTodayReal: result.fireNumberTodayReal,
      capitalRequirementAtFire: result.capitalRequirementAtFire,
      projectedEndingBalanceAtFireReal: result.projectedEndingBalanceAtFireReal,
      firstUnfundedMonthInProjection: result.firstUnfundedMonthInProjection,
    },
  }, null, 2)
}

export function fireExportFileName(kind: FireExportKind, { asOfDate, modelVersion }: FireResult): string {
  const [name, extension] = kind === 'csv' ? ['projection', 'csv'] : ['summary', 'json']
  return `ocker-calcs-fire-${name}-${asOfDate}-v${modelVersion}.${extension}`
}
