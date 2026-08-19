import { describe, expect, it } from 'vitest'
import { hydrateCalculatorDraft, serializeCalculatorDraft } from '../../src/features/calculator/calculatorPersistence'
import { householdDraftFromInputs } from '../../src/features/calculator/householdDraft'
import { exampleInputs } from '../../src/features/calculator/exampleInputs'

const defaults = () => householdDraftFromInputs({ ...exampleInputs, asOfDate: '2026-08-19' })

describe('calculator persistence', () => {
  it('round-trips UI-only expense frequency and blank overrides', () => {
    const draft = defaults()
    draft.expenses[0]!.frequency = 'fortnightly'
    draft.people[0]!.employerSuperRate = ''
    draft.mortgage!.currentOffsetBalance = '75000'
    const hydrated = hydrateCalculatorDraft(serializeCalculatorDraft(draft), defaults())
    expect(hydrated.expenses[0]!.frequency).toBe('fortnightly')
    expect(hydrated.people[0]!.employerSuperRate).toBe('')
    expect(hydrated.mortgage!.currentOffsetBalance).toBe('75000')
  })

  it('always uses the current session as-of date', () => {
    const old = defaults()
    old.asOfDate = '2020-01-01'
    const current = defaults()
    current.asOfDate = '2027-02-03'
    expect(hydrateCalculatorDraft(serializeCalculatorDraft(old), current).asOfDate).toBe('2027-02-03')
    expect(serializeCalculatorDraft(old)).not.toContain('2020-01-01')
  })

  it('falls back safely for invalid JSON and unsupported schemas', () => {
    expect(hydrateCalculatorDraft('{bad', defaults())).toEqual(defaults())
    expect(hydrateCalculatorDraft('{"version":2,"draft":{}}', defaults())).toEqual(defaults())
  })

  it('migrates v1 current offset to the Emergency fund and keeps only supported assumptions', () => {
    const draft = defaults()
    const { currentOffsetBalance: _offset, ...legacyMortgage } = draft.mortgage!
    const legacy = JSON.stringify({
      version: 1,
      draft: {
        ...draft,
        mortgage: legacyMortgage,
        assumptions: { ...draft.assumptions, removedLegacyField: '10' },
      },
    })
    const hydrated = hydrateCalculatorDraft(legacy, defaults())
    expect(hydrated.mortgage!.currentOffsetBalance).toBe(hydrated.mortgage!.minimumRingfencedOffsetBalance)
    expect(hydrated.assumptions).not.toHaveProperty('removedLegacyField')
  })
})
