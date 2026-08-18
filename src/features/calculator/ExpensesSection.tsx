import { useEffect, useRef } from 'react'

import type { InputValidationError } from '../../engine'
import { MoneyInput, NumberInput } from './NumericInput'
import {
  annualiseExpenseAmount,
  createExpenseDraft,
  nextExpenseId,
  type ExpenseDraft,
  type ExpenseFrequency,
  type HouseholdDraft,
} from './householdDraft'

export function ExpensesSection({ draft, onChange, validationErrors }: {
  draft: HouseholdDraft
  onChange: (draft: HouseholdDraft) => void
  validationErrors: readonly InputValidationError[]
}) {
  const focusAfterAdd = useRef<string | null>(null)

  useEffect(() => {
    if (focusAfterAdd.current === null) return
    document.getElementById(focusAfterAdd.current)?.focus()
    focusAfterAdd.current = null
  }, [draft.expenses.length])

  const addExpense = () => {
    const id = nextExpenseId(draft.expenses)
    focusAfterAdd.current = `expense-${id}-name`
    onChange({ ...draft, expenses: [...draft.expenses, createExpenseDraft(id)] })
  }

  const removeExpense = (index: number) => {
    const next = draft.expenses.filter((_, itemIndex) => itemIndex !== index)
    onChange({ ...draft, expenses: next })
    requestAnimationFrame(() => {
      const target = next[Math.min(index, next.length - 1)]
      if (target !== undefined) document.getElementById(`expense-${target.id}-name`)?.focus()
      else document.getElementById('add-expense')?.focus()
    })
  }

  return (
    <section className="input-panel" aria-labelledby="expenses-heading">
      <header className="input-panel__header">
        <p className="eyebrow">Inputs / Expenses</p>
        <h2 id="expenses-heading">Expenses</h2>
        <p>Enter household spending in today&apos;s dollars.</p>
      </header>
      <p className="expense-guidance">Do not include mortgage repayments here. They are modelled separately under Mortgage.</p>

      {draft.expenses.length === 0 ? (
        <p className="expense-empty">No expenses added.</p>
      ) : (
        <div className="expense-list">
          {draft.expenses.map((expense, index) => (
            <ExpenseEditor
              key={expense.id}
              expense={expense}
              index={index}
              onChange={(updated) => onChange({
                ...draft,
                expenses: draft.expenses.map((item, itemIndex) => itemIndex === index ? updated : item),
              })}
              onRemove={() => removeExpense(index)}
              validationErrors={validationErrors}
            />
          ))}
        </div>
      )}

      <button id="add-expense" className="text-action expense-add" type="button" onClick={addExpense}>
        + Add expense
      </button>
    </section>
  )
}

