import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { YourPlanSection } from '../../src/features/calculator/YourPlanSection'
import { exampleInputs } from '../../src/features/calculator/exampleInputs'
import { householdDraftFromInputs } from '../../src/features/calculator/householdDraft'

it('shows each person’s chosen contribution and keeps the amount for switching back', () => {
  const draft = householdDraftFromInputs(exampleInputs)
  const you = draft.people[0]!
  you.extraContributionMode = 'maxSuper'
  const render = () => renderToStaticMarkup(
    <YourPlanSection draft={draft} onChange={() => undefined} validationErrors={[]} warnings={[]} />,
  )
  const html = render()
  const youSection = html.match(/<section class="plan-person" aria-labelledby="plan-person-0-contribution-heading".*?<\/section>/)?.[0]
  const partnerSection = html.match(/<section class="plan-person" aria-labelledby="plan-person-1-contribution-heading".*?<\/section>/)?.[0]
  expect(youSection).toContain('<dt>Max super</dt><dd>$15,100 this year</dd>')
  expect(youSection).toContain('Each year&#x27;s amount is the general concessional cap less expected employer super, so it changes as pay and the cap change. Carry-forward cap amounts aren&#x27;t included.')
  expect(youSection).not.toContain('Maximum extra contribution included')
  expect(youSection).not.toContain('Extra pre-tax super contribution')
  expect(partnerSection).toContain('<dt>Maximum extra contribution included</dt><dd>$19,900 / year</dd>')
  expect(partnerSection).toMatch(/<input[^>]+id="plan-person-1-contribution"[^>]+value="5000"/)

  you.extraContributionMode = 'amount'
  expect(render()).toMatch(/<input[^>]+id="plan-person-0-contribution"[^>]+value="10000"/)
})
