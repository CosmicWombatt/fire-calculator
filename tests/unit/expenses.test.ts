import { describe, expect, it } from 'vitest'

import {
  calculateExpenseForMonth,
  calculateExpenseNominalAnnualAmount,
  calculateHouseholdExpensesForMonth,
  doesExpenseApplyInMonth,
} from '../../src/model/expenses'
import type { ExpenseItem } from '../../src/types/inputs'

function expense(overrides: Partial<ExpenseItem> = {}): ExpenseItem {
  return {
    id: 'living',
    name: 'Living expenses',
    annualAmount: 12_000,
    ...overrides,
  }
}

describe('expense nominal escalation', () => {
  it('defaults inflationMultiplier to 1.0', () => {
    expect(
      calculateExpenseNominalAnnualAmount(
        expense(),
        '2026-01-01',
        '2027-01-01',
        0.03,
        false,
      ),
    ).toBeCloseTo(12_360, 10)
  })

  it('keeps an expense nominally fixed with inflationMultiplier 0', () => {
    expect(
      calculateExpenseNominalAnnualAmount(
        expense({ inflationMultiplier: 0 }),
        '2026-01-01',
        '2031-01-01',
        0.03,
        false,
      ),
    ).toBe(12_000)
  })

  it('supports inflationMultiplier values above 1', () => {
    // Growth is (1.1)^2 - 1 = 21%, so $12,000 becomes $14,520.
    expect(
      calculateExpenseNominalAnnualAmount(
        expense({ inflationMultiplier: 2 }),
        '2026-01-01',
        '2027-01-01',
        0.1,
        false,
      ),
    ).toBeCloseTo(14_520, 10)
  })

  it('escalates nominal expenses over multiple years without rounding', () => {
    // $12,000 * 1.05^3 = $13,891.50.
    expect(
      calculateExpenseNominalAnnualAmount(
        expense(),
        '2026-01-01',
        '2029-01-01',
        0.05,
        false,
      ),
    ).toBeCloseTo(13_891.5, 10)
  })

  it('uses the exact number of calendar months from the as-of month', () => {
    // Thirteen months of 3% effective annual growth gives this independently
    // calculated amount; a 12- or 14-month off-by-one produces a different value.
    expect(
      calculateExpenseNominalAnnualAmount(
        expense(),
        '2026-01-18',
        '2027-02-01',
        0.03,
        false,
      ),
    ).toBeCloseTo(12_390.483094385672, 10)
  })

  it('supports zero inflation', () => {
    expect(
      calculateExpenseNominalAnnualAmount(
        expense({ inflationMultiplier: 1.5 }),
        '2026-01-01',
        '2036-01-01',
        0,
        false,
      ),
    ).toBe(12_000)
  })

  it('applies retirementMultiplier only after retirement', () => {
    const item = expense({ retirementMultiplier: 0.8 })

    expect(
      calculateExpenseNominalAnnualAmount(
        item,
        '2026-01-01',
        '2026-01-01',
        0.03,
        false,
      ),
    ).toBe(12_000)
    expect(
      calculateExpenseNominalAnnualAmount(
        item,
        '2026-01-01',
        '2026-01-01',
        0.03,
        true,
      ),
    ).toBe(9_600)
  })
})

describe('expense month applicability', () => {
  it('starts an expense for an end-of-month payment when startDate is during the month', () => {
    const item = expense({ startDate: '2026-03-15' })

    expect(doesExpenseApplyInMonth(item, '2026-02-01')).toBe(false)
    expect(doesExpenseApplyInMonth(item, '2026-03-01')).toBe(true)
  })

  it('stops an expense when endDate is before the month-end payment', () => {
    expect(
      doesExpenseApplyInMonth(
        expense({ endDate: '2026-03-15' }),
        '2026-03-01',
      ),
    ).toBe(false)
    expect(
      doesExpenseApplyInMonth(
        expense({ endDate: '2026-03-31' }),
        '2026-03-01',
      ),
    ).toBe(true)
    expect(
      doesExpenseApplyInMonth(
        expense({ endDate: '2026-03-31' }),
        '2026-04-01',
      ),
    ).toBe(false)
  })

  it('returns zero cash flow when an expense does not apply', () => {
    expect(
      calculateExpenseForMonth(
        expense({ startDate: '2027-01-01' }),
        '2026-01-01',
        '2026-06-01',
        0.03,
        false,
      ),
    ).toEqual({
      expenseId: 'living',
      applies: false,
      nominalAnnualAmount: 0,
      nominalMonthlyCashFlow: 0,
    })
  })
})

describe('monthly household expenses', () => {
  it('divides annual amounts by 12 and sums multiple items', () => {
    const result = calculateHouseholdExpensesForMonth(
      [
        expense({ id: 'living', annualAmount: 12_000 }),
        expense({ id: 'travel', annualAmount: 6_000 }),
        expense({
          id: 'future',
          annualAmount: 24_000,
          startDate: '2027-01-01',
        }),
      ],
      '2026-01-01',
      '2026-01-01',
      0,
      false,
    )

    expect(result.totalNominalAnnualAmount).toBe(18_000)
    expect(result.totalNominalMonthlyCashFlow).toBe(1_500)
    expect(result.items.map((item) => item.nominalMonthlyCashFlow)).toEqual([
      1_000, 500, 0,
    ])
  })

  it('does not mutate expense inputs', () => {
    const items = Object.freeze([
      Object.freeze(expense({ retirementMultiplier: 0.8 })),
    ])

    calculateHouseholdExpensesForMonth(
      items,
      '2026-01-01',
      '2027-01-01',
      0.03,
      true,
    )

    expect(items[0]).toEqual(
      expense({ retirementMultiplier: 0.8 }),
    )
  })
})
