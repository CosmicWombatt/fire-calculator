import { describe, expect, it } from 'vitest'

import {
  allocateRetirementWithdrawal,
  removeFromAccessibleAssets,
  type RetirementWithdrawalState,
} from '../../src/model/withdrawalPolicy'

const state = (
  overrides: Partial<RetirementWithdrawalState> = {},
): RetirementWithdrawalState => ({
  nonSuperInvestmentsBalance: 1_000,
  minimumRingfencedOffsetBalance: 500,
  people: [
    {
      personId: 'person-a',
      retirementPhaseSuperBalance: 2_000,
      accumulationSuperBalance: 3_000,
      isSuperAccessible: true,
    },
  ],
  ...overrides,
})

describe('allocateRetirementWithdrawal', () => {
  it('uses non-super investments first when sufficient', () => {
    const result = allocateRetirementWithdrawal(state(), 600)

    expect(result).toMatchObject({
      amountSuccessfullyFunded: 600,
      unfundedAmount: 0,
      withdrawals: [{ accountType: 'non_super', amount: 600 }],
      updatedBalances: { nonSuperInvestmentsBalance: 400 },
    })
  })

  it('exhausts non-super then uses retirement-phase super', () => {
    const result = allocateRetirementWithdrawal(state(), 1_600)

    expect(result.withdrawals).toEqual([
      { accountType: 'non_super', amount: 1_000 },
      {
        accountType: 'retirement_phase_super',
        personId: 'person-a',
        amount: 600,
      },
    ])
    expect(result.updatedBalances.people[0]).toMatchObject({
      retirementPhaseSuperBalance: 1_400,
      accumulationSuperBalance: 3_000,
    })
  })

  it('uses accessible accumulation super after retirement-phase super', () => {
    const result = allocateRetirementWithdrawal(state(), 4_000)

    expect(result.withdrawals).toEqual([
      { accountType: 'non_super', amount: 1_000 },
      {
        accountType: 'retirement_phase_super',
        personId: 'person-a',
        amount: 2_000,
      },
      {
        accountType: 'accessible_accumulation_super',
        personId: 'person-a',
        amount: 1_000,
      },
    ])
  })

  it('does not use an inaccessible younger spouse super balance', () => {
    const result = allocateRetirementWithdrawal(
      state({
        nonSuperInvestmentsBalance: 100,
        people: [
          {
            personId: 'person-a',
            retirementPhaseSuperBalance: 200,
            accumulationSuperBalance: 0,
            isSuperAccessible: true,
          },
          {
            personId: 'person-b',
            retirementPhaseSuperBalance: 0,
            accumulationSuperBalance: 10_000,
            isSuperAccessible: false,
          },
        ],
      }),
      500,
    )

    expect(result.amountSuccessfullyFunded).toBe(300)
    expect(result.unfundedAmount).toBe(200)
    expect(result.updatedBalances.people[1].accumulationSuperBalance).toBe(
      10_000,
    )
  })

  it('never uses ring-fenced cash and reports a partial unfunded cash flow', () => {
    const result = allocateRetirementWithdrawal(
      state({ nonSuperInvestmentsBalance: 100, people: [] }),
      400,
    )

    expect(result).toMatchObject({
      amountSuccessfullyFunded: 100,
      unfundedAmount: 300,
      updatedBalances: {
        nonSuperInvestmentsBalance: 0,
        minimumRingfencedOffsetBalance: 500,
      },
    })
  })

  it('keeps person accounts separate while spreading withdrawals', () => {
    const result = allocateRetirementWithdrawal(
      state({
        nonSuperInvestmentsBalance: 0,
        people: [
          {
            personId: 'person-a',
            retirementPhaseSuperBalance: 100,
            accumulationSuperBalance: 0,
            isSuperAccessible: true,
          },
          {
            personId: 'person-b',
            retirementPhaseSuperBalance: 200,
            accumulationSuperBalance: 0,
            isSuperAccessible: true,
          },
        ],
      }),
      250,
    )

    expect(result.updatedBalances.people).toMatchObject([
      { personId: 'person-a', retirementPhaseSuperBalance: 0 },
      { personId: 'person-b', retirementPhaseSuperBalance: 50 },
    ])
  })
})

describe('removeFromAccessibleAssets', () => {
  it('uses the normal allocation order for a negative-gap removal', () => {
    const result = removeFromAccessibleAssets(state(), 3_500)

    expect(result.success).toBe(true)
    expect(result).toMatchObject({
      amountRemoved: 3_500,
      updatedBalances: {
        nonSuperInvestmentsBalance: 0,
        people: [
          {
            retirementPhaseSuperBalance: 0,
            accumulationSuperBalance: 2_500,
          },
        ],
      },
    })
  })

  it('fails atomically when removal exceeds accessible assets', () => {
    const original = state()
    const result = removeFromAccessibleAssets(original, 6_001)

    expect(result).toEqual({
      success: false,
      updatedBalances: original,
      amountRemoved: 0,
      unfundedRemovalAmount: 1,
      accessibleAssetsAvailable: 6_000,
      withdrawals: [],
    })
    expect(original.nonSuperInvestmentsBalance).toBe(1_000)
    expect(original.people[0].retirementPhaseSuperBalance).toBe(2_000)
  })

  it('allows removal exactly equal to all accessible assets', () => {
    const result = removeFromAccessibleAssets(state(), 6_000)

    expect(result.success).toBe(true)
    expect(result).toMatchObject({
      amountRemoved: 6_000,
      updatedBalances: {
        nonSuperInvestmentsBalance: 0,
        minimumRingfencedOffsetBalance: 500,
        people: [
          {
            retirementPhaseSuperBalance: 0,
            accumulationSuperBalance: 0,
          },
        ],
      },
    })
  })

  it('does not mutate input state during a successful removal', () => {
    const original = state()

    removeFromAccessibleAssets(original, 3_500)

    expect(original).toEqual(state())
  })
})
