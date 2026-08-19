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
    draft.assumptions = {
      inflation: '3%',
      nonSuperNominalReturnAfterTaxFees: '6.125%',
      superAccumulationNominalReturnAfterTaxFees: '7%',
      superRetirementNominalReturnAfterTaxFees: '6%',
      targetAge: '96',
      targetEndingBalanceReal: '$150,000',
      additionalWorkAfterFireMonths: '12',
    }
    draft.additionalWorkEnabled = true
    const prepared = prepareFireInputs(exampleInputs, draft)
    expect(prepared.valid).toBe(true)
    if (!prepared.valid) return
    expect(prepared.inputs.nonSuper.balance).toBe(250_000)
    expect(prepared.inputs.assumptions).toEqual({
      inflation: 0.03,
      nonSuperNominalReturnAfterTaxFees: 0.06125,
      superAccumulationNominalReturnAfterTaxFees: 0.07,
      superRetirementNominalReturnAfterTaxFees: 0.06,
      targetAge: 96,
      targetEndingBalanceReal: 150_000,
      additionalWorkAfterFireMonths: 12,
    })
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
