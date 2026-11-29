import {
  cloneNonSuperLedger,
  reconcileNonSuperLedger,
  withdrawFromNonSuperLedgerProRata,
  type NonSuperBalanceByPersonNominal,
} from './nonSuperLedger'

export interface PersonSuperWithdrawalState {
  personId: string
  retirementPhaseSuperBalance: number
  accumulationSuperBalance: number
  isSuperAccessible: boolean
}

export interface RetirementWithdrawalState {
  nonSuperInvestmentsBalance: number
  nonSuperBalanceByPersonNominal?: NonSuperBalanceByPersonNominal
  minimumRingfencedOffsetBalance: number
  people: readonly PersonSuperWithdrawalState[]
}

export type WithdrawalAccountType =
  | 'retirement_cash_reserve'
  | 'non_super'
  | 'retirement_phase_super'
  | 'accessible_accumulation_super'

export interface AccountWithdrawal {
  accountType: WithdrawalAccountType
  personId?: string
  amount: number
}

export interface RetirementWithdrawalResult {
  updatedBalances: RetirementWithdrawalState
  amountSuccessfullyFunded: number
  unfundedAmount: number
  withdrawals: readonly AccountWithdrawal[]
}

export type AccessibleAssetRemovalResult =
  | {
      success: true
      updatedBalances: RetirementWithdrawalState
      amountRemoved: number
      withdrawals: readonly AccountWithdrawal[]
    }
  | {
      success: false
      updatedBalances: RetirementWithdrawalState
      amountRemoved: 0
      unfundedRemovalAmount: number
      accessibleAssetsAvailable: number
      withdrawals: readonly []
    }

export function allocateRetirementWithdrawal(
  state: RetirementWithdrawalState,
  requiredCash: number,
  nonSuperWithdrawnByPerson?: Record<string, number>,
): RetirementWithdrawalResult {
  validateState(state)
  assertNonNegativeFinite(requiredCash, 'requiredCash')

  const updatedBalances = cloneState(state)
  const withdrawals: AccountWithdrawal[] = []
  let remaining = requiredCash
  const nonSuperWithdrawal = Math.min(
    updatedBalances.nonSuperInvestmentsBalance,
    remaining,
  )
  if (nonSuperWithdrawal > 0) {
    updatedBalances.nonSuperInvestmentsBalance -= nonSuperWithdrawal
    if (updatedBalances.nonSuperBalanceByPersonNominal !== undefined) {
      const openingByPerson = updatedBalances.nonSuperBalanceByPersonNominal
      updatedBalances.nonSuperBalanceByPersonNominal =
        reconcileNonSuperLedger(
          withdrawFromNonSuperLedgerProRata(
            openingByPerson,
            nonSuperWithdrawal,
          ).balances,
          updatedBalances.nonSuperInvestmentsBalance,
          updatedBalances.people.map(({ personId }) => personId),
        )
      if (nonSuperWithdrawnByPerson !== undefined) {
        for (const [id, opening] of Object.entries(openingByPerson)) {
          nonSuperWithdrawnByPerson[id] = opening - updatedBalances.nonSuperBalanceByPersonNominal[id]!
        }
      }
    }
    withdrawals.push({ accountType: 'non_super', amount: nonSuperWithdrawal })
    remaining -= nonSuperWithdrawal
  }

  for (const person of updatedBalances.people) {
    if (!person.isSuperAccessible) continue

    remaining = withdrawFromAccount(
      person,
      'retirementPhaseSuperBalance',
      remaining,
      withdrawals,
      {
        accountType: 'retirement_phase_super',
        personId: person.personId,
      },
    )
  }

  for (const person of updatedBalances.people) {
    if (!person.isSuperAccessible) continue

    remaining = withdrawFromAccount(
      person,
      'accumulationSuperBalance',
      remaining,
      withdrawals,
      {
        accountType: 'accessible_accumulation_super',
        personId: person.personId,
      },
    )
  }

  return {
    updatedBalances,
    amountSuccessfullyFunded: requiredCash - remaining,
    unfundedAmount: remaining,
    withdrawals,
  }
}

