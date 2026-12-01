import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { exampleInputs } from '../../src/features/calculator/exampleInputs'
import { ExpensesSection } from '../../src/features/calculator/ExpensesSection'
import { InvestmentsSection } from '../../src/features/calculator/InvestmentsSection'
import { MortgageSection } from '../../src/features/calculator/MortgageSection'
import { PeopleSection } from '../../src/features/calculator/PeopleSection'
import { YourPlanSection } from '../../src/features/calculator/YourPlanSection'
import { householdDraftFromInputs, prepareFireInputs } from '../../src/features/calculator/householdDraft'

const renderMortgage = (mutate?: (draft: ReturnType<typeof householdDraftFromInputs>) => void) => {
  const draft = householdDraftFromInputs(exampleInputs)
  mutate?.(draft)
  return renderToStaticMarkup(
    <MortgageSection draft={draft} onChange={() => undefined} validationErrors={[]} />,
  )
}

const renderPlan = (mutate?: (draft: ReturnType<typeof householdDraftFromInputs>) => void) => {
  const draft = householdDraftFromInputs(exampleInputs)
  mutate?.(draft)
  return renderToStaticMarkup(
    <YourPlanSection draft={draft} onChange={() => undefined} validationErrors={[]} warnings={[]} />,
  )
}

describe('FIRE debt-recycling controls', () => {
  it('displays a fixed two-decimal interest rate and keeps the editable value', () => {
    const html = renderMortgage((draft) => { draft.mortgage!.annualInterestRate = '6.2' })
    expect(html).toMatch(/<input id="mortgage-interest-rate"[^>]*value="6\.2"[^>]*><span class="numeric-control__display" aria-hidden="true">6\.20<\/span>/)
  })

  it('places mortgage fees directly after the rate with an accessible helper', () => {
    const html = renderMortgage()
    expect(html).not.toContain('Advanced mortgage assumptions')
    const fieldIds = Array.from(html.matchAll(/<input id="([^"]+)"/g), ([, id]) => id)
    const rateIndex = fieldIds.indexOf('mortgage-interest-rate')
    expect(rateIndex).toBeGreaterThanOrEqual(0)
    expect(fieldIds[rateIndex + 1]).toBe('mortgage-annual-fees')
    expect(html).toMatch(/<input id="mortgage-annual-fees"[^>]*aria-describedby="mortgage-annual-fees-unit mortgage-annual-fees-help"/)
    expect(html).toContain('id="mortgage-annual-fees-help">Yearly fees charged on the loan, such as a package fee.</p>')
  })

  it.each(['renting', 'ownOutright', 'ownWithMortgage'] as const)(
    'shows the mortgage strategies and debt-recycling help only when the home has a mortgage (%s)',
    (yourHome) => {
      const draft = householdDraftFromInputs(exampleInputs)
      draft.yourHome = yourHome
      draft.mortgage!.debtRecyclingEnabled = true
      const props = { draft, onChange: () => undefined, validationErrors: [] }
      const plan = renderToStaticMarkup(<YourPlanSection {...props} warnings={[]} />)
      const people = renderToStaticMarkup(<PeopleSection {...props} />)
      const modelsMortgage = yourHome === 'ownWithMortgage'

      expect(plan.includes('<legend>While working</legend>')).toBe(modelsMortgage)
      expect(plan.includes('<legend>At retirement</legend>')).toBe(modelsMortgage)
      expect(people.includes('the calculator is modelling that debt-recycling deduction separately')).toBe(modelsMortgage)
      expect(plan.includes('Emergency cash stays protected.')).toBe(modelsMortgage)
      expect(renderToStaticMarkup(<InvestmentsSection {...props} />).includes('excluding offset cash and your Emergency cash kept aside')).toBe(modelsMortgage)
      expect(renderToStaticMarkup(<ExpensesSection {...props} />).includes('Enter mortgage repayments separately under Mortgage.')).toBe(modelsMortgage)
    },
  )

  it('keeps Mortgage factual and places working and retirement choices in Your plan', () => {
    const mortgage = renderMortgage()
    expect(mortgage).toContain('Current mortgage balance')
    expect(mortgage).toContain('Mortgage fees per year')
    expect(mortgage).not.toContain('While working')
    expect(mortgage).not.toContain('Prioritise offset')
    expect(mortgage).not.toContain('Debt recycling')
    expect(mortgage).not.toContain('At retirement')
    expect(mortgage).not.toContain('Continue repayments')
    expect(mortgage).not.toContain('Pay off')

    const plan = renderPlan()
    expect(plan).toContain('While working')
    expect(plan).toContain('Prioritise offset')
    expect(plan).toContain('Debt recycling')
    expect(plan).toContain('At retirement')
    expect(plan).toContain('Continue repayments')
    expect(plan).toContain('Pay off')
    expect(plan).not.toContain('Current deductible debt')
    expect(plan).not.toContain('Current debt-recycled investments')
    expect(plan).not.toContain('Debt-recycled investments owner')
  })

  it('reveals only the approved DR details and couple ownership choices while on', () => {
    const html = renderPlan((draft) => {
      draft.mortgage!.debtRecyclingEnabled = true
      draft.mortgage!.mortgageAtRetirement = 'pay_off'
    })
    expect(html).toContain('Current deductible debt')
    expect(html).toContain('Current debt-recycled investments')
    expect(html).toContain('Debt-recycled investments owner')
    expect(html).toContain('Joint 50/50')
    expect(html).toContain('The deductible portion')
    expect(html).toContain('Pay off')
  })

  it.each([
    ['currentDeductibleDebt', 'mortgage-deductible-debt', 'Current deductible debt'],
    ['currentDebtRecycledInvestmentsBalance', 'mortgage-dr-investments', 'Current debt-recycled investments'],
  ] as const)('shows the parse error inline for %s', (field, id, label) => {
    const draft = householdDraftFromInputs(exampleInputs)
    draft.mortgage!.debtRecyclingEnabled = true
    draft.mortgage![field] = 'abc'
    const prepared = prepareFireInputs(exampleInputs, draft)
    expect(prepared.valid).toBe(false)
    if (prepared.valid) return

    const message = 'Enter a number.'
    expect(prepared.errors).toEqual([{
      code: 'NON_FINITE_NUMBER',
      path: `debts[0].debtRecycling.${field}`,
      message,
    }])
    const html = renderToStaticMarkup(
      <YourPlanSection draft={draft} onChange={() => undefined} validationErrors={prepared.errors} warnings={[]} />,
    )
    expect(html).toContain(`<label for="${id}">${label}</label>`)
    expect(html).toContain(`id="${id}" type="text" inputMode="decimal" aria-invalid="true" aria-describedby="${id}-unit ${id}-help ${id}-error"`)
    expect(html).toContain(`<p class="field-error" id="${id}-error">${message}</p>`)
  })

  it('removes the ownership choice for a single household and makes offset priority unavailable when DR is on', () => {
    const html = renderPlan((draft) => {
      draft.relationshipStatus = 'single'
      draft.mortgage!.debtRecyclingEnabled = true
    })
    expect(html).not.toContain('Debt-recycled investments owner')
    expect(html).not.toContain('Joint 50/50')
    expect(html).toMatch(/name="prioritise-offset"[^>]*checked=""/)
    expect(html).toMatch(/disabled="" aria-describedby="prioritise-offset-disabled-reason" name="prioritise-offset"/)
  })

  it('shows the optional opening gain with its constrained meaning', () => {
    const draft = householdDraftFromInputs(exampleInputs)
    const html = renderToStaticMarkup(
      <InvestmentsSection draft={draft} onChange={() => undefined} validationErrors={[]} />,
    )
    expect(html).toContain('Current unrealised capital gain')
    expect(html).toContain('Approximate capital gain already included in your current investments. Leave blank if unknown.')
    expect(html).not.toContain('cost base')
  })
})

