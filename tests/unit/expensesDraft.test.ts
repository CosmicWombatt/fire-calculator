import { describe, expect, it } from 'vitest'

import { exampleInputs } from '../../src/features/calculator/exampleInputs'
import {
  annualiseExpenseAmount,
  createExpenseDraft,
  householdDraftFromInputs,
  nextExpenseId,
  prepareFireInputs,
} from '../../src/features/calculator/householdDraft'

describe('Expenses draft conversion', () => {
  it('maps existing expense fields into stable drafts', () => {
    const draft = householdDraftFromInputs({
      ...exampleInputs,
      expenses: [{
        id: 'travel', name: 'Travel', category: 'Lifestyle', annualAmount: 8_000.1,
        inflationMultiplier: 1.5, retirementMultiplier: 0.8,
        startDate: '2027-01-01', endDate: '2030-12-31',
      }],
    })
    expect(draft.expenses).toEqual([{
      id: 'travel', name: 'Travel', category: 'Lifestyle', amount: '8000.10', frequency: 'annual',
      inflationMultiplier: '1.5', retirementMultiplier: '0.8',
      inflationBehaviour: 'custom', customInflationPercent: '150', retirementPercent: '80',
      startDate: '2027-01-01', endDate: '2030-12-31',
    }])
  })

  it('maps drafts back to the exact ExpenseItem shape and blank defaults', () => {
    const draft = householdDraftFromInputs(exampleInputs)
    draft.expenses = [{
      id: 'health', name: 'Health', category: '', amount: '$3,200.10', frequency: 'annual',
      inflationMultiplier: '', retirementMultiplier: '', startDate: '', endDate: '',
      inflationBehaviour: 'inflation', customInflationPercent: '100', retirementPercent: '100',
    }, {
      id: 'travel', name: 'Travel', category: 'Lifestyle', amount: '8000', frequency: 'annual',
      inflationMultiplier: '1.5', retirementMultiplier: '0.8',
      inflationBehaviour: 'custom', customInflationPercent: '150', retirementPercent: '80',
      startDate: '2027-01-01', endDate: '2030-12-31',
    }]
    const prepared = prepareFireInputs(exampleInputs, draft)
    expect(prepared.valid).toBe(true)
    if (!prepared.valid) return
    expect(prepared.inputs.expenses).toEqual([
      { id: 'health', name: 'Health', annualAmount: 3_200.1, inflationMultiplier: 1, retirementMultiplier: 1 },
      { id: 'travel', name: 'Travel', category: 'Lifestyle', annualAmount: 8_000, inflationMultiplier: 1.5, retirementMultiplier: 0.8, startDate: '2027-01-01', endDate: '2030-12-31' },
    ])
  })

  it('converts plain-language expense controls to engine multipliers', () => {
    const draft = householdDraftFromInputs(exampleInputs)
    const expense = draft.expenses[0]!
    expense.inflationBehaviour = 'fixed'
    expense.retirementPercent = '80'
    let prepared = prepareFireInputs(exampleInputs, draft)
    expect(prepared.valid && prepared.inputs.expenses[0]).toMatchObject({ inflationMultiplier: 0, retirementMultiplier: 0.8 })

    expense.inflationBehaviour = 'custom'
    expense.customInflationPercent = '50'
    expense.retirementPercent = '100'
    prepared = prepareFireInputs(exampleInputs, draft)
    expect(prepared.valid && prepared.inputs.expenses[0]).toMatchObject({ inflationMultiplier: 0.5, retirementMultiplier: 1 })
  })

  it('supports adding and removing a middle draft without changing neighbours', () => {
    const first = { ...createExpenseDraft('expense-1'), name: 'First', amount: '1000', frequency: 'weekly' as const }
    const middle = { ...createExpenseDraft('expense-2'), name: 'Middle', amount: '2000', frequency: 'monthly' as const }
    const last = { ...createExpenseDraft('expense-3'), name: 'Last', amount: '3000', frequency: 'annual' as const }
    const expenses = [first, middle, last]
    expect(nextExpenseId(expenses)).toBe('expense-4')
    const remaining = expenses.filter(({ id }) => id !== middle.id)
    expect(remaining).toEqual([first, last])
    expect(remaining[1]).toBe(last)
    expect(remaining.map(({ frequency }) => frequency)).toEqual(['weekly', 'annual'])
  })

  it('maps blank annual amounts to zero and errors to the correct item index', () => {
    const draft = householdDraftFromInputs(exampleInputs)
    draft.expenses = [
      { ...createExpenseDraft('first'), amount: '' },
      { ...createExpenseDraft('second'), amount: '12.345' },
    ]
    const prepared = prepareFireInputs(exampleInputs, draft)
    expect(prepared.valid).toBe(false)
    if (prepared.valid) return
    expect(prepared.errors).toContainEqual({ code: 'NON_FINITE_NUMBER', path: 'expenses[1].annualAmount', message: 'Enter an amount.' })
  })

  it('annualises every supported UI frequency through one conversion helper', () => {
    expect(annualiseExpenseAmount('300', 'weekly')).toBe(15_600)
    expect(annualiseExpenseAmount('800', 'fortnightly')).toBe(20_800)
    expect(annualiseExpenseAmount('2000', 'monthly')).toBe(24_000)
    expect(annualiseExpenseAmount('30000', 'annual')).toBe(30_000)
    expect(annualiseExpenseAmount('300.10', 'weekly')).toBe(15_605.2)
    expect(annualiseExpenseAmount('12.345', 'weekly')).toBeNull()
  })

  it('sends the annualised Amount and Frequency combination to the engine', () => {
    const draft = householdDraftFromInputs(exampleInputs)
    draft.expenses = [{ ...createExpenseDraft('weekly'), amount: '300.10', frequency: 'weekly' }]
    const prepared = prepareFireInputs(exampleInputs, draft)
    expect(prepared.valid).toBe(true)
    if (prepared.valid) expect(prepared.inputs.expenses[0]!.annualAmount).toBe(15_605.2)
  })

  it('changes annualisation without rewriting the entered amount', () => {
    const expense = { ...createExpenseDraft('living'), amount: '300', frequency: 'weekly' as const }
    expect(annualiseExpenseAmount(expense.amount, expense.frequency)).toBe(15_600)
    const monthly = { ...expense, frequency: 'monthly' as const }
    expect(monthly.amount).toBe('300')
    expect(annualiseExpenseAmount(monthly.amount, monthly.frequency)).toBe(3_600)
  })
})
