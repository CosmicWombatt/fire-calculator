import { compareISODates } from '../model/dates'
import type { ISODate } from '../types/inputs'

export const NATIONAL_REAL_WAGE_GROWTH = 0.012

export const roundDownToIncrement = (value: number, increment: number): number =>
  Math.floor((value + Number.EPSILON) / increment) * increment

export const roundToIncrement = (value: number, increment: number): number =>
  Math.round(value / increment) * increment

export function financialYearIndex(date: ISODate): number {
  const [year, month] = date.split('-').map(Number)
  return year! - 2026 - (month! < 7 ? 1 : 0)
}

export function annualFactor(rate: number, periods: number): number {
  return Math.pow(1 + rate, Math.max(0, periods))
}

export function pensionAdjustmentCount(date: ISODate): number {
  let count = 0
  const [year] = date.split('-').map(Number)
  for (let current = 2026; current <= year!; current += 1) {
    if (compareISODates(date, `${current}-03-20`) >= 0 && current > 2026) count += 1
    if (compareISODates(date, `${current}-09-20`) >= 0) count += 1
  }
  return count
}
