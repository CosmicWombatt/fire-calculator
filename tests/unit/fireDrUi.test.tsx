import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { exampleInputs } from '../../src/features/calculator/exampleInputs'
import { InvestmentsSection } from '../../src/features/calculator/InvestmentsSection'
import { MortgageSection } from '../../src/features/calculator/MortgageSection'
import { PeopleSection } from '../../src/features/calculator/PeopleSection'
import { YourPlanSection } from '../../src/features/calculator/YourPlanSection'
import { householdDraftFromInputs } from '../../src/features/calculator/householdDraft'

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
  it.each(['renting', 'ownOutright', 'ownWithMortgage'] as const)(
    'shows the mortgage strategies and debt-recycling help only when the home has a mortgage (%s)',
    (yourHome) => {
      const draft = householdDraftFromInputs(exampleInputs)
      draft.yourHome = yourHome
      draft.mortgage!.debtRecyclingEnabled = true
      const props = { draft, onChange: () => undefined, validationErrors: [] }
      const plan = renderToStaticMarkup(<YourPlanSection {...props} warnings={[]} />)
      const people = renderToStaticMarkup(<PeopleSection {...props} />)
      const investments = renderToStaticMarkup(<InvestmentsSection {...props} />)
      const modelsMortgage = yourHome === 'ownWithMortgage'

      expect(plan.includes('<legend>While working</legend>')).toBe(modelsMortgage)
      expect(plan.includes('<legend>At retirement</legend>')).toBe(modelsMortgage)
      expect(people.includes('the calculator models that debt-recycling deduction separately')).toBe(modelsMortgage)
      expect(investments.includes('Debt-recycled investments use the owner selected')).toBe(modelsMortgage)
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

  it('removes the ownership choice for a single household and makes offset priority unavailable when DR is on', () => {
    const html = renderPlan((draft) => {
      draft.relationshipStatus = 'single'
      draft.mortgage!.debtRecyclingEnabled = true
    })
    expect(html).not.toContain('Debt-recycled investments owner')
    expect(html).not.toContain('Joint 50/50')
    expect(html).toMatch(/name="prioritise-offset"[^>]*checked=""/)
    expect(html).toMatch(/disabled="" name="prioritise-offset"/)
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
