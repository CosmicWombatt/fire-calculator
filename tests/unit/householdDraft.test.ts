import { describe, expect, it } from 'vitest'

import { exampleInputs } from '../../src/features/calculator/exampleInputs'
import {
  householdDraftFromInputs,
  prepareFireInputs,
} from '../../src/features/calculator/householdDraft'

describe('Household draft conversion', () => {
  it('creates an editable draft from the example domain inputs', () => {
    expect(householdDraftFromInputs(exampleInputs)).toMatchObject({
      asOfDate: '2026-08-01',
      relationshipStatus: 'couple',
      homeownership: 'homeowner',
      people: [
        { id: 'you', superBalance: '310000', employerSuperRate: '' },
        { id: 'partner', superBalance: '220000', employerSuperRate: '' },
      ],
    })
  })

  it('maps Household edits while retaining unexposed assumptions', () => {
    const prepared = prepareFireInputs(exampleInputs, {
      ...householdDraftFromInputs(exampleInputs),
      asOfDate: '2027-01-15',
      relationshipStatus: 'single',
      homeownership: 'nonHomeowner',
    })

    expect(prepared.valid).toBe(true)
    if (!prepared.valid) return
    expect(prepared.inputs).toMatchObject({
      asOfDate: '2027-01-15',
      household: {
        relationshipStatus: 'single',
        homeownership: 'nonHomeowner',
        assumeAgePensionResidenceEligible: true,
      },
      assumptions: exampleInputs.assumptions,
      nonSuper: exampleInputs.nonSuper,
    })
    expect(prepared.inputs.people.map(({ id }) => id)).toEqual(['you'])
    expect(exampleInputs.people.map(({ id }) => id)).toEqual(['you', 'partner'])
  })

  it('represents an incomplete date as draft validation rather than domain data', () => {
    const prepared = prepareFireInputs(exampleInputs, {
      ...householdDraftFromInputs(exampleInputs),
      asOfDate: '',
    })

    expect(prepared).toEqual({
      valid: false,
      errors: [
        {
          code: 'INVALID_DATE',
          path: 'asOfDate',
          message: 'Enter an as-of date.',
        },
      ],
    })
  })

  it('returns structured engine validation errors for a complete invalid date', () => {
    const prepared = prepareFireInputs(exampleInputs, {
      ...householdDraftFromInputs(exampleInputs),
      asOfDate: '1980-01-01',
    })

    expect(prepared.valid).toBe(false)
    if (prepared.valid) return
    expect(prepared.errors.map(({ code }) => code)).toContain(
      'DOB_AFTER_AS_OF_DATE',
    )
  })
})
