import { useEffect, useRef } from 'react'

import type { InputValidationError } from '../../engine'
import { MoneyInput, PercentInput } from './NumericInput'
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
  const modelsMortgage = draft.yourHome === 'ownWithMortgage' && draft.mortgage !== null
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
        <p className="eyebrow">Your situation / Spending</p>
        <h2 id="expenses-heading">Spending</h2>
        <p>Enter your living costs in today&apos;s dollars.{modelsMortgage && ' Enter mortgage repayments separately under Mortgage.'}</p>
      </header>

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
  const showAnnualEquivalent = expense.frequency !== 'annual' && annualEquivalent !== null

  return (
    <fieldset className="expense-item" aria-describedby={showAnnualEquivalent ? id('equivalent') : undefined}>
      <legend className="sr-only">{name}</legend>
      <div className="expense-item__primary">
        <div className="expense-field expense-field--name">
          <label htmlFor={id('name')}>Expense name</label>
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

      {showAnnualEquivalent && (
        <p className="expense-equivalent" id={id('equivalent')}>Equivalent to {formatMoney(annualEquivalent)}/year</p>
      )}

      <div className="expense-field expense-field--category">
        <label htmlFor={id('category')}>Category <span>(optional)</span></label>
        <input id={id('category')} type="text" value={expense.category} aria-describedby={id('category-help')} onChange={(event) => set('category', event.target.value)} />
        <p className="field-help" id={id('category-help')}>Used only to organise your expense list.</p>
      </div>

      <details className="advanced-disclosure expense-advanced">
        <summary>Advanced</summary>
        <div className="advanced-fields">
          <fieldset className="expense-behaviour">
            <legend>How this expense changes over time</legend>
            {([
              ['inflation', 'Keeps pace with inflation'],
              ['fixed', 'Stays at the same dollar amount'],
              ['custom', 'Custom'],
            ] as const).map(([value, label]) => (
              <label key={value}>
                <input type="radio" name={id('inflation-behaviour')} checked={expense.inflationBehaviour === value} onChange={() => set('inflationBehaviour', value)} />
                <span>{label}</span>
              </label>
            ))}
          </fieldset>
          {expense.inflationBehaviour === 'custom' && (
            <ExpensePercentField id={id('inflation-percent')} label="Inflation applied" value={expense.customInflationPercent} onChange={(value) => set('customInflationPercent', value)} error={errorFor('inflationMultiplier')} help="100% follows inflation fully; 50% grows at about half the inflation rate." />
          )}
          <ExpensePercentField id={id('retirement-percent')} label="Spending in retirement" value={expense.retirementPercent} onChange={(value) => set('retirementPercent', value)} error={errorFor('retirementMultiplier')} help="100% keeps this expense as it was before retirement; 80% models 20% less in retirement." />
          <ExpenseDateField id={id('start-date')} label="Starts" value={expense.startDate} onChange={(value) => set('startDate', value)} error={errorFor('startDate')} help="Leave blank if this expense applies from today." />
          <ExpenseDateField id={id('end-date')} label="Ends" value={expense.endDate} onChange={(value) => set('endDate', value)} error={errorFor('endDate')} help="Leave blank if this expense continues for the rest of the plan." />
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

function ExpensePercentField({ id, label, value, onChange, error, help }: {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  error?: InputValidationError
  help: string
}) {
  return <div className="field-row"><label htmlFor={id}>{label}</label><div className="field-control"><PercentInput id={id} value={value} onChange={onChange} invalid={error !== undefined} describedBy={`${id}-help${error === undefined ? '' : ` ${id}-error`}`} /><p className="field-help" id={`${id}-help`}>{help}</p>{error !== undefined && <p className="field-error" id={`${id}-error`}>{error.message}</p>}</div></div>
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
