import type {
  DebtRecyclingTransition,
  MortgageDebtState,
} from '../types/debtRecycling'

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
    debtState: {
      privateDebt: debtState.privateDebt - recyclingAmount,
      deductibleDebt: debtState.deductibleDebt + recyclingAmount,
      offset: debtState.offset,
    },
    recyclingAmount,
    investmentAmount: recyclingAmount,
  }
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
