import type { ExpenseItem, ISODate, MortgageInput } from '../types/inputs'
import {
  buildAccessibilityPeriods,
  type AccessibleSuperPoint,
  type PersonSuperAccessDate,
} from './accessibilityPeriods'
import { addCalendarMonths, calendarMonthsBetween, isFirstDayOfMonth } from './dates'
import { calculateMortgageMonth, releaseExcessMortgageOffset } from './debt'
import { calculateHouseholdExpensesForMonth } from './expenses'
import {
  presentValueOfEndOfMonthCashFlowsThroughSchedule,
} from './presentValue'

export interface PreSuperDebtState {
  debtId: string
  openingPrincipalBalanceNominal: number
  mortgageExcessOffsetNominal?: number
}

export interface PreSuperCapitalInput {
  candidateRetirementMonth: ISODate
  projectionEndDate: ISODate
  asOfDate: ISODate
  personSuperAccessDates: readonly PersonSuperAccessDate[]
  expenses: readonly ExpenseItem[]
  debts: readonly MortgageInput[]
  debtStates: readonly PreSuperDebtState[]
  annualInflationRate: number
  nominalMonthlyNonSuperReturns: readonly number[]
}

export interface PreSuperCapitalResult {
  firstAccessibleSuperPointAtCandidate: AccessibleSuperPoint
  preSuperLivingCashFlowsNominal: readonly number[]
  preSuperContinuedMortgageCashFlowsNominal: readonly number[]
  openingMortgagePayoffNominal: number
  preSuperLivingCapitalAtFire: number
  preSuperMortgageCapitalAtFire: number
  totalPreSuperCapitalAtFire: number
}

export function calculatePreSuperCapital(
  input: PreSuperCapitalInput,
): PreSuperCapitalResult {
  validateInput(input)

  const firstAccess = buildAccessibilityPeriods(
    input.candidateRetirementMonth,
    input.personSuperAccessDates,
  ).firstAccessibleSuperPointAtCandidate

  if (firstAccess === null) {
    throw new RangeError(
      'at least one person-specific super access date is required',
    )
  }

  const debtStateById = new Map(
    input.debtStates.map(({ debtId, openingPrincipalBalanceNominal }) => [
      debtId,
      openingPrincipalBalanceNominal,
    ]),
  )
  const accessAtRetirementOpening =
    firstAccess.month === input.candidateRetirementMonth &&
    firstAccess.instant === 'start_of_month'
  const openingMortgagePayoffNominal = accessAtRetirementOpening
    ? 0
    : input.debts.reduce(
        (total, debt) =>
          debt.mortgageAtRetirement === 'pay_off'
            ? total + Math.max(0, debtStateById.get(debt.id)! - (input.debtStates.find((state) => state.debtId === debt.id)?.mortgageExcessOffsetNominal ?? 0))
            : total,
        0,
      )
  const preAccessEndOfMonthCount = firstAccess.month > input.projectionEndDate
    ? calendarMonthsBetween(input.candidateRetirementMonth, input.projectionEndDate) + 1
    : calendarMonthsBetween(input.candidateRetirementMonth, firstAccess.month)
  const preSuperLivingCashFlowsNominal: number[] = []
  const preSuperContinuedMortgageCashFlowsNominal: number[] = []
  const excessOffsetByDebtId = new Map(
    input.debtStates.map(({ debtId, mortgageExcessOffsetNominal }) => [
      debtId,
      mortgageExcessOffsetNominal ?? 0,
    ]),
  )

  for (
    let monthOffset = 0;
    monthOffset < preAccessEndOfMonthCount;
    monthOffset += 1
  ) {
    const month = addCalendarMonths(
      input.candidateRetirementMonth,
      monthOffset,
    )
    const livingCashFlow = calculateHouseholdExpensesForMonth(
      input.expenses,
      input.asOfDate,
      month,
      input.annualInflationRate,
      true,
    ).totalNominalMonthlyCashFlow
    preSuperLivingCashFlowsNominal.push(livingCashFlow)

    let continuedMortgageCashFlow = 0
    for (const debt of input.debts) {
      if (debt.mortgageAtRetirement !== 'continue_repayments') continue

      const openingPrincipalBalance = debtStateById.get(debt.id)!
      const openingExcessOffset = excessOffsetByDebtId.get(debt.id)!
      const mortgageMonth = calculateMortgageMonth(
        debt,
        openingPrincipalBalance,
        openingExcessOffset,
      )
      const { retainedExcessOffset, releasedExcessOffset } = releaseExcessMortgageOffset(
        openingExcessOffset,
        debt.minimumRingfencedOffsetBalance,
        mortgageMonth.closingPrincipalBalance,
      )
      debtStateById.set(debt.id, mortgageMonth.closingPrincipalBalance)
      excessOffsetByDebtId.set(debt.id, retainedExcessOffset)
      continuedMortgageCashFlow += mortgageMonth.totalCashOutflow - releasedExcessOffset
    }
    preSuperContinuedMortgageCashFlowsNominal.push(
      continuedMortgageCashFlow,
    )
  }

  const preSuperLivingCapitalAtFire =
    presentValueOfEndOfMonthCashFlowsThroughSchedule(
      preSuperLivingCashFlowsNominal,
      input.nominalMonthlyNonSuperReturns.slice(0, preSuperLivingCashFlowsNominal.length),
    )
  const continuedMortgageCapitalAtFire =
    presentValueOfEndOfMonthCashFlowsThroughSchedule(
      preSuperContinuedMortgageCashFlowsNominal,
      input.nominalMonthlyNonSuperReturns.slice(0, preSuperContinuedMortgageCashFlowsNominal.length),
    )
  const openingPayoffCapitalAtFire = openingMortgagePayoffNominal
  const preSuperMortgageCapitalAtFire =
    openingPayoffCapitalAtFire + continuedMortgageCapitalAtFire
  const totalPreSuperCapitalAtFire =
    preSuperLivingCapitalAtFire + preSuperMortgageCapitalAtFire

  return {
    firstAccessibleSuperPointAtCandidate: firstAccess,
    preSuperLivingCashFlowsNominal,
    preSuperContinuedMortgageCashFlowsNominal,
    openingMortgagePayoffNominal,
    preSuperLivingCapitalAtFire,
    preSuperMortgageCapitalAtFire,
    totalPreSuperCapitalAtFire,
  }
}

function validateInput(input: PreSuperCapitalInput): void {
  if (!isFirstDayOfMonth(input.candidateRetirementMonth)) {
    throw new RangeError(
      'candidateRetirementMonth must be a first-of-month date',
    )
  }

  const debtIds = new Set(input.debts.map(({ id }) => id))
  const stateDebtIds = new Set(input.debtStates.map(({ debtId }) => debtId))
  if (
    debtIds.size !== stateDebtIds.size ||
    [...debtIds].some((debtId) => !stateDebtIds.has(debtId))
  ) {
    throw new RangeError('debtStates must match debts')
  }

  for (const state of input.debtStates) {
    if (
      !Number.isFinite(state.openingPrincipalBalanceNominal) ||
      state.openingPrincipalBalanceNominal < 0
    ) {
      throw new RangeError(
        'openingPrincipalBalanceNominal must be finite and non-negative',
      )
    }
  }
}