/**
 * Applies the solver's negative-gap removal atomically. An excessive removal
 * returns the unchanged state rather than partially removing accessible assets.
 */
export function removeFromAccessibleAssets(
  state: RetirementWithdrawalState,
  amountToRemove: number,
): AccessibleAssetRemovalResult {
  validateState(state)
  assertNonNegativeFinite(amountToRemove, 'amountToRemove')

  const accessibleAssetsAvailable = getAccessibleWithdrawalBalance(state)

  if (amountToRemove > accessibleAssetsAvailable) {
    return {
      success: false,
      updatedBalances: state,
      amountRemoved: 0,
      unfundedRemovalAmount: amountToRemove - accessibleAssetsAvailable,
      accessibleAssetsAvailable,
      withdrawals: [],
    }
  }

  const result = allocateRetirementWithdrawal(state, amountToRemove)

  return {
    success: true,
    updatedBalances: result.updatedBalances,
    amountRemoved: result.amountSuccessfullyFunded,
    withdrawals: result.withdrawals,
  }
}

export function getAccessibleWithdrawalBalance(
  state: RetirementWithdrawalState,
): number {
  validateState(state)

  return state.people.reduce(
    (total, person) =>
      person.isSuperAccessible
        ? total +
          person.retirementPhaseSuperBalance +
          person.accumulationSuperBalance
        : total,
    state.nonSuperInvestmentsBalance,
  )
}

function withdrawFromAccount<T extends object, K extends keyof T>(
  account: T,
  balanceKey: K,
  requiredAmount: number,
  withdrawals: AccountWithdrawal[],
  withdrawalIdentity: Omit<AccountWithdrawal, 'amount'>,
): number {
  if (requiredAmount === 0) return 0

  const balance = account[balanceKey] as number
  const amount = Math.min(balance, requiredAmount)

  if (amount > 0) {
    account[balanceKey] = (balance - amount) as T[K]
    withdrawals.push({ ...withdrawalIdentity, amount })
  }

  return requiredAmount - amount
}

function cloneState(
  state: RetirementWithdrawalState,
): RetirementWithdrawalState & { people: PersonSuperWithdrawalState[] } {
  return {
    nonSuperInvestmentsBalance: state.nonSuperInvestmentsBalance,
    ...(state.nonSuperBalanceByPersonNominal === undefined ? {} : {
      nonSuperBalanceByPersonNominal: cloneNonSuperLedger(
        state.nonSuperBalanceByPersonNominal,
      ),
    }),
    minimumRingfencedOffsetBalance: state.minimumRingfencedOffsetBalance,
    people: state.people.map((person) => ({ ...person })),
  }
}

function validateState(state: RetirementWithdrawalState): void {
  assertNonNegativeFinite(
    state.nonSuperInvestmentsBalance,
    'nonSuperInvestmentsBalance',
  )
  if (state.nonSuperBalanceByPersonNominal !== undefined) {
    reconcileNonSuperLedger(
      state.nonSuperBalanceByPersonNominal,
      state.nonSuperInvestmentsBalance,
      state.people.map(({ personId }) => personId),
    )
  }
  assertNonNegativeFinite(
    state.minimumRingfencedOffsetBalance,
    'minimumRingfencedOffsetBalance',
  )

  const personIds = new Set<string>()
  for (const person of state.people) {
    if (personIds.has(person.personId)) {
      throw new RangeError(`duplicate personId: ${person.personId}`)
    }
    personIds.add(person.personId)
    assertNonNegativeFinite(
      person.retirementPhaseSuperBalance,
      'retirementPhaseSuperBalance',
    )
    assertNonNegativeFinite(
      person.accumulationSuperBalance,
      'accumulationSuperBalance',
    )
  }
}

function assertNonNegativeFinite(value: number, name: string): void {
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError(`${name} must be a finite non-negative number`)
  }
}
