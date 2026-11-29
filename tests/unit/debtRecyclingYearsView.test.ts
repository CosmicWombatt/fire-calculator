import { expect, it } from 'vitest'

import { debtRecyclingInputFromDraft, defaultDebtRecyclingDraft } from '../../src/features/debt-recycling/debtRecyclingDraft'
import { buildDebtRecyclingYearsView } from '../../src/features/debt-recycling/debtRecyclingYearsView'
import { formatWholeDollars } from '../../src/features/displayMoney'
import { buildDebtRecyclingYears, calculateDebtRecyclingScenarioMatrix } from '../../src/model/debtRecyclingScenarioMatrix'

it('shows each selected strategy with its engine rows and applicable columns in today’s dollars', () => {
  const submission = debtRecyclingInputFromDraft(defaultDebtRecyclingDraft, '2027-03-15')
  if (!submission.valid) throw new Error('Expected a valid default draft')
  const result = calculateDebtRecyclingScenarioMatrix(submission.input)
  const tables = buildDebtRecyclingYearsView(result.selectedWealthSeries)

  expect(tables.map(({ caption }) => caption)).toEqual(['Prioritise offset', 'Invest directly', 'Debt recycle'])
  expect(tables[0]!.columns).toContain('Cash in offset')
  expect(tables[0]!.columns).toContain('Mortgage')
  expect(tables[2]!.columns.slice(-5)).toEqual([
    'Recycling cash', 'Investments', 'Estimated CGT on investments still held', 'Private debt', 'Deductible debt',
  ])
  for (const [index, table] of tables.entries()) {
    const rows = buildDebtRecyclingYears(result.selectedWealthSeries[index]!, 'today')
    expect(table.rows).toHaveLength(rows.length)
    expect(table.rows[0]!.year).toBe('Year to March 2028')
    expect(table.columns).toContain('Inflation adjustment')
    expect(table.columns).not.toContain('CGT on sales')
    expect(table.rows.map(({ cells }) => cells)).toEqual(rows.map((row) => {
      const values = {
        'Opening wealth': row.openingAfterTaxWealth,
        'Cash put in': row.flows.cashPutIn,
        'Investment return before tax': row.flows.investmentReturnBeforeTax,
        'Investment income tax': row.flows.investmentIncomeTax,
        'Interest tax benefit': row.flows.deductibleInterestTaxBenefit,
        'Interest charged': row.flows.interestCharged,
        'CGT on sales': row.flows.realisedCgt,
        'Change in estimated CGT on investments still held': row.flows.changeInEmbeddedCgt,
        'Inflation adjustment': row.inflationAdjustment,
        'Closing wealth': row.closing.afterTaxWealth,
        'Cash in offset': row.closing.cashOffset,
        'Recycling cash': row.closing.cashOffset,
        Investments: row.closing.investmentMarketValue,
        'Estimated CGT on investments still held': row.closing.embeddedCgt,
        Mortgage: row.closing.privateDebt,
        'Private debt': row.closing.privateDebt,
        'Deductible debt': row.closing.deductibleDebt,
      }
      return table.columns.map((column) => formatWholeDollars(values[column as keyof typeof values]))
    }))
  }
})
