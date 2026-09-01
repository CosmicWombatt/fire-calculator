import { describe, expect, it } from 'vitest'
import {
  addToNonSuperLedger,
  applyHouseholdReturnToNonSuperLedger,
  cloneNonSuperLedger,
  createNonSuperLedger,
  sumNonSuperLedger,
  withdrawFromNonSuperLedgerProRata,
} from '../../src/model/nonSuperLedger'
import { allocateRetirementWithdrawal } from '../../src/model/withdrawalPolicy'

describe('person-attributed non-super ledger', () => {
  it('creates one owner entry and attributes ordinary additions by configured ownership', () => {
    const opening = createNonSuperLedger(1_000, { older: 0.7, younger: 0.3 }, ['older', 'younger'])
    const closing = addToNonSuperLedger(opening, 100, { older: 0.25, younger: 0.75 })

    expect(opening).toEqual({ older: 700, younger: 300 })
    expect(closing).toEqual({ older: 725, younger: 375 })
    expect(sumNonSuperLedger(closing)).toBe(1_100)
  })

  it('reconciles asymmetric natural owner returns to the unchanged household scalar return', () => {
    const opening = { older: 80, younger: 20 }
    const naturalOwnerReturn = 80 * 0.01 + 20 * 0.02
    const legacyHouseholdReturn = 100 * (0.5 * 0.01 + 0.5 * 0.02)
    const closing = applyHouseholdReturnToNonSuperLedger(
      opening,
      legacyHouseholdReturn,
      { older: 0.01, younger: 0.02 },
    )

    expect(naturalOwnerReturn).toBeCloseTo(1.2, 12)
    expect(legacyHouseholdReturn).toBe(1.5)
    expect(sumNonSuperLedger(closing)).toBe(101.5)
    expect(closing.older! - opening.older).toBeCloseTo(1, 12)
    expect(closing.younger! - opening.younger).toBeCloseTo(0.5, 12)
  })

  it('keeps a zero-balance owner at zero through returns and pro-rata withdrawals', () => {
    const afterReturn = applyHouseholdReturnToNonSuperLedger(
      { older: 100, younger: 0 },
      1,
      { older: 0.01, younger: 0.25 },
    )
    const afterWithdrawal = withdrawFromNonSuperLedgerProRata(afterReturn, 50).balances

    expect(afterReturn).toEqual({ older: 101, younger: 0 })
    expect(afterWithdrawal.younger).toBe(0)
    expect(sumNonSuperLedger(afterWithdrawal)).toBe(51)
  })

  it('preserves reconciliation after return, addition, reserve split, and withdrawal transactions', () => {
    let ledger = createNonSuperLedger(10_000, { older: 0.6, younger: 0.4 }, ['older', 'younger'])
    ledger = applyHouseholdReturnToNonSuperLedger(ledger, 75, { older: 0.008, younger: 0.004 })
    ledger = addToNonSuperLedger(ledger, 425, { older: 0.6, younger: 0.4 })
    ledger = withdrawFromNonSuperLedgerProRata(ledger, 1_500).balances
    ledger = withdrawFromNonSuperLedgerProRata(ledger, 2_000).balances

    expect(sumNonSuperLedger(ledger)).toBe(7_000)
    expect(ledger.older! / ledger.younger!).toBeGreaterThan(1)
  })

  it('clones state at copy boundaries and never mutates the caller ledger', () => {
    const original = { older: 600, younger: 400 }
    const copied = cloneNonSuperLedger(original)
    const result = allocateRetirementWithdrawal({
      nonSuperInvestmentsBalance: 1_000,
      nonSuperBalanceByPersonNominal: copied,
      minimumRingfencedOffsetBalance: 0,
      people: [
        { personId: 'older', accumulationSuperBalance: 0, retirementPhaseSuperBalance: 0, isSuperAccessible: false },
        { personId: 'younger', accumulationSuperBalance: 0, retirementPhaseSuperBalance: 0, isSuperAccessible: false },
      ],
    }, 250)

    expect(original).toEqual({ older: 600, younger: 400 })
    expect(copied).not.toBe(original)
    expect(result.updatedBalances.nonSuperBalanceByPersonNominal).toEqual({ older: 450, younger: 300 })
    expect(sumNonSuperLedger(result.updatedBalances.nonSuperBalanceByPersonNominal!)).toBe(
      result.updatedBalances.nonSuperInvestmentsBalance,
    )
  })
})
