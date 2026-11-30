import { renderToStaticMarkup } from 'react-dom/server'
import { beforeAll, describe, expect, it } from 'vitest'
import { calculateFirePlan } from '../../src/engine'
import { exampleInputs } from '../../src/features/calculator/exampleInputs'
import { SecondaryFireResults } from '../../src/features/calculator/SecondaryFireResults'
import { DebtRecyclingResults } from '../../src/features/debt-recycling/DebtRecyclingPage'
import { debtRecyclingInputFromDraft, defaultDebtRecyclingDraft } from '../../src/features/debt-recycling/debtRecyclingDraft'
import { calculateDebtRecyclingScenarioMatrix } from '../../src/model/debtRecyclingScenarioMatrix'

function expectSilentReadout(chart: string): void {
  const output = chart.match(/<output\b[^>]*><strong>([^<]+)<\/strong>/)
  expect.assert(output)
  const slider = chart.match(/<input\b[^>]*type="range"[^>]*>/)?.[0]
  expect.soft(slider).toContain(`aria-valuetext="${output[1]}"`)
  expect.soft(output[0]).toContain('aria-live="off"')
}

it('names the FIRE retirement charts and gives their silent readouts the slider date', () => {
  const html = renderToStaticMarkup(<SecondaryFireResults result={calculateFirePlan(exampleInputs)} />)
  const charts = html.match(/<section class="result-chart"[^>]*>.*?<\/section>/g)
  expect.assert(charts)
  expect(charts).toHaveLength(2)
  for (const chart of charts) {
    const title = chart.match(/<h3 id="([^"]+)">Retirement (?:assets|funding)<\/h3>/)
    expect.assert(title)
    expect.soft(chart.match(/<svg\b[^>]*role="img"[^>]*>/)?.[0]).toContain(`aria-labelledby="${title[1]}"`)
    expectSilentReadout(chart)
  }
}, 15_000)

describe('Debt Recycling results accessibility', () => {
  let html: string

  beforeAll(() => {
    const submission = debtRecyclingInputFromDraft(defaultDebtRecyclingDraft, '2026-08-01')
    expect.assert(submission.valid)
    const result = calculateDebtRecyclingScenarioMatrix(submission.input)
    html = renderToStaticMarkup(
      <DebtRecyclingResults result={result} input={submission.input} phase="current" announcement="Results updated." onOpenChecks={() => undefined} />,
    )
  })

  it('gives the wealth chart slider the date shown in the silent readout', () => {
    const chart = html.match(/<section class="dr-wealth-chart result-chart"[^>]*>.*?<\/section>/)?.[0]
    expect.assert(chart)
    expectSilentReadout(chart)
  })

  it('provides a caption, column scopes and a named focusable region for the loan-split table', () => {
    const table = html.match(/(<div class="dr-split-table-wrap"[^>]*>)<table>(.*?)<\/table>/)
    expect.assert(table)
    expect.soft(table[1]).toContain('role="region"')
    expect.soft(table[1]).toContain('tabindex="0"')
    expect.soft(table[1]).toContain('aria-label="Compare loan split strategies"')
    expect.soft(table[2]).toMatch(/<caption\b[^>]*>Compare loan split strategies<\/caption>/)
    const headers = table[2]!.match(/<thead>(.*?)<\/thead>/)?.[1]?.match(/<th\b[^>]*>/g)
    expect.assert(headers)
    expect(headers).toHaveLength(3)
    for (const header of headers) expect.soft(header).toContain('scope="col"')
  })
})
