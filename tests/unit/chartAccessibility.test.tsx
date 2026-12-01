import { renderToStaticMarkup } from 'react-dom/server'
import { beforeAll, describe, expect, it } from 'vitest'
import { calculateFirePlan } from '../../src/engine'
import { exampleInputs } from '../../src/features/calculator/exampleInputs'
import { SecondaryFireResults } from '../../src/features/calculator/SecondaryFireResults'
import { DebtRecyclingResults } from '../../src/features/debt-recycling/DebtRecyclingPage'
import { debtRecyclingInputFromDraft, defaultDebtRecyclingDraft } from '../../src/features/debt-recycling/debtRecyclingDraft'
import { presentValueSentence, relianceStatement } from '../helpers/estimateCopy'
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
  let overdueHtml: string

  beforeAll(() => {
    const submission = debtRecyclingInputFromDraft(defaultDebtRecyclingDraft, '2026-08-01')
    expect.assert(submission.valid)
    const { input } = submission
    const result = calculateDebtRecyclingScenarioMatrix(input)
    function render(lastConfirmedRefresh: string, overdue: boolean) {
      const ruleCurrency = { ...result.ruleCurrency, lastConfirmedRefresh, overdue }
      return renderToStaticMarkup(
        <DebtRecyclingResults result={{ ...result, ruleCurrency }} input={input} phase="current" announcement="Results updated." onOpenChecks={() => undefined} />,
      ).replaceAll('&#x27;', "'")
    }
    html = render('2026-11-25', false)
    overdueHtml = render('2027-03-01', true)
  })

  it('shows the reliance statement without the FIRE present-value sentence', () => {
    expect(html).toMatch(/<h3[^>]*>About these estimates<\/h3>/)
    expect(html).toContain(relianceStatement('25 November 2026'))
    expect(html).not.toContain(presentValueSentence)
    expect(html).not.toContain('Government rules may be out of date')
  })

  it('stacks the live status directly after the as-at line inside the Results metadata', () => {
    const header = html.match(/<header class="dr-results__header">(.*?)<\/header>/)?.[1]
    expect(header).toMatch(/<div class="result-meta"><p>As at <strong>.*?<\/strong> · Calculator version <strong>.*?<\/strong><\/p><p class="calculation-status"[^>]*role="status" aria-live="polite" aria-atomic="true">.*?Results up to date.*?<\/p><\/div>/)
  })

  it('renders the cards, caveat, comparison date, chart, estimates and Details in order', () => {
    expect(html.match(/class="(?:dr-outcome-grid|dr-highest-caveat|dr-comparison-date|dr-wealth-chart result-chart|about-estimates|dr-details)"/g)).toEqual([
      'class="dr-outcome-grid"',
      'class="dr-highest-caveat"',
      'class="dr-comparison-date"',
      'class="dr-wealth-chart result-chart"',
      'class="about-estimates"',
      'class="dr-details"',
    ])
  })

  it('renders Details and its nested disclosures without custom chevrons', () => {
    for (const label of ['Details', 'Compare loan split strategies', 'Year by year', 'Government values used']) {
      expect(html).toContain(`<summary>${label}</summary>`)
    }
    expect(html).not.toContain('dr-disclosure-chevron')
  })

  it('shows the result refresh date in the Debt Recycling reliance statement and overdue notice', () => {
    expect(overdueHtml).toContain(relianceStatement('1 March 2027'))
    expect(overdueHtml).toContain('Government rules may be out of date')
    expect(overdueHtml).toContain('The government rules were last checked on 1 March 2027. Tax or Medicare rules may have changed since then, so these results may not match the rules now in force.')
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
