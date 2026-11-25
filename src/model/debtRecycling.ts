import type {
  DebtRecyclingTransition,
  MortgageDebtState,
} from '../types/debtRecycling'

/** Absolute nominal tolerance used only to remove floating-point debt residue. */
export const DEBT_BALANCE_EPSILON = 1e-7

export function isEffectivelyZeroDebt(value: number): boolean {
  return Math.abs(value) <= DEBT_BALANCE_EPSILON
}

export function hasMeaningfulDebt(value: number): boolean {
  return value > DEBT_BALANCE_EPSILON
}

export function normalizeDebtBalance(value: number): number {
  return isEffectivelyZeroDebt(value) ? 0 : value
}

export function normalizeMortgageDebtState(
  state: MortgageDebtState,
): MortgageDebtState {
  return {
    ...state,
    privateDebt: normalizeDebtBalance(state.privateDebt),
    deductibleDebt: normalizeDebtBalance(state.deductibleDebt),
  }
}

function validateState(state: MortgageDebtState): void {
  for (const [name, value] of Object.entries(state)) {
    if (!Number.isFinite(value) || value < 0) {
      throw new RangeError(`${name} must be finite and not negative`)
    }
  }
}

export function recycleDebt(
  debtState: MortgageDebtState,
  recyclingAmount: number,
): DebtRecyclingTransition {
  validateState(debtState)

  if (!Number.isFinite(recyclingAmount) || recyclingAmount < 0) {
    throw new RangeError('recyclingAmount must be finite and not negative')
  }
  if (recyclingAmount > debtState.privateDebt) {
    throw new RangeError('recyclingAmount must not exceed private debt')
  }

  return {
    debtState: normalizeMortgageDebtState({
      privateDebt: debtState.privateDebt - recyclingAmount,
      deductibleDebt: debtState.deductibleDebt + recyclingAmount,
      offset: debtState.offset,
    }),
    recyclingAmount,
    investmentAmount: recyclingAmount,
  }
}

export function reverseDebtRecycling(
  debtState: MortgageDebtState,
  amount: number,
): MortgageDebtState {
  validateState(debtState)

  if (!Number.isFinite(amount) || amount < 0) {
    throw new RangeError('reversal amount must be finite and not negative')
  }
  if (amount > debtState.deductibleDebt) {
    throw new RangeError('reversal amount must not exceed deductible debt')
  }

  return normalizeMortgageDebtState({
    ...debtState,
    privateDebt: debtState.privateDebt + amount,
    deductibleDebt: debtState.deductibleDebt - amount,
  })
}

export function recycleDebtFromPool(
  debtState: MortgageDebtState,
  recyclingPool: number,
  recyclingAmount: number,
): DebtRecyclingTransition {
  validateState(debtState)

  if (!Number.isFinite(recyclingPool) || recyclingPool < 0) {
    throw new RangeError('recyclingPool must be finite and not negative')
  }
  if (recyclingPool > debtState.offset) {
    throw new RangeError('recyclingPool must not exceed offset')
  }
  if (recyclingAmount > recyclingPool) {
    throw new RangeError('recyclingAmount must not exceed recycling pool')
  }

  const transition = recycleDebt(debtState, recyclingAmount)
  return {
    ...transition,
    debtState: {
      ...transition.debtState,
      offset: debtState.offset - recyclingAmount,
    },
  }
}
