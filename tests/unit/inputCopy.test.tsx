import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { AssumptionsSection } from '../../src/features/calculator/AssumptionsSection'
import { ExpensesSection } from '../../src/features/calculator/ExpensesSection'
import { PeopleSection } from '../../src/features/calculator/PeopleSection'
import { YourPlanSection } from '../../src/features/calculator/YourPlanSection'
import { exampleInputs } from '../../src/features/calculator/exampleInputs'
import { householdDraftFromInputs } from '../../src/features/calculator/householdDraft'

function sectionProps() {
  return { draft: householdDraftFromInputs(exampleInputs), onChange: () => undefined, validationErrors: [] }
}

function renderPeople(debtRecyclingEnabled: boolean) {
  const props = sectionProps()
  props.draft.yourHome = 'ownWithMortgage'
  props.draft.mortgage!.debtRecyclingEnabled = debtRecyclingEnabled
  return renderToStaticMarkup(<PeopleSection {...props} />).replaceAll('&#x27;', "'")
}

describe('FIRE input copy', () => {
  it('shows the current super balance helper', () => {
    expect(renderPeople(false)).toContain(">Your current total balance across this person's super accounts.</p>")
  })

  it('shows the salary helper', () => {
    expect(renderPeople(false)).toContain('>Gross annual salary before tax, excluding employer super.</p>')
  })

  it('shows the deductions label, primary helper and native disclosure', () => {
    const html = renderPeople(false)
    expect(html).toContain('>Expected tax deductions per year</label>')
    expect(html).toContain('>Expected total deductions for the year. The statutory minimum is applied where eligible.</p>')
    expect(html).toMatch(/<details[^>]*><summary>About deductions<\/summary><p>Enter your expected total deductible expenses\. From 2026–27 the calculation applies the available minimum work deduction where eligible\. If your expected total is higher, enter that total\.<\/p><\/details>/)
    expect(html).not.toContain('Expected deductible expenses per year')
    expect(html).not.toContain('Enter your expected total deductible expenses. Do not enter tax withheld. The applicable minimum deduction is used where eligible.')
  })

  it('shows the debt-recycling deductions help only when debt recycling is modelled', () => {
    const help = 'Do not include mortgage interest here when the calculator is modelling that debt-recycling deduction separately.'
    const enabled = renderPeople(true)
    const disabled = renderPeople(false)
    for (const person of [0, 1]) {
      const fieldId = `person-${person}-tax-deductions`
      const helpId = `${fieldId}-interest-help`
      expect(enabled).toContain(`id="${helpId}">${help}</p>`)
      const input = new RegExp(`<input[^>]*id="${fieldId}"[^>]*>`)
      expect(enabled.match(input)?.[0].match(/aria-describedby="([^"]+)"/)?.[1].split(' ')).toContain(helpId)
      expect(disabled.match(input)?.[0]).not.toContain(helpId)
    }
    expect(disabled).not.toContain(help)
    expect(enabled).not.toContain('Enter your expected total deductible expenses. Do not include mortgage interest here because the calculator models that debt-recycling deduction separately.')
  })

  it('shows the employer super override label and helper', () => {
    const html = renderPeople(false)
    expect(html).toContain('>Employer super rate, if different</label>')
    expect(html).toContain('>Leave blank to use the legislated super guarantee rate.</p>')
    expect(html).not.toContain('>Employer super rate</label>')
    expect(html).not.toContain('Leave blank to use the legislated Super Guarantee rate.')
  })

  it('shows the inflation applied helper', () => {
    const props = sectionProps()
    props.draft.expenses[0].inflationBehaviour = 'custom'
    const html = renderToStaticMarkup(<ExpensesSection {...props} />)
    expect(html).toContain('>100% follows inflation fully; 50% grows at about half the inflation rate.</p>')
    expect(html).not.toContain('100% follows inflation fully; 50% applies half of the inflation assumption.')
  })

  it('shows the spending in retirement helper', () => {
    const html = renderToStaticMarkup(<ExpensesSection {...sectionProps()} />)
    expect(html).toContain('>100% keeps this expense as it was before retirement; 80% models 20% less in retirement.</p>')
    expect(html).not.toContain('100% keeps this expense unchanged in real terms; 80% models 20% less in retirement.')
  })

  it('labels the ending balance Amount to leave at the end', () => {
    const html = renderToStaticMarkup(<AssumptionsSection {...sectionProps()} />)
    expect(html).toContain('>Amount to leave at the end</label>')
    expect(html).not.toContain('Target balance at the end of the plan')
  })

  it('keeps income share and its derived context inside the closed Advanced disclosure before franking', () => {
    const html = renderToStaticMarkup(<AssumptionsSection {...sectionProps()} />)
    const advanced = html.match(/<details([^>]*)><summary>Advanced<\/summary>(.*?)<\/details>/)
    expect(advanced?.[1]).toBeDefined()
    expect(advanced?.[1]).not.toMatch(/\bopen=/)
    expect(advanced?.[2]).toMatch(/>Income share of investment return<\/label>.*>Share of the return paid as income; the remainder is capital growth\.<\/p>.*<dt>Income<\/dt><dd>35%<\/dd>.*<dt>Capital growth<\/dt><dd>65%<\/dd>.*>Franking credits relative to distributions<\/label>/)
  })

  it('continues to display inflation without a trailing zero', () => {
    const props = sectionProps()
    props.draft.assumptions.inflation = '2.5'
    const html = renderToStaticMarkup(<AssumptionsSection {...props} />)
    expect(html).toMatch(/<input id="assumption-inflation"[^>]*value="2\.5"[^>]*><span class="numeric-control__display" aria-hidden="true">2\.5<\/span>/)
  })

  it('explains investment tax, the first retirement part-year and the future CGT method', () => {
    const html = renderToStaticMarkup(<AssumptionsSection {...sectionProps()} />).replaceAll('&#x27;', "'")
    const methodology = html.match(/<summary>Return methodology<\/summary>(.*?)<\/details>/)?.[1]
    expect(methodology).toContain("<p>The calculator estimates tax on investment income and future capital gains rather than asking you to guess an after-tax return. While you are working, ordinary non-super investment tax uses a simplified person-specific return adjustment. In the normal retirement projection, modelled investment income and franking are taxed progressively for each owner as the portfolio changes. Future CGT remains simplified and does not track purchase parcels. Capital gains already embedded in today's balance are included only through the optional Current unrealised capital gain estimate.</p>")
    expect(methodology).toContain('<p>The first part-year after retirement includes only investment income and franking earned from the retirement date. Salary and tax earlier in that financial year are not reconstructed.</p>')
    expect(methodology).toContain('<p>One future-CGT method applies to capital growth generated throughout the projection, using growth above inflation as an estimate and reserving the drag as returns accrue. Actual disposal timing and historical cost bases are not modelled. Legal treatment before the future regime begins differs from this modelling assumption.</p>')
    expect(methodology).not.toContain("For couples, it uses your investment ownership split and each person's modelled tax bracket. Future CGT is simplified and does not track purchase parcels or capital gains already embedded in today's balance.")
    expect(methodology).not.toContain('Return inputs are after investment fees and before investment tax. Franking credits are added separately.')
    expect(methodology).not.toContain('and existing gains')
  })

  it('ends the return methodology with the government-rule projection helper', () => {
    const html = renderToStaticMarkup(<AssumptionsSection {...sectionProps()} />)
    expect(html).toContain('<p>Known legislated values are used where available. Some later government values are projected using your inflation assumption or a separate national wage-growth assumption.</p></details>')
  })

  it('describes extra super contributions as annual and pre-tax', () => {
    const props = sectionProps()
    props.draft.extraSuperContributionsEnabled = true
    const html = renderToStaticMarkup(<YourPlanSection {...props} warnings={[]} />)
    expect(html).toContain('>Annual pre-tax contribution in addition to employer super.</p>')
    expect(html).not.toContain('Annual contribution in addition to employer super.')
  })
})
