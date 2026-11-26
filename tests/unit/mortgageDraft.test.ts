import { describe, expect, it } from 'vitest'

import { exampleInputs } from '../../src/features/calculator/exampleInputs'
import { householdDraftFromInputs, prepareFireInputs, withYourHome } from '../../src/features/calculator/householdDraft'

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
      prioritiseOffsetDuringAccumulation: false,
      mortgageAtRetirement: 'pay_off',
      debtRecycling: {
        enabled: false,
        currentDeductibleDebt: 0,
        currentDebtRecycledInvestmentsBalance: 0,
        ownershipShareByPerson: { you: 1, partner: 0 },
      },
    }])
  })

  it('maps independent offset, retirement, DR, ownership, and opening-gain controls to engine inputs', () => {
    const draft = householdDraftFromInputs(exampleInputs)
    draft.currentUnrealisedCapitalGain = '45,000'
    draft.mortgage = {
      ...draft.mortgage!,
      prioritiseOffsetDuringAccumulation: false,
      debtRecyclingEnabled: true,
      currentDeductibleDebt: '120,000',
      currentDebtRecycledInvestmentsBalance: '150,000',
      debtRecyclingOwner: 'partner',
      mortgageAtRetirement: 'pay_off',
    }

    const prepared = prepareFireInputs(exampleInputs, draft)
    expect(prepared.valid).toBe(true)
    if (!prepared.valid) return
    expect(prepared.inputs.nonSuper.currentUnrealisedCapitalGain).toBe(45_000)
    expect(prepared.inputs.debts[0]).toMatchObject({
      prioritiseOffsetDuringAccumulation: false,
      mortgageAtRetirement: 'pay_off',
      debtRecycling: {
        enabled: true,
        currentDeductibleDebt: 120_000,
        currentDebtRecycledInvestmentsBalance: 150_000,
        ownershipShareByPerson: { you: 0, partner: 1 },
      },
    })
  })

  it('retains hidden DR drafts while sending disabled zero values and maps single ownership implicitly', () => {
    const draft = householdDraftFromInputs(exampleInputs)
    draft.mortgage = {
      ...draft.mortgage!,
      debtRecyclingEnabled: false,
      currentDeductibleDebt: 'not a number',
      currentDebtRecycledInvestmentsBalance: 'also invalid',
      debtRecyclingOwner: 'partner',
    }
    const disabled = prepareFireInputs(exampleInputs, draft)
    expect(disabled.valid).toBe(true)
    if (!disabled.valid) return
    expect(disabled.inputs.debts[0]!.debtRecycling).toMatchObject({
      enabled: false,
      currentDeductibleDebt: 0,
      currentDebtRecycledInvestmentsBalance: 0,
    })

    draft.relationshipStatus = 'single'
    draft.mortgage.debtRecyclingEnabled = true
    draft.mortgage.currentDeductibleDebt = '10000'
    draft.mortgage.currentDebtRecycledInvestmentsBalance = '10000'
    const single = prepareFireInputs(exampleInputs, draft)
    expect(single.valid).toBe(true)
    if (single.valid) {
      expect(single.inputs.debts[0]!.debtRecycling!.ownershipShareByPerson).toEqual({ you: 1 })
    }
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

  it('excludes the mortgage while renting and restores the kept mortgage when switching back', () => {
    const draft = householdDraftFromInputs(exampleInputs)
    draft.mortgage = {
      ...draft.mortgage!,
      currentPrincipalBalance: '612345',
      currentOffsetBalance: '75678',
      minimumRingfencedOffsetBalance: '45678',
    }
    const renting = withYourHome(draft, 'renting')
    const prepared = prepareFireInputs(exampleInputs, renting)
    expect(prepared.valid).toBe(true)
    if (!prepared.valid) return
    expect(prepared.inputs.household.homeownership).toBe('nonHomeowner')
    expect(prepared.inputs.debts).toEqual([])

    const restored = prepareFireInputs(exampleInputs, withYourHome(renting, 'ownWithMortgage'))
    expect(restored.valid).toBe(true)
    if (!restored.valid) return
    expect(restored.inputs.household.homeownership).toBe('homeowner')
    expect(restored.inputs.debts[0]!.currentPrincipalBalance).toBe(612_345)
    expect(restored.inputs.debts[0]!.currentOffsetBalance).toBe(75_678)
    expect(restored.inputs.debts[0]!.minimumRingfencedOffsetBalance).toBe(45_678)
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

  it.each([
    {
      name: 'deductible debt above the mortgage balance',
      values: { currentDeductibleDebt: '500000', currentDebtRecycledInvestmentsBalance: '100000' },
      code: 'INVALID_DEBT_RECYCLING_DEBT',
      path: 'debts[0].debtRecycling.currentDeductibleDebt',
    },
    {
      name: 'DR investments above the non-super balance',
      values: { currentDeductibleDebt: '100000', currentDebtRecycledInvestmentsBalance: '500000' },
      code: 'INVALID_DEBT_RECYCLING_INVESTMENTS',
      path: 'debts[0].debtRecycling.currentDebtRecycledInvestmentsBalance',
    },
    {
      name: 'deductible debt without DR investments',
      values: { currentDeductibleDebt: '100000', currentDebtRecycledInvestmentsBalance: '0' },
      code: 'DEBT_RECYCLING_INVESTMENTS_REQUIRED',
      path: 'debts[0].debtRecycling.currentDebtRecycledInvestmentsBalance',
    },
  ] as const)('reports $name without clamping the submitted values', ({ values, code, path }) => {
    const draft = householdDraftFromInputs(exampleInputs)
    draft.mortgage = {
      ...draft.mortgage!,
      debtRecyclingEnabled: true,
      ...values,
    }
    const prepared = prepareFireInputs(exampleInputs, draft)
    expect(prepared.valid).toBe(false)
    if (!prepared.valid) {
      expect(prepared.errors).toContainEqual(expect.objectContaining({ code, path }))
    }
  })

  it('reports incompatible working strategies while allowing DR with payoff at retirement', () => {
    const draft = householdDraftFromInputs(exampleInputs)
    draft.mortgage = {
      ...draft.mortgage!,
      prioritiseOffsetDuringAccumulation: true,
      debtRecyclingEnabled: true,
      currentDeductibleDebt: '100000',
      currentDebtRecycledInvestmentsBalance: '100000',
      mortgageAtRetirement: 'pay_off',
    }
    const incompatible = prepareFireInputs(exampleInputs, draft)
    expect(incompatible.valid).toBe(false)
    if (!incompatible.valid) {
      expect(incompatible.errors).toContainEqual(expect.objectContaining({
        code: 'INCOMPATIBLE_WORKING_MORTGAGE_STRATEGIES',
        path: 'debts[0].debtRecycling.enabled',
      }))
    }

    draft.mortgage.prioritiseOffsetDuringAccumulation = false
    const payoff = prepareFireInputs(exampleInputs, draft)
    expect(payoff.valid).toBe(true)
    if (payoff.valid) {
      expect(payoff.inputs.debts[0]).toMatchObject({
        mortgageAtRetirement: 'pay_off',
        debtRecycling: { enabled: true },
      })
    }
  })

  it('maps blank opening gain to zero and reports a gain above the non-super balance', () => {
    const draft = householdDraftFromInputs(exampleInputs)
    draft.currentUnrealisedCapitalGain = ''
    const blank = prepareFireInputs(exampleInputs, draft)
    expect(blank.valid).toBe(true)
    if (blank.valid) expect(blank.inputs.nonSuper.currentUnrealisedCapitalGain).toBe(0)

    draft.currentUnrealisedCapitalGain = '500000'
    const excessive = prepareFireInputs(exampleInputs, draft)
    expect(excessive.valid).toBe(false)
    if (!excessive.valid) {
      expect(excessive.errors).toContainEqual(expect.objectContaining({
        code: 'INVALID_OPENING_UNREALISED_CAPITAL_GAIN',
        path: 'nonSuper.currentUnrealisedCapitalGain',
      }))
    }
  })
})
