import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { exampleInputs } from '../../src/features/calculator/exampleInputs'
import { householdDraftFromInputs } from '../../src/features/calculator/householdDraft'
import { MoneyInput, NumberInput, PercentInput } from '../../src/features/calculator/NumericInput'
import { PeopleSection } from '../../src/features/calculator/PeopleSection'
import { AssumptionsSection } from '../../src/features/calculator/AssumptionsSection'
import { YourPlanSection } from '../../src/features/calculator/YourPlanSection'
import { DebtRecyclingPage } from '../../src/features/debt-recycling/DebtRecyclingPage'

describe('Field descriptions', () => {
  const props = { id: 'amount', value: '12', onChange: () => undefined }

  it('keeps expanded detail out of routine descriptions', () => {
    const draft = householdDraftFromInputs(exampleInputs)
    const sectionProps = { draft, onChange: () => undefined, validationErrors: [] }
    const html = renderToStaticMarkup(<>
      <PeopleSection {...sectionProps} />
      <YourPlanSection {...sectionProps} warnings={[]} />
      <AssumptionsSection {...sectionProps} />
    </>)
    for (const name of ['About deductions', 'How this estimate works', 'How the reserve works']) {
      expect(html).toContain(`<summary>${name}</summary>`)
    }
    for (const id of ['tax-deductions-detail', 'extra-super-estimate-detail', 'plan-retirement-cash-reserve-detail', 'returns-methodology']) {
      expect(html).not.toContain(id)
    }
    expect(html).toContain('<fieldset class="input-group" aria-describedby="returns-guidance">')
  })

  it.each([{ Input: MoneyInput, unit: 'dollars' }, { Input: PercentInput, unit: 'percent' }])(
    'puts the visually hidden $unit unit first',
    ({ Input, unit }) => {
      const html = renderToStaticMarkup(<Input {...props} describedBy="amount-help amount-error" />)
      expect(html).toContain(`<span class="sr-only" id="amount-unit">${unit}</span>`)
      expect(html).toContain('aria-describedby="amount-unit amount-help amount-error"')
      expect(renderToStaticMarkup(<Input {...props} />)).toContain('aria-describedby="amount-unit"')
    },
  )

  it('leaves a plain number without a unit or extra description', () => {
    const html = renderToStaticMarkup(<NumberInput {...props} />)
    expect(html).not.toContain('class="sr-only"')
    expect(html).not.toContain('aria-describedby')
    expect(renderToStaticMarkup(<NumberInput {...props} describedBy="amount-help" />))
      .toContain('aria-describedby="amount-help"')
  })

  it('links each bonus and pay growth input to its help', () => {
    const draft = householdDraftFromInputs(exampleInputs)
    const html = renderToStaticMarkup(<PeopleSection draft={draft} onChange={() => undefined} validationErrors={[]} />)
    for (const person of [0, 1]) {
      for (const field of ['bonus', 'salary-growth']) {
        const id = `person-${person}-${field}`
        expect(html).toMatch(new RegExp(`<input id="${id}"[^>]* aria-describedby="[^"]*\\b${id}-help\\b[^"]*"`))
        expect(html).toContain(`id="${id}-help"`)
      }
    }
  })

  it('displays the Debt Recycling interest rate with two decimals and keeps the editable value', () => {
    const html = renderToStaticMarkup(<DebtRecyclingPage onOpenChecks={() => undefined} />)
    expect(html).toMatch(/<input id="dr-annualInterestRatePercent"[^>]*value="6\.2"[^>]*><span class="numeric-control__display" aria-hidden="true">6\.20<\/span>/)
  })

  it('describes the Debt Recycling choice fieldsets using only their own help', () => {
    const html = renderToStaticMarkup(<DebtRecyclingPage onOpenChecks={() => undefined} />)
    for (const legend of ['Owner of direct investments', 'Owner of debt-recycled investments', 'Loan split strategy']) {
      const fieldset = html.match(new RegExp(`<fieldset class="dr-choice-group" aria-describedby="([^" ]+)"><legend>${legend}</legend>.*?</fieldset>`))
      if (fieldset === null) throw new Error(`Missing fieldset description for ${legend}`)
      expect(fieldset[0]).toContain(`<p class="field-help" id="${fieldset[1]}">`)
    }
  })
})
