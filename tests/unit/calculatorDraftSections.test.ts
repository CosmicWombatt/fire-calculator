import { describe, expect, it } from 'vitest'

import { exampleInputs } from '../../src/features/calculator/exampleInputs'
import { householdDraftFromInputs, prepareFireInputs } from '../../src/features/calculator/householdDraft'
import { salaryGrowthContext } from '../../src/features/calculator/salaryGrowthContext'

describe('shared calculator section draft', () => {
  it('derives salary-growth context from the shared inflation draft using addition', () => {
    expect(salaryGrowthContext('2.5', '1')).toBe('Inflation 2.5% + pay growth 1.0% → total pay growth 3.5%')
    expect(salaryGrowthContext('2.5', '')).toBe('Inflation 2.5% + pay growth 0.0% → total pay growth 2.5%')
    expect(salaryGrowthContext('.', '1')).toBeNull()
  })

  it('maps Investments and Assumptions drafts through the shared domain boundary', () => {
    const draft = householdDraftFromInputs(exampleInputs)
    draft.nonSuperBalance = '$ 250,000'
    draft.nonSuperOwnershipShareForPrimaryPerson = '60%'
    draft.assumptions = {
      inflation: '3%',
      nonSuperNominalReturnAfterFeesBeforeTax: '6.125%',
      superNominalReturnAfterFeesBeforeTax: '7%',
      incomeReturnShare: '35%',
      frankingCreditRate: '17%',
      targetAge: '96',
      targetEndingBalanceReal: '$150,000',
      additionalWorkAfterFireMonths: '12',
      retirementCashReserveMonths: '24',
    }
    draft.additionalWorkEnabled = true
    const prepared = prepareFireInputs(exampleInputs, draft)
    expect(prepared.valid).toBe(true)
    if (!prepared.valid) return
    expect(prepared.inputs.nonSuper.balance).toBe(250_000)
    expect(prepared.inputs.nonSuper.ownershipShareByPerson).toEqual({ you: 0.6, partner: 0.4 })
    expect(prepared.inputs.assumptions).toEqual({
      inflation: 0.03,
      nonSuperNominalReturnAfterFeesBeforeTax: 0.06125,
      superNominalReturnAfterFeesBeforeTax: 0.07,
      incomeReturnShare: 0.35,
      frankingCreditRate: 0.17,
      targetAge: 96,
      targetEndingBalanceReal: 150_000,
      additionalWorkAfterFireMonths: 12,
      retirementCashReserveMonths: 24,
    })
  })

  it.each([
    ['50', { you: 0.5, partner: 0.5 }],
    ['100', { you: 1, partner: 0 }],
    ['0', { you: 0, partner: 1 }],
  ])('maps couple ownership %s without storing partner share', (share, expected) => {
    const draft = householdDraftFromInputs(exampleInputs)
    draft.nonSuperOwnershipShareForPrimaryPerson = share
    const prepared = prepareFireInputs(exampleInputs, draft)
    expect(prepared.valid).toBe(true)
    if (prepared.valid) expect(prepared.inputs.nonSuper.ownershipShareByPerson).toEqual(expected)
    expect(draft).not.toHaveProperty('partnerOwnershipShare')
  })

  it.each(['-0.01', '100.01'])('rejects ownership outside 0–100%% (%s)', (share) => {
    const draft = householdDraftFromInputs(exampleInputs)
    draft.nonSuperOwnershipShareForPrimaryPerson = share
    const prepared = prepareFireInputs(exampleInputs, draft)
    expect(prepared.valid).toBe(false)
  })

  it('maps a single household to 100% and ignores the hidden ownership draft', () => {
    const single = structuredClone(exampleInputs)
    single.household.relationshipStatus = 'single'
    single.people = [single.people[0]!]
    single.nonSuper.ownershipShareByPerson = { you: 1 }
    single.nonSuper.futureAdditionsOwnershipShareByPerson = { you: 1 }
    const draft = householdDraftFromInputs(single)
    draft.nonSuperOwnershipShareForPrimaryPerson = '12'
    const prepared = prepareFireInputs(single, draft)
    expect(prepared.valid).toBe(true)
    if (prepared.valid) expect(prepared.inputs.nonSuper.ownershipShareByPerson).toEqual({ you: 1 })
  })

  it('maps blank additive investments to zero but rejects blank required assumptions', () => {
    const draft = householdDraftFromInputs(exampleInputs)
    draft.nonSuperBalance = ''
    draft.assumptions.inflation = ''
    const prepared = prepareFireInputs(exampleInputs, draft)
    expect(prepared.valid).toBe(false)
    if (prepared.valid) return
    expect(prepared.errors).toContainEqual({
      code: 'NON_FINITE_NUMBER',
      path: 'assumptions.inflation',
      message: 'Enter a percentage.',
    })

    draft.assumptions.inflation = '2.5'
    const valid = prepareFireInputs(exampleInputs, draft)
    expect(valid.valid).toBe(true)
    if (valid.valid) expect(valid.inputs.nonSuper.balance).toBe(0)
  })

  it('maps zero reserve months and rejects negative or fractional public values', () => {
    const draft = householdDraftFromInputs(exampleInputs)
    draft.assumptions.retirementCashReserveMonths = '0'
    const zero = prepareFireInputs(exampleInputs, draft)
    expect(zero.valid).toBe(true)
    if (zero.valid) expect(zero.inputs.assumptions.retirementCashReserveMonths).toBe(0)

    for (const invalid of ['-1', '1.5']) {
      draft.assumptions.retirementCashReserveMonths = invalid
      const prepared = prepareFireInputs(exampleInputs, draft)
      expect(prepared.valid).toBe(false)
      if (!prepared.valid) expect(prepared.errors).toContainEqual({
        code: 'INVALID_RETIREMENT_CASH_RESERVE_MONTHS',
        path: 'assumptions.retirementCashReserveMonths',
        message: 'Enter a whole number of months, from 0 upwards.',
      })
    }
  })

  it('preserves People, Investments, and Assumptions drafts together', () => {
    const draft = householdDraftFromInputs(exampleInputs)
    draft.people[0]!.realSalaryGrowth = '1.25'
    draft.nonSuperBalance = '275000'
    draft.assumptions.inflation = '3.25'
    expect(draft.people[0]!.realSalaryGrowth).toBe('1.25')
    expect(draft.nonSuperBalance).toBe('275000')
    expect(draft.assumptions.inflation).toBe('3.25')
    expect(salaryGrowthContext(draft.assumptions.inflation, draft.people[0]!.realSalaryGrowth)).toContain('total pay growth 4.5%')
  })
})
