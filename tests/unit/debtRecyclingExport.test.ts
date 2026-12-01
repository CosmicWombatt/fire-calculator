import { beforeAll, expect, it } from 'vitest'

import { debtRecyclingInputFromDraft, defaultDebtRecyclingDraft } from '../../src/features/debt-recycling/debtRecyclingDraft'
import { buildDebtRecyclingScenarioSummary, buildDebtRecyclingYearlyCsv, debtRecyclingExportFileName } from '../../src/features/debt-recycling/debtRecyclingExport'
import { buildDebtRecyclingYears, calculateDebtRecyclingScenarioMatrix } from '../../src/model/debtRecyclingScenarioMatrix'
import type { DebtRecyclingComparisonInput, DebtRecyclingScenarioMatrixResult } from '../../src/types/debtRecycling'

let input: DebtRecyclingComparisonInput
let result: DebtRecyclingScenarioMatrixResult

beforeAll(() => {
  const submission = debtRecyclingInputFromDraft(defaultDebtRecyclingDraft, '2027-03-15')
  if (!submission.valid) throw new Error('Expected a valid default draft')
  input = submission.input
  result = calculateDebtRecyclingScenarioMatrix(input)
})

it('groups future-dollar rows in card and period order and writes reproducible RFC 4180 CSV', () => {
  const csv = buildDebtRecyclingYearlyCsv(result, input)
  const [header, ...rows] = csv.split('\r\n')
  const columns = header!.split(',')
  expect(columns).toEqual([
    'Strategy', 'Period start', 'Period end',
    'Opening wealth', 'Cash put in', 'Investment return before tax', 'Investment income tax',
    'Interest tax benefit', 'Interest charged', 'CGT on sales', 'Change in estimated CGT on investments still held',
    'Closing wealth', 'Cash in offset', 'Recycling cash', 'Investments', 'Estimated CGT on investments still held',
    'Mortgage', 'Private debt', 'Deductible debt',
    'Investment purchases', 'Deductible interest', 'Franking credits', "Today's-dollar factor at period end",
  ])
  const labels = ['Prioritise offset', 'Invest directly', 'Debt recycle ($50k splits)']
  expect(rows.map((row) => row.split(',').slice(0, 4))).toEqual(result.selectedWealthSeries.flatMap((series, index) =>
    buildDebtRecyclingYears(series, 'future').map((row) => [
      labels[index], row.periodStart, row.periodEnd, row.openingAfterTaxWealth.toFixed(2),
    ]),
  ))
  expect(rows[0]!.split(',').at(-1))
    .toBe(buildDebtRecyclingYears(result.selectedWealthSeries[0]!, 'future')[0]!.todayDollarFactorAtPeriodEnd.toFixed(10))
  const recyclingIndex = result.selectedWealthSeries[0]!.snapshots.length + result.selectedWealthSeries[1]!.snapshots.length - 2
  const offsetRow = rows[0]!.split(',')
  const recyclingRow = rows[recyclingIndex]!.split(',')
  expect(offsetRow.slice(12, 19)).toEqual([
    expect.stringMatching(/^\d+\.\d{2}$/), '', expect.any(String), expect.any(String),
    expect.stringMatching(/^\d+\.\d{2}$/), '', '',
  ])
  expect(recyclingRow.slice(12, 19)).toEqual([
    '', expect.stringMatching(/^\d+\.\d{2}$/), expect.any(String), expect.any(String),
    '', expect.stringMatching(/^\d+\.\d{2}$/), expect.stringMatching(/^\d+\.\d{2}$/),
  ])
  expect(csv.replaceAll('\r\n', '')).not.toMatch(/[\r\n]/)
  expect(csv.charCodeAt(0)).not.toBe(0xfeff)
  expect(csv.endsWith('\r\n')).toBe(false)
  expect(buildDebtRecyclingYearlyCsv(result, input)).toBe(csv)
})

it('escapes CSV fields and rounds cents as in FIRE exports', () => {
  const direct = result.selectedWealthSeries[1]!
  const [opening, closing] = direct.snapshots
  const csv = buildDebtRecyclingYearlyCsv({
    ...result,
    selectedWealthSeries: [{
      ...direct,
      label: 'A, "B"',
      snapshots: [
        { ...opening!, afterTaxWealthNominal: -0.004 },
        { ...closing!, flowsNominal: { ...closing!.flowsNominal!, cashPutIn: 1234567.895, investmentReturnBeforeTax: -1.005 } },
      ],
    }],
  }, input)
  expect(csv.split('\r\n')[1]).toContain('"A, ""B""",2027-04-01,2028-04-01,0.00,1234567.90,-1.01,')
})

it('writes the reproducible scenario summary with engine inputs and unrounded selected results', () => {
  const json = buildDebtRecyclingScenarioSummary(result, input)
  expect(buildDebtRecyclingScenarioSummary(result, input)).toBe(json)
  const summary = JSON.parse(json)
  expect(json).toBe(JSON.stringify(summary, null, 2))
  expect(Object.keys(summary)).toEqual([
    'format', 'formatVersion', 'calculator', 'modelVersion', 'asOfDate', 'ruleVersions', 'inputs', 'results',
  ])
  const { offset, directInvest, debtRecycle } = result.selected
  const wealth = ({ afterTaxStrategyWealthNominal, afterTaxStrategyWealthReal }: typeof offset | typeof debtRecycle) =>
    ({ afterTaxStrategyWealthNominal, afterTaxStrategyWealthReal })

  expect(summary).toEqual({
    format: 'ocker-calcs-scenario-summary',
    formatVersion: 1,
    calculator: 'debt_recycling',
    modelVersion: result.modelVersion,
    asOfDate: result.asOfDate,
    ruleVersions: result.ruleSetSummary.versionsUsed,
    inputs: input,
    results: {
      comparisonDate: result.comparisonDate,
      trancheStrategy: input.recyclingTrancheStrategy,
      offset: { ...wealth(offset), afterTaxWealthDifferenceVsOffsetReal: 0 },
      directInvest: {
        ...wealth(directInvest),
        afterTaxWealthDifferenceVsOffsetReal: directInvest.afterTaxStrategyWealthReal - offset.afterTaxStrategyWealthReal,
      },
      debtRecycle: {
        ...wealth(debtRecycle),
        afterTaxWealthDifferenceVsOffsetReal: debtRecycle.afterTaxStrategyWealthReal - offset.afterTaxStrategyWealthReal,
      },
    },
  })
  expect(Object.keys(summary.results)).toEqual(['comparisonDate', 'trancheStrategy', 'offset', 'directInvest', 'debtRecycle'])
  expect(Object.keys(summary.ruleVersions)).toEqual(['tax', 'medicare'])
})

it('names the files with the as-of date and model version', () => {
  expect(debtRecyclingExportFileName('csv', result)).toBe('ocker-calcs-debt-recycling-yearly-2027-03-15-v2026.12.1.csv')
  expect(debtRecyclingExportFileName('summary', result)).toBe('ocker-calcs-debt-recycling-summary-2027-03-15-v2026.12.1.json')
})
