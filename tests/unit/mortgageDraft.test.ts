import { describe, expect, it } from 'vitest'

import { exampleInputs } from '../../src/features/calculator/exampleInputs'
import { householdDraftFromInputs, prepareFireInputs } from '../../src/features/calculator/householdDraft'

describe('Mortgage calculator draft', () => {
  it('maps formatted mortgage drafts and fixed v1 fields to the domain', () => {
    const draft = householdDraftFromInputs(exampleInputs)
    draft.mortgage = {
      ...draft.mortgage!,
      currentPrincipalBalance: '$650,000',
      scheduledMonthlyRepaymentExcludingFees: '4,250',
      annualInterestRate: '6.125%',
      annualFees: '$ 240',
      currentOffsetBalance: '125 000',
      minimumRingfencedOffsetBalance: '50 000',
      mortgageAtRetirement: 'pay_off',
    }
    const prepared = prepareFireInputs(exampleInputs, draft)
    expect(prepared.valid).toBe(true)
    if (!prepared.valid) return
    expect(prepared.inputs.debts).toEqual([{
      id: 'home-mortgage',
      name: 'Home mortgage',
      type: 'mortgage',
      currentPrincipalBalance: 650_000,
      scheduledMonthlyRepaymentExcludingFees: 4_250,
      annualInterestRate: 0.06125,
      annualFees: 240,
      repaymentType: 'principalAndInterest',
      currentOffsetBalance: 125_000,
      minimumRingfencedOffsetBalance: 50_000,
      mortgageAtRetirement: 'pay_off',
    }])
  })

  it('passes deliberate percentage precision through to the domain', () => {
    const draft = householdDraftFromInputs(exampleInputs)
    draft.mortgage = { ...draft.mortgage!, annualInterestRate: '5.7425' }
    const prepared = prepareFireInputs(exampleInputs, draft)
    expect(prepared.valid).toBe(true)
    if (prepared.valid) {
      expect(prepared.inputs.debts[0]!.annualInterestRate).toBe(0.057425)
    }
  })

  it('maps blank additive advanced values to zero but requires principal and repayment', () => {
    const draft = householdDraftFromInputs(exampleInputs)
    draft.mortgage = {
      ...draft.mortgage!,
      annualFees: '',
      minimumRingfencedOffsetBalance: '',
    }
    const valid = prepareFireInputs(exampleInputs, draft)
    expect(valid.valid).toBe(true)
    if (valid.valid) {
      expect(valid.inputs.debts[0]!.annualFees).toBe(0)
      expect(valid.inputs.debts[0]!.minimumRingfencedOffsetBalance).toBe(0)
    }

    draft.mortgage.currentPrincipalBalance = ''
    const invalid = prepareFireInputs(exampleInputs, draft)
    expect(invalid.valid).toBe(false)
    if (!invalid.valid) expect(invalid.errors).toContainEqual({
      code: 'NON_FINITE_NUMBER',
      path: 'debts[0].currentPrincipalBalance',
      message: 'Enter a number.',
    })
  })

  it('preserves and applies mortgage drafts across homeownership changes', () => {
    const draft = householdDraftFromInputs(exampleInputs)
    draft.mortgage = {
      ...draft.mortgage!,
      currentPrincipalBalance: '612345',
      currentOffsetBalance: '75678',
      minimumRingfencedOffsetBalance: '45678',
    }
    draft.homeownership = 'nonHomeowner'
    const prepared = prepareFireInputs(exampleInputs, draft)
    expect(prepared.valid).toBe(true)
    if (!prepared.valid) return
    expect(prepared.inputs.household.homeownership).toBe('nonHomeowner')
    expect(prepared.inputs.debts[0]!.currentPrincipalBalance).toBe(612_345)
    expect(prepared.inputs.debts[0]!.currentOffsetBalance).toBe(75_678)
    expect(prepared.inputs.debts[0]!.minimumRingfencedOffsetBalance).toBe(45_678)

    draft.homeownership = 'homeowner'
    expect(draft.mortgage.currentPrincipalBalance).toBe('612345')
    expect(draft.mortgage.minimumRingfencedOffsetBalance).toBe('45678')
  })

  it('maps engine mortgage validation back to visible field paths', () => {
    const draft = householdDraftFromInputs(exampleInputs)
    draft.mortgage = {
      ...draft.mortgage!,
      scheduledMonthlyRepaymentExcludingFees: '1',
    }
    const prepared = prepareFireInputs(exampleInputs, draft)
    expect(prepared.valid).toBe(false)
    if (!prepared.valid) expect(prepared.errors).toEqual(expect.arrayContaining([
      expect.objectContaining({
        code: 'MORTGAGE_NEGATIVE_AMORTISATION',
        path: 'debts[0].scheduledMonthlyRepaymentExcludingFees',
      }),
    ]))
  })
})
