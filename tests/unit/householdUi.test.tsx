import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { HouseholdSection } from '../../src/App'
import { exampleInputs } from '../../src/features/calculator/exampleInputs'
import { householdDraftFromInputs } from '../../src/features/calculator/householdDraft'

function renderHousehold({
  relationshipStatus = 'couple',
  primaryDateOfBirth = '1984-11-18',
  projectionEndDate,
}: {
  relationshipStatus?: 'single' | 'couple'
  primaryDateOfBirth?: string
  projectionEndDate?: string
} = {}) {
  const draft = householdDraftFromInputs(exampleInputs)
  draft.asOfDate = '2026-08-01'
  draft.relationshipStatus = relationshipStatus
  draft.people[0]!.dateOfBirth = primaryDateOfBirth
  draft.people[1]!.dateOfBirth = '1966-09-01'

  return renderToStaticMarkup(
    <HouseholdSection draft={draft} onChange={() => undefined} projectionEndDate={projectionEndDate} />,
  )
}

describe('Household details', () => {
  it('shows both current ages and the plan end month when a result exists', () => {
    const html = renderHousehold({ projectionEndDate: '2061-09-01' })

    expect(html).toMatch(/<dl[^>]*aria-label="Household details"/)
    expect(html).toContain('<dt>You</dt><dd>Age 41</dd>')
    expect(html).toContain('<dt>Partner</dt><dd>Age 59</dd>')
    expect(html).toContain('<dt>Plan ends</dt><dd>Sep 2061</dd>')
  })

  it('omits the plan end before a result exists', () => {
    const html = renderHousehold()

    expect(html).toContain('<dt>You</dt><dd>Age 41</dd>')
    expect(html).not.toContain('Plan ends')
  })

  it.each(['1984-13-01', '2026-08-02'])('shows an unavailable age for DOB %s', (primaryDateOfBirth) => {
    const html = renderHousehold({ primaryDateOfBirth })

    expect(html).toContain('<dt>You</dt><dd>Not available</dd>')
    expect(html).toContain('<dt>Partner</dt><dd>Age 59</dd>')
  })

  it('shows only You in a single household', () => {
    const html = renderHousehold({ relationshipStatus: 'single' })

    expect(html).toContain('<dt>You</dt><dd>Age 41</dd>')
    expect(html).not.toContain('<dt>Partner</dt>')
  })
})
