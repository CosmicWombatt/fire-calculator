import { createHash } from 'node:crypto'

import { beforeAll, expect, it, vi } from 'vitest'

import { buildProjectionExport, calculateFirePlan } from '../../src/engine'
import { exampleInputs } from '../../src/features/calculator/exampleInputs'
import { buildFireProjectionCsv, buildFireScenarioSummary, fireExportFileName } from '../../src/features/calculator/fireExport'
import * as fireResultView from '../../src/features/calculator/fireResultView'

let result: ReturnType<typeof calculateFirePlan>

beforeAll(() => {
  result = calculateFirePlan(exampleInputs)
})

it('preserves the example CSV byte for byte', () => {
  const csv = buildFireProjectionCsv(result, exampleInputs)
  expect(createHash('sha256').update(csv).digest('hex'))
    .toBe('09d9a2b86ef7d4fd309558e0732aac985cdee4d7b418a3216ae5051f9ece5b9d')
})

it('writes the nominal projection in the specified column order and CSV format', () => {
  const csv = buildFireProjectionCsv(result, exampleInputs)
  const [header, first, ...remaining] = csv.split('\r\n')
  const columns = header!.split(',')
  expect(columns.slice(0, 19)).toEqual([
    'Month', 'Retired', "Today's-dollar factor", 'You: age', 'Partner: age',
    'You: gross employment income', 'You: income tax', 'You: Medicare levy',
    'You: net employment income', 'You: contributions', 'You: contributions tax', 'You: Division 293 tax',
    'Partner: gross employment income', 'Partner: income tax', 'Partner: Medicare levy',
    'Partner: net employment income', 'Partner: contributions', 'Partner: contributions tax', 'Partner: Division 293 tax',
  ])
  expect(columns.slice(19, 21)).toEqual([
    'You: Investments outside super: opening', 'You: Investments outside super: investment return',
  ])
  expect(columns.slice(-9)).toEqual([
    'Household: employment income', 'Household: tax', 'Household: investment tax in retirement',
    'Household: living expenses', 'Household: mortgage', 'Household: Age Pension',
    'Household: total household spending', 'Household: withdrawn from investments and super', 'Household: unfunded',
  ])
  const firstRow = buildProjectionExport(result)[0]!
  expect(first!.split(',').slice(0, 4)).toEqual([
    firstRow.month.slice(0, 7), 'no', firstRow.todayDollarFactor.toFixed(10),
    String(Math.floor(firstRow.people.you!.exactAge)),
  ])
  expect(remaining.length + 2).toBe(buildProjectionExport(result).length + 1)
  expect(csv.replaceAll('\r\n', '')).not.toMatch(/[\r\n]/)
  expect(csv.charCodeAt(0)).not.toBe(0xfeff)
  expect(csv.endsWith('\r\n')).toBe(false)
})

it('quotes a heading containing commas and quotes and uses projection person order', () => {
  const labels: { personLabel: (id: string, index: number) => string } = fireResultView
  const personLabel = vi.spyOn(labels, 'personLabel').mockImplementation((id) =>
    id === 'you' ? 'A, "B"' : 'Partner')
  try {
    const month = result.projection[0]!
    const reversed = { ...result, projection: [{ ...month, people: [...month.people].reverse() }] }
    const csv = buildFireProjectionCsv(reversed, exampleInputs)
    expect(csv).toMatch(/^Month,Retired,Today's-dollar factor,Partner: age,"A, ""B"": age",/)
  } finally {
    personLabel.mockRestore()
  }
})

it('rounds cents half away from zero and includes tiny non-zero ledger lines', () => {
  const month = result.projection[0]!
  const csv = buildFireProjectionCsv({
    ...result,
    projection: [{
      ...month,
      ledger: {
        ...month.ledger,
        privateDebt: {
          openingNominal: 1234567.891,
          flowsNominal: { interest: 1.005, repayment: -2.5, recycled: -0.004, reclassified: 0 },
          closingNominal: 1234566.392,
        },
        deductibleDebt: { openingNominal: 0, flowsNominal: { interest: 0 }, closingNominal: 0 },
      },
    }],
  }, exampleInputs)
  const [header, row] = csv.split('\r\n').map((line) => line.split(','))
  const start = header!.indexOf('Mortgage: private debt: opening')
  expect(header!.slice(start, start + 5)).toEqual([
    'Mortgage: private debt: opening', 'Mortgage: private debt: interest charged',
    'Mortgage: private debt: repayments', 'Mortgage: private debt: converted to deductible',
    'Mortgage: private debt: closing',
  ])
  expect(header!.join(',')).not.toMatch(/Converted from deductible|Mortgage: deductible debt/i)
  expect(row!.slice(start, start + 5)).toEqual(['1234567.89', '1.01', '-2.50', '0.00', '1234566.39'])
})

it('writes a reproducible summary with the versioned rule values, engine inputs and headline results', () => {
  const csv = buildFireProjectionCsv(result, exampleInputs)
  const json = buildFireScenarioSummary(result, exampleInputs)
  expect(buildFireProjectionCsv(result, exampleInputs)).toBe(csv)
  expect(buildFireScenarioSummary(result, exampleInputs)).toBe(json)
  expect(json.endsWith('\n')).toBe(false)

  const summary = JSON.parse(json)
  expect(Object.keys(summary)).toEqual([
    'format', 'formatVersion', 'calculator', 'modelVersion', 'asOfDate', 'ruleVersions', 'inputs', 'results',
  ])
  expect(summary).toEqual({
    format: 'ocker-calcs-scenario-summary',
    formatVersion: 1,
    calculator: 'fire',
    modelVersion: result.modelVersion,
    asOfDate: result.asOfDate,
    ruleVersions: result.ruleSetSummary.versionsUsed,
    inputs: exampleInputs,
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
  })
})

it('names the downloads with only fixed text, the as-of date and calculator version', () => {
  expect(fireExportFileName('csv', result)).toBe('ocker-calcs-fire-projection-2026-08-01-v2026.12.0.csv')
  expect(fireExportFileName('summary', result)).toBe('ocker-calcs-fire-summary-2026-08-01-v2026.12.0.json')
})
