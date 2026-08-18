import { describe, expect, it } from 'vitest'

import {
  calculateExpenseForMonth,
  doesExpenseApplyInMonth,
} from '../../src/model/expenses'
import type { ExpenseItem } from '../../src/types/inputs'

function expense(overrides: Partial<ExpenseItem> = {}): ExpenseItem {
  return {
    id: 'boundary-expense',
    name: 'Boundary expense',
    annualAmount: 12_000,
    ...overrides,
  }
}

describe('expense start-date month boundaries', () => {
  it('includes an expense starting on the first day of the projection month', () => {
    expect(
      doesExpenseApplyInMonth(
        expense({ startDate: '2026-03-01' }),
        '2026-03-01',
      ),
    ).toBe(true)
  })

  it('includes an expense starting on the final day before its month-end cash flow', () => {
    expect(
      doesExpenseApplyInMonth(
        expense({ startDate: '2026-03-31' }),
        '2026-03-01',
      ),
    ).toBe(true)
  })

  it('excludes an expense starting on the first day of the next month', () => {
    expect(
      doesExpenseApplyInMonth(
        expense({ startDate: '2026-04-01' }),
        '2026-03-01',
      ),
    ).toBe(false)
  })

  it('handles a start date across a year boundary', () => {
    const item = expense({ startDate: '2027-01-01' })

    expect(doesExpenseApplyInMonth(item, '2026-12-01')).toBe(false)
    expect(doesExpenseApplyInMonth(item, '2027-01-01')).toBe(true)
  })
})

describe('expense end-date month boundaries', () => {
  it('excludes an expense that ends before the end-of-month transaction', () => {
    expect(
      doesExpenseApplyInMonth(
        expense({ endDate: '2026-03-30' }),
        '2026-03-01',
      ),
    ).toBe(false)
  })

  it('includes an expense ending exactly on the month-end transaction date', () => {
    expect(
      doesExpenseApplyInMonth(
        expense({ endDate: '2026-03-31' }),
        '2026-03-01',
      ),
    ).toBe(true)
  })

  it('excludes an expense in the month after its month-end end date', () => {
    expect(
      doesExpenseApplyInMonth(
        expense({ endDate: '2026-03-31' }),
        '2026-04-01',
      ),
    ).toBe(false)
  })

  it('uses the actual February month end in leap and non-leap years', () => {
    expect(
      doesExpenseApplyInMonth(
        expense({ endDate: '2024-02-29' }),
        '2024-02-01',
      ),
    ).toBe(true)
    expect(
      doesExpenseApplyInMonth(
        expense({ endDate: '2026-02-28' }),
        '2026-02-01',
      ),
    ).toBe(true)
  })
})

describe('end-of-month expense cash flow', () => {
  it('divides an independently calculated nominal annual amount by twelve', () => {
    // $12,000 in as-of real dollars escalates to $12,360 after one year at
    // 3%; the end-of-month cash flow is therefore exactly $1,030.
    expect(
      calculateExpenseForMonth(
        expense(),
        '2026-01-01',
        '2027-01-01',
        0.03,
        false,
      ),
    ).toEqual({
      expenseId: 'boundary-expense',
      applies: true,
      nominalAnnualAmount: 12_360,
      nominalMonthlyCashFlow: 1_030,
    })
  })

  it('requires projection month identifiers to be first-of-month dates', () => {
    expect(() =>
      calculateExpenseForMonth(
        expense(),
        '2026-01-01',
        '2026-03-31',
        0.03,
        false,
      ),
    ).toThrow(RangeError)
  })
})
