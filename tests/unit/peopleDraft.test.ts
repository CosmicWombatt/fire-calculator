import { describe, expect, it } from 'vitest'

import { exampleInputs } from '../../src/features/calculator/exampleInputs'
import { householdDraftFromInputs, prepareFireInputs } from '../../src/features/calculator/householdDraft'

describe('People draft conversion', () => {
  it('converts money and percentage drafts to exact domain values', () => {
    const draft = householdDraftFromInputs(exampleInputs)
    draft.division293PaymentSource = 'super'
    draft.people[0] = {
      ...draft.people[0]!,
      superBalance: '333333.37',
      annualSalaryExcludingSuper: '151250',
      employerSuperRate: '11.56789%',
      realSalaryGrowth: '1.25 %',
    }
    const prepared = prepareFireInputs(exampleInputs, draft)
    expect(prepared.valid).toBe(true)
    if (!prepared.valid) return
    expect(prepared.inputs.people[0]).toMatchObject({
      superBalance: 333_333.37,
      annualSalaryExcludingSuper: 151_250,
      employerSuperRate: 0.1156789,
      realSalaryGrowth: 0.0125,
      division293PaymentSource: 'super',
    })
  })

  it('converts pasted presentation values and field-specific blanks', () => {
    const draft = householdDraftFromInputs(exampleInputs)
    draft.people[0] = {
      ...draft.people[0]!,
      superBalance: ' $215,000 ',
      annualSalaryExcludingSuper: '150,000',
      annualBonus: '',
      annualSalarySacrifice: '',
      annualTaxDeductions: '',
      employerSuperRate: '',
      realSalaryGrowth: '',
    }
    const prepared = prepareFireInputs(exampleInputs, draft)
    expect(prepared.valid).toBe(true)
    if (!prepared.valid) return
    expect(prepared.inputs.people[0]).toMatchObject({
      superBalance: 215_000,
      annualSalaryExcludingSuper: 150_000,
      annualBonus: 0,
      annualSalarySacrifice: 0,
      annualTaxDeductions: 0,
      realSalaryGrowth: 0,
    })
    expect(prepared.inputs.people[0]!.employerSuperRate).toBeUndefined()
  })

  it('preserves Partner drafts while a single household excludes Partner from domain inputs', () => {
    const draft = householdDraftFromInputs(exampleInputs)
    draft.people[1] = { ...draft.people[1]!, annualSalaryExcludingSuper: '98765' }
    draft.relationshipStatus = 'single'
    const single = prepareFireInputs(exampleInputs, draft)
    expect(single.valid && single.inputs.people).toHaveLength(1)
    expect(draft.people[1]!.annualSalaryExcludingSuper).toBe('98765')

    draft.relationshipStatus = 'couple'
    const couple = prepareFireInputs(exampleInputs, draft)
    expect(couple.valid).toBe(true)
    if (!couple.valid) return
    expect(couple.inputs.people[1]!.annualSalaryExcludingSuper).toBe(98_765)
  })

  it('maps incomplete numeric drafts to the visible person field path', () => {
    const draft = householdDraftFromInputs(exampleInputs)
    draft.people[1] = { ...draft.people[1]!, annualSalarySacrifice: '.' }
    const prepared = prepareFireInputs(exampleInputs, draft)
    expect(prepared.valid).toBe(false)
    if (prepared.valid) return
    expect(prepared.errors).toContainEqual({
      code: 'NON_FINITE_NUMBER',
      path: 'people[1].annualSalarySacrifice',
      message: 'Enter a number.',
    })
  })

  it('retains engine validation paths for financial validation errors', () => {
    const draft = householdDraftFromInputs(exampleInputs)
    draft.people[0] = { ...draft.people[0]!, superBalance: '-1' }
    const prepared = prepareFireInputs(exampleInputs, draft)
    expect(prepared.valid).toBe(false)
    if (prepared.valid) return
    expect(prepared.errors).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: 'NEGATIVE_ASSET_BALANCE', path: 'people[0].superBalance' }),
    ]))
  })
})