describe('Investments ownership controls', () => {
  it.each([false, true])('shows current and future ownership for a couple with debt recycling set to %s', (enabled) => {
    const draft = householdDraftFromInputs(exampleInputs)
    draft.mortgage!.debtRecyclingEnabled = enabled
    const html = renderToStaticMarkup(
      <InvestmentsSection draft={draft} onChange={() => undefined} validationErrors={[]} />,
    )

    expect(html).toContain('>How your current investments outside super are split today.</p>')
    expect(html).toContain('>Used for new investments from here on. Debt-recycled investments use the separate owner in Your plan.</p>')
    expect(html).not.toContain('Debt-recycled investments use the owner selected under Mortgage')
    expect(html).toContain('<legend>Owner of future investments outside super</legend>')
    const radios = html.match(/<input[^>]*type="radio"[^>]*>/g) ?? []
    expect(radios).toHaveLength(3)
    expect(radios.map((radio) => radio.match(/value="([^"]+)"/)?.[1])).toEqual(['primary', 'partner', 'joint'])
    expect(radios.filter((radio) => radio.includes('checked=""'))).toEqual([radios[2]])
  })

  it('hides both ownership controls for a single household', () => {
    const draft = householdDraftFromInputs(exampleInputs)
    draft.relationshipStatus = 'single'
    const html = renderToStaticMarkup(
      <InvestmentsSection draft={draft} onChange={() => undefined} validationErrors={[]} />,
    )

    expect(html).not.toContain('Your share of investments outside super')
    expect(html).not.toContain('Investment ownership split')
    expect(html).not.toContain('Owner of future investments outside super')
    expect(html).not.toContain('type="radio"')
  })
})
