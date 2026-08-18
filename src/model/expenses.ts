import type { ExpenseItem, ISODate } from '../types/inputs'
import {
  calendarMonthsBetween,
  compareISODates,
  firstDayOfMonth,
  isFirstDayOfMonth,
  lastDayOfMonth,
} from './dates'
import { toNominalAtDate } from './money'

export interface ExpenseMonthResult {
  expenseId: string
  applies: boolean
  nominalAnnualAmount: number
  nominalMonthlyCashFlow: number
}

export interface HouseholdExpenseMonthResult {
  items: ExpenseMonthResult[]
  totalNominalAnnualAmount: number
  totalNominalMonthlyCashFlow: number
}

function requireFinite(value: number, name: string): void {
  if (!Number.isFinite(value)) {
    throw new RangeError(`${name} must be finite`)
  }
}

function requireProjectionMonth(projectionMonth: ISODate): void {
  if (!isFirstDayOfMonth(projectionMonth)) {
    throw new RangeError('projectionMonth must be a first-of-month date')
  }
}

export function doesExpenseApplyInMonth(
  expense: ExpenseItem,
  projectionMonth: ISODate,
): boolean {
  requireProjectionMonth(projectionMonth)
  const monthEnd = lastDayOfMonth(projectionMonth)

  if (
    expense.startDate !== undefined &&
    compareISODates(expense.startDate, monthEnd) > 0
  ) {
    return false
  }

  if (
    expense.endDate !== undefined &&
    compareISODates(expense.endDate, monthEnd) < 0
  ) {
    return false
  }

  return true
}

export function calculateExpenseNominalAnnualAmount(
  expense: ExpenseItem,
  asOfDate: ISODate,
  projectionMonth: ISODate,
  annualInflationRate: number,
  hasRetired: boolean,
): number {
  requireProjectionMonth(projectionMonth)
  requireFinite(expense.annualAmount, 'expense.annualAmount')
  requireFinite(annualInflationRate, 'annualInflationRate')

  const inflationMultiplier = expense.inflationMultiplier ?? 1
  const retirementMultiplier = hasRetired
    ? (expense.retirementMultiplier ?? 1)
    : 1
  requireFinite(inflationMultiplier, 'expense.inflationMultiplier')
  requireFinite(retirementMultiplier, 'expense.retirementMultiplier')

  if (annualInflationRate <= -1) {
    throw new RangeError('annualInflationRate must be greater than -1')
  }

  const expenseNominalGrowth =
    (1 + annualInflationRate) ** inflationMultiplier - 1
  requireFinite(expenseNominalGrowth, 'expenseNominalGrowth')

  const monthsFromAsOfDate = calendarMonthsBetween(
    firstDayOfMonth(asOfDate),
    projectionMonth,
  )
  const nominalAnnualAmount =
    toNominalAtDate(
      expense.annualAmount,
      monthsFromAsOfDate / 12,
      expenseNominalGrowth,
    ) * retirementMultiplier

  requireFinite(nominalAnnualAmount, 'nominalAnnualAmount')
  return nominalAnnualAmount
}

export function calculateExpenseForMonth(
  expense: ExpenseItem,
  asOfDate: ISODate,
  projectionMonth: ISODate,
  annualInflationRate: number,
  hasRetired: boolean,
): ExpenseMonthResult {
  const applies = doesExpenseApplyInMonth(expense, projectionMonth)

  if (!applies) {
    return {
      expenseId: expense.id,
      applies,
      nominalAnnualAmount: 0,
      nominalMonthlyCashFlow: 0,
    }
  }

  const nominalAnnualAmount = calculateExpenseNominalAnnualAmount(
    expense,
    asOfDate,
    projectionMonth,
    annualInflationRate,
    hasRetired,
  )

  return {
    expenseId: expense.id,
    applies,
    nominalAnnualAmount,
    nominalMonthlyCashFlow: nominalAnnualAmount / 12,
  }
}

export function calculateHouseholdExpensesForMonth(
  expenses: readonly ExpenseItem[],
  asOfDate: ISODate,
  projectionMonth: ISODate,
  annualInflationRate: number,
  hasRetired: boolean,
): HouseholdExpenseMonthResult {
  const items = expenses.map((expense) =>
    calculateExpenseForMonth(
      expense,
      asOfDate,
      projectionMonth,
      annualInflationRate,
      hasRetired,
    ),
  )
  const totalNominalAnnualAmount = items.reduce(
    (total, item) => total + item.nominalAnnualAmount,
    0,
  )
  const totalNominalMonthlyCashFlow = items.reduce(
    (total, item) => total + item.nominalMonthlyCashFlow,
    0,
  )

  requireFinite(totalNominalAnnualAmount, 'totalNominalAnnualAmount')
  requireFinite(totalNominalMonthlyCashFlow, 'totalNominalMonthlyCashFlow')

  return {
    items,
    totalNominalAnnualAmount,
    totalNominalMonthlyCashFlow,
  }
}
