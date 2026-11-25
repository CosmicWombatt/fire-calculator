import type { ISODate } from '../types/inputs'

export const NATIONAL_REAL_WAGE_GROWTH = 0.012

export function roundDownToIncrement(value: number, increment: number): number {
  const steps = value / increment
  const nearest = Math.round(steps)
  // Division can put an exact multiple just below its integer step.
  const wholeSteps = Math.abs(steps - nearest) <= Math.abs(steps) * Number.EPSILON
    ? nearest
    : Math.floor(steps)
  return wholeSteps * increment
}

export const roundToIncrement = (value: number, increment: number): number =>
  Math.round(value / increment) * increment

function financialYear(date: ISODate): number {
  const [year, month] = date.split('-').map(Number)
  return year! - (month! < 7 ? 1 : 0)
}

export function julyAdjustmentCount(after: ISODate, through: ISODate): number {
  return Math.max(0, financialYear(through) - financialYear(after))
}

export function annualFactor(rate: number, periods: number): number {
  return Math.pow(1 + rate, Math.max(0, periods))
}

function pensionAdjustmentsThrough(date: ISODate): number {
  const year = Number(date.slice(0, 4))
  const monthAndDay = date.slice(5)
  const march = monthAndDay >= '03-20' ? 1 : 0
  const september = monthAndDay >= '09-20' ? 1 : 0
  return year * 2 + march + september
}

export function pensionAdjustmentCount(after: ISODate, through: ISODate): number {
  return Math.max(0, pensionAdjustmentsThrough(through) - pensionAdjustmentsThrough(after))
}
