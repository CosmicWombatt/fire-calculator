import { describe, expect, it } from 'vitest'

import { exampleInputs } from '../../src/features/calculator/exampleInputs'
import {
  householdDraftFromInputs,
  maximumModelledExtraContributionForDraftPerson,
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
      nonSuper: {
        balance: exampleInputs.nonSuper.balance,
        ownershipShareByPerson: { you: 1 },
        futureAdditionsOwnershipShareByPerson: { you: 1 },
      },
    })
    expect(prepared.inputs.people.map(({ id }) => id)).toEqual(['you'])
    expect(exampleInputs.people.map(({ id }) => id)).toEqual(['you', 'partner'])
  })

  it('maps future additions to Joint 50/50 for a couple with a 70/30 current split', () => {
    const draft = householdDraftFromInputs(exampleInputs)
    draft.nonSuperOwnershipShareForPrimaryPerson = '70'
    const prepared = prepareFireInputs(exampleInputs, draft)

    expect(prepared.valid).toBe(true)
    if (!prepared.valid) return
    expect(prepared.inputs.nonSuper.ownershipShareByPerson.you).toBe(0.7)
    expect(prepared.inputs.nonSuper.ownershipShareByPerson.partner).toBeCloseTo(0.3, 15)
    expect(prepared.inputs.nonSuper.futureAdditionsOwnershipShareByPerson).toEqual({ you: 0.5, partner: 0.5 })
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

  it('retains dormant strategy values while passing zero when strategies are off', () => {
    const draft = householdDraftFromInputs(exampleInputs)
    draft.extraSuperContributionsEnabled = false
    draft.additionalWorkEnabled = false
    draft.assumptions.additionalWorkAfterFireMonths = '12'
    const prepared = prepareFireInputs(exampleInputs, draft)
    expect(prepared.valid).toBe(true)
    if (!prepared.valid) return
    expect(draft.people.map(({ annualSalarySacrifice }) => annualSalarySacrifice)).toEqual(['10000', '5000'])
    expect(prepared.inputs.people.map(({ annualSalarySacrifice }) => annualSalarySacrifice)).toEqual([0, 0])
    expect(prepared.inputs.assumptions.additionalWorkAfterFireMonths).toBe(0)
  })

  it('restores retained strategy values when enabled', () => {
    const draft = householdDraftFromInputs(exampleInputs)
    draft.additionalWorkEnabled = true
    draft.assumptions.additionalWorkAfterFireMonths = '12'
    const prepared = prepareFireInputs(exampleInputs, draft)
    expect(prepared.valid).toBe(true)
    if (!prepared.valid) return
    expect(prepared.inputs.people.map(({ annualSalarySacrifice }) => annualSalarySacrifice)).toEqual([10_000, 5_000])
    expect(prepared.inputs.assumptions.additionalWorkAfterFireMonths).toBe(12)
  })

  it('maps the shared Division 293 source to every active person', () => {
    const draft = householdDraftFromInputs(exampleInputs)
    draft.division293PaymentSource = 'super'
    const prepared = prepareFireInputs(exampleInputs, draft)
    expect(prepared.valid).toBe(true)
    if (!prepared.valid) return
    expect(prepared.inputs.people.map(({ division293PaymentSource }) => division293PaymentSource)).toEqual(['super', 'super'])
  })

  it('uses the per-person bonus super choice for current-year headroom', () => {
    const draft = householdDraftFromInputs(exampleInputs)
    draft.people[0]!.annualSalaryExcludingSuper = '221000'
    draft.people[0]!.annualBonus = '39865'
    draft.people[0]!.annualSalarySacrifice = '0'
    draft.people[0]!.bonusQualifiesForSuper = false
    expect(maximumModelledExtraContributionForDraftPerson(draft, 0)).toBe(5_980)

    const prepared = prepareFireInputs(exampleInputs, draft)
    expect(prepared.valid).toBe(true)
    if (!prepared.valid) return
    expect(prepared.inputs.people[0]!.bonusQualifiesForSuper).toBe(false)

    draft.people[0]!.bonusQualifiesForSuper = true
    expect(maximumModelledExtraContributionForDraftPerson(draft, 0)).toBeCloseTo(1_196.2, 10)
  })

  it('rejects an enabled contribution above the maximum without clamping the draft', () => {
    const draft = householdDraftFromInputs(exampleInputs)
    draft.people[0]!.annualSalarySacrifice = '20000'
    const prepared = prepareFireInputs(exampleInputs, draft)
    expect(prepared.valid).toBe(false)
    if (prepared.valid) return
    expect(prepared.errors).toContainEqual(expect.objectContaining({
      code: 'CONCESSIONAL_CONTRIBUTION_EXCEEDS_MODELLED_MAXIMUM',
      path: 'people[0].annualSalarySacrifice',
      message: 'Enter up to $15,100 per year. Carry-forward concessional cap amounts are not included.',
    }))
    expect(draft.people[0]!.annualSalarySacrifice).toBe('20000')
  })
})