function ExpenseEditor({ expense, index, onChange, onRemove, validationErrors }: {
  expense: ExpenseDraft
  index: number
  onChange: (expense: ExpenseDraft) => void
  onRemove: () => void
  validationErrors: readonly InputValidationError[]
}) {
  const id = (field: string) => `expense-${expense.id}-${field}`
  const set = <K extends keyof ExpenseDraft>(field: K, value: ExpenseDraft[K]) =>
    onChange({ ...expense, [field]: value })
  const errorFor = (field: keyof ExpenseDraft | 'annualAmount') =>
    validationErrors.find(({ path }) => path === `expenses[${index}].${field}`)
  const name = expense.name.trim() || `Expense ${index + 1}`
  const removeLabel = expense.name.trim() === ''
    ? `Remove expense ${index + 1}`
    : `Remove ${expense.name.trim()} expense`
  const annualEquivalent = annualiseExpenseAmount(expense.amount, expense.frequency)

  return (
    <fieldset className="expense-item">
      <legend className="sr-only">{name}</legend>
      <div className="expense-item__primary">
        <div className="expense-field expense-field--name">
          <label htmlFor={id('name')}>Expense</label>
          <input id={id('name')} type="text" value={expense.name} onChange={(event) => set('name', event.target.value)} />
        </div>
        <div className="expense-field expense-field--amount">
          <label htmlFor={id('amount')}>Amount</label>
          <MoneyInput id={id('amount')} value={expense.amount} onChange={(value) => set('amount', value)} invalid={errorFor('annualAmount') !== undefined} describedBy={errorFor('annualAmount') === undefined ? undefined : id('annual-amount-error')} />
          {errorFor('annualAmount') !== undefined && <p className="field-error" id={id('annual-amount-error')}>{errorFor('annualAmount')!.message}</p>}
        </div>
        <div className="expense-field expense-field--frequency">
          <label htmlFor={id('frequency')}>Frequency</label>
          <select id={id('frequency')} value={expense.frequency} onChange={(event) => set('frequency', event.target.value as ExpenseFrequency)}>
            <option value="weekly">Weekly</option>
            <option value="fortnightly">Fortnightly</option>
            <option value="monthly">Monthly</option>
            <option value="annual">Annual</option>
          </select>
        </div>
        <button className="expense-remove" type="button" onClick={onRemove} aria-label={removeLabel}>Remove</button>
      </div>

      {expense.frequency !== 'annual' && annualEquivalent !== null && (
        <p className="expense-equivalent">Equivalent to {formatMoney(annualEquivalent)}/year</p>
      )}

      <div className="expense-field expense-field--category">
        <label htmlFor={id('category')}>Category <span>(optional)</span></label>
        <input id={id('category')} type="text" value={expense.category} onChange={(event) => set('category', event.target.value)} />
      </div>

      <details className="advanced-disclosure expense-advanced">
        <summary>Advanced</summary>
        <div className="advanced-fields">
          <ExpenseNumberField id={id('inflation-multiplier')} label="Inflation multiplier" value={expense.inflationMultiplier} onChange={(value) => set('inflationMultiplier', value)} error={errorFor('inflationMultiplier')} help="1 follows inflation, 0 remains nominally fixed." />
          <ExpenseNumberField id={id('retirement-multiplier')} label="Retirement multiplier" value={expense.retirementMultiplier} onChange={(value) => set('retirementMultiplier', value)} error={errorFor('retirementMultiplier')} help="Applied after retirement; for example, 0.8 means 20% lower." />
          <ExpenseDateField id={id('start-date')} label="Start date" value={expense.startDate} onChange={(value) => set('startDate', value)} error={errorFor('startDate')} help="Blank means effective from the projection start." />
          <ExpenseDateField id={id('end-date')} label="End date" value={expense.endDate} onChange={(value) => set('endDate', value)} error={errorFor('endDate')} help="Blank means no end date." />
        </div>
      </details>
    </fieldset>
  )
}

function formatMoney(value: number): string {
  return new Intl.NumberFormat('en-AU', {
    style: 'currency',
    currency: 'AUD',
    maximumFractionDigits: 0,
  }).format(value)
}

function ExpenseNumberField({ id, label, value, onChange, error, help }: {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  error?: InputValidationError
  help: string
}) {
  return <div className="field-row"><label htmlFor={id}>{label}</label><div className="field-control"><NumberInput id={id} value={value} onChange={onChange} invalid={error !== undefined} describedBy={`${id}-help${error === undefined ? '' : ` ${id}-error`}`} /><p className="field-help" id={`${id}-help`}>{help}</p>{error !== undefined && <p className="field-error" id={`${id}-error`}>{error.message}</p>}</div></div>
}

function ExpenseDateField({ id, label, value, onChange, error, help }: {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  error?: InputValidationError
  help: string
}) {
  return <div className="field-row"><label htmlFor={id}>{label}</label><div className="field-control"><input id={id} type="date" value={value} onChange={(event) => onChange(event.target.value)} aria-invalid={error !== undefined || undefined} aria-describedby={`${id}-help${error === undefined ? '' : ` ${id}-error`}`} /><p className="field-help" id={`${id}-help`}>{help}</p>{error !== undefined && <p className="field-error" id={`${id}-error`}>{error.message}</p>}</div></div>
}
