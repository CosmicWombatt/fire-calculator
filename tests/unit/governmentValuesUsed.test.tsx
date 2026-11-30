import { renderToStaticMarkup } from 'react-dom/server'
import { beforeAll, describe, expect, it } from 'vitest'

import { calculateFirePlan } from '../../src/engine'
import { exampleInputs } from '../../src/features/calculator/exampleInputs'
import { GovernmentValuesUsed } from '../../src/features/calculator/GovernmentValuesUsed'
import { buildGovernmentValuesView } from '../../src/features/calculator/governmentValuesView'
import { DebtRecyclingResults } from '../../src/features/debt-recycling/DebtRecyclingPage'
import { debtRecyclingInputFromDraft, defaultDebtRecyclingDraft } from '../../src/features/debt-recycling/debtRecyclingDraft'
import { calculateDebtRecyclingScenarioMatrix } from '../../src/model/debtRecyclingScenarioMatrix'

function family(markup: string, label: string): string {
  return markup.split(`<h3>${label}</h3>`)[1]?.split('</section>')[0] ?? ''
}

function row(...cells: string[]): string {
  return `<tr>${cells.map((cell) => `<td>${cell}</td>`).join('')}</tr>`
}

function labelledRow(label: string, ...cells: string[]): string {
  return `<tr><th scope="row">${label}</th>${cells.map((cell) => `<td>${cell}</td>`).join('')}</tr>`
}

describe('Government values used', () => {
  let markup: string

  beforeAll(() => {
    const result = calculateFirePlan(exampleInputs)
    markup = renderToStaticMarkup(<GovernmentValuesUsed summary={result.ruleSetSummary} />)
  }, 15_000)

  it('shows both tax versions and collapses the later version’s values', () => {
    const tax = family(markup, 'Income tax')
    const [asOf, later] = tax.split('<details><summary>Show values</summary>') as [string, string]
    expect(tax.match(/>Source<\/a>/g)).toHaveLength(2)
    expect(asOf).toContain('<a href="https://www.ato.gov.au/tax-rates-and-codes/tax-rates-australian-residents" target="_blank" rel="noopener noreferrer">Source</a> Australian Taxation Office — Australian resident tax rates')
    for (const line of ['1 Jul 2026 to 30 Jun 2027', 'Source checked 18 Aug 2026', 'Used from Aug 2026 to Jun 2027',
      'Taxable income over', 'Tax on income up to that amount', 'Rate above that amount']) {
      expect(asOf).toContain(line)
    }
    expect(asOf).toContain(row('$0.00', '$0.00', '0%'))
    expect(asOf).toContain(row('$18,200.00', '$0.00', '15%'))
    expect(asOf).toContain(row('$45,000.00', '$4,020.00', '30%'))
    expect(asOf).toContain(row('$135,000.00', '$31,020.00', '37%'))
    expect(asOf).toContain(row('$190,000.00', '$51,370.00', '45%'))
    expect(asOf).toContain(labelledRow('Maximum', '$700.00 a year'))
    expect(asOf).toContain(labelledRow('Full offset up to', '$37,500.00 a year'))
    expect(asOf).toContain(labelledRow('First taper ends', '$45,000.00 a year'))
    expect(asOf).toContain(labelledRow('First taper rate', '5%'))
    expect(asOf).toContain(labelledRow('Second taper ends', '$66,667.00 a year'))
    expect(asOf).toContain(labelledRow('Second taper rate', '1.5%'))
    expect(asOf).toContain('<dt>Working Australians Tax Offset (WATO)</dt><dd>Up to $250.00 a year (not in effect)</dd>')
    expect(asOf).toContain('<dt>Standard work-expense deduction</dt><dd>Up to $1,000.00 a year</dd>')
    expect(asOf).toContain('<dt>Minimum tax rate on capital gains</dt><dd>30%</dd>')
    for (const line of ['1 Jul 2027 to 30 Jun 2028', 'Source checked 24 Nov 2026', 'Used from Jul 2027 to Apr 2082']) {
      expect(asOf).toContain(line)
    }
    expect(later.split('</details>')[0]).toContain('<dt>Working Australians Tax Offset (WATO)</dt><dd>Up to $250.00 a year</dd>')
    expect(later.split('</details>')[0]).toContain(row('$18,200.00', '$0.00', '14%'))
  })

  it('shows Medicare rates and yearly thresholds', () => {
    const medicare = family(markup, 'Medicare levy')
    expect(medicare.match(/>Source<\/a>/g)).toHaveLength(1)
    expect(medicare).toContain('Used from Aug 2026 to Apr 2082')
    for (const value of ['2%', '10%', '$28,011.00 a year', '$35,013.00 a year', '$47,238.00 a year']) {
      expect(medicare).toContain(`<dd>${value}</dd>`)
    }
  })

  it('shows super rates, caps and access ages', () => {
    const superRules = family(markup, 'Super rules')
    for (const value of ['12%', '$32,500.00 a year', '$270,830.00 a year', '15%', '$250,000.00 a year',
      '$2,100,000.00', '$3,000,000.00', '10%', '65 years']) {
      expect(superRules).toContain(`<dd>${value}</dd>`)
    }
    for (const [year, age] of [[1964, 60], [1963, 59], [1962, 58], [1961, 57], [1960, 56]]) {
      expect(superRules).toContain(labelledRow(`Born on or after 1 Jul ${year}`, `${age} years`))
    }
    expect(superRules).toContain(labelledRow('Born before 1 Jul 1960', '55 years'))
  })

  it('shows the as-of Age Pension values and the later fortnightly rates', () => {
    const pension = family(markup, 'Age Pension')
    const [asOf, later] = pension.split('<details><summary>Show values</summary>') as [string, string]
    expect(pension.match(/>Source<\/a>/g)).toHaveLength(2)
    for (const line of ['1 Jul 2026 to 19 Sep 2026', 'Used from Aug 2026 to Sep 2026',
      '20 Sep 2026 to 30 Jun 2027', 'Used from Oct 2026 to Apr 2082']) {
      expect(asOf).toContain(line)
    }
    for (const value of ['67 years', '1.25%', '3.25%']) expect(asOf).toContain(`<dd>${value}</dd>`)
    expect(asOf).toContain(labelledRow('Single', '$66,800.00'))
    expect(asOf).toContain(labelledRow('Couple combined', '$110,600.00'))
    expect(asOf).toContain(labelledRow('Single', '$226.00 a fortnight'))
    expect(asOf).toContain(labelledRow('Couple combined', '$396.00 a fortnight'))
    expect(asOf).toContain('<dt>Income taper for each age-eligible partner in a couple</dt><dd>$0.25 for each $1 over the income free area</dd>')
    expect(asOf).toContain(labelledRow('Homeowner', '$333,000.00', '$499,000.00'))
    expect(asOf).toContain(labelledRow('Not a homeowner', '$600,000.00', '$766,000.00'))
    expect(asOf).toContain('<dt>Assets taper for each age-eligible partner in a couple</dt><dd>$1.50 a fortnight for each $1,000 over the threshold</dd>')
    expect(asOf).toContain(labelledRow('Single', '$1,200.90 a fortnight'))
    expect(asOf).toContain(labelledRow('Couple, each', '$905.20 a fortnight'))
    expect(later.split('</details>')[0]).toContain(labelledRow('Single', '$1,237.70 a fortnight'))
    expect(later).toContain('<dd>1.75%</dd>')
  })

  it('shows only tax and Medicare in Debt Recycling Details, with every version formatted', () => {
    const submission = debtRecyclingInputFromDraft(defaultDebtRecyclingDraft, '2026-08-01')
    expect.assert(submission.valid)
    const result = calculateDebtRecyclingScenarioMatrix(submission.input)
    const view = buildGovernmentValuesView(result.ruleSetSummary)
    for (const [familyIndex, versions] of Object.values(result.ruleSetSummary.versionsUsed).entries()) {
      expect(view.families[familyIndex]?.versions).toHaveLength(versions.length)
      for (const [versionIndex, version] of versions.entries()) {
        const values = view.families[familyIndex]!.versions[versionIndex]!.values
        expect(values).toHaveLength(Object.keys(version.values).length)
        for (const { label } of values) expect(label).not.toBe('Other government value')
      }
    }
    const html = renderToStaticMarkup(
      <DebtRecyclingResults result={{ ...result, asOfDate: '2026-08-20', modelVersion: '2026.11.0' }} input={submission.input} phase="current" announcement="Results updated." onOpenChecks={() => undefined} />,
    )
    expect(html).toMatch(/Projected after-tax wealth in today&#x27;s dollars\. Today&#x27;s dollars are future amounts converted back to today&#x27;s value using your Inflation assumption\.<\/p><p[^>]*>As at <strong>20 Aug 2026<\/strong> · Calculator version <strong>2026.11.0<\/strong>/)
    const details = html.split('<details class="dr-details">')[1]!
    expect(details).toMatch(/Compare loan split strategies.*Government values used.*Assumptions and limitations/)
    expect(details.match(/<h3>(Income tax|Medicare levy|Super rules|Age Pension)<\/h3>/g)).toEqual([
      '<h3>Income tax</h3>', '<h3>Medicare levy</h3>',
    ])
    expect(details.match(/target="_blank" rel="noopener noreferrer">Source<\/a>/g)).toHaveLength(
      result.ruleSetSummary.versionsUsed.tax.length + result.ruleSetSummary.versionsUsed.medicare.length,
    )
    expect(details.replaceAll('&#x27;', "'")).toContain(
      `<p><strong>These assumptions are fixed and can't be changed in the calculator:</strong></p><ul>` +
      `<li><strong>Estimated CGT</strong> on investments still held assumes they are sold after employment income has stopped.</li>` +
      `<li><strong>Loan split sizes</strong> are $25k, $50k, $100k and $200k for the fixed strategies, and $25k, $50k, $100k, $200k, $400k and so on for Stepped.</li>` +
      `<li><strong>Loan splits</strong> all have the same interest rate and the same maturity date.</li>` +
      `<li><strong>Fees:</strong> no lender, split, brokerage, refinance or account fees.</li>` +
      `<li><strong>Borrowing:</strong> no borrowing other than the recycled home loan.</li>` +
      `<li><strong>Taxable income:</strong> each person's entered taxable income is the same every year, and all of it is treated as labour income for the Working Australians Tax Offset (WATO).</li>` +
      `<li><strong>Returns and interest:</strong> the same investment return, income share, franking and interest rate every month.</li>` +
      `<li><strong>Compared at:</strong> the first 12-month anniversary on or after the scheduled mortgage payoff.</li>` +
      `</ul>` +
      `</section>`,
    )
    expect(details).not.toContain('Inflation proxy')
    expect(details).not.toContain('residentRates')
  })
})
