import { describe, expect, it } from 'vitest'

import { australianRuleRepository } from '../../src/rules/repository'
import { superRules2026_27 } from '../../src/rules/super/2026-27'
import { getEarliestModelledSuperAccess } from '../../src/super/preservation'
import {
  calculateRetirementPhaseCommencement,
  retirementPhaseCommencementDate,
} from '../../src/super/retirementPhase'

const calculate = (
  eligibleSuper: number,
  householdRetirementDate = '2050-01-01' as const,
  personSuperAccessDate = '2050-01-01' as const,
) =>
  calculateRetirementPhaseCommencement(
    {
      personId: 'person-1',
      householdRetirementDate,
      personSuperAccessDate,
      eligibleSuper,
    },
    superRules2026_27,
  )

describe('retirementPhaseCommencementDate', () => {
  it('uses the super access date when retirement is before preservation access', () => {
    const access = getEarliestModelledSuperAccess('1990-09-17', '2048-01-01', australianRuleRepository, '2026-08-01')

    expect(
      retirementPhaseCommencementDate('2048-01-01', access.exactAccessDate),
    ).toBe('2050-09-17')
  })

  it('uses retirement when retirement is after preservation access', () => {
    const access = getEarliestModelledSuperAccess('1990-09-17', '2051-02-01', australianRuleRepository, '2026-08-01')

    expect(access.exactAccessDate).toBe('2051-02-01')
    expect(
      retirementPhaseCommencementDate('2051-02-01', access.exactAccessDate),
    ).toBe('2051-02-01')
  })

  it('selects the later exact date without relying on preservation helpers', () => {
    expect(
      retirementPhaseCommencementDate('2051-02-01', '2050-09-17'),
    ).toBe('2051-02-01')
    expect(
      retirementPhaseCommencementDate('2048-01-01', '2050-09-17'),
    ).toBe('2050-09-17')
  })
})

describe('calculateRetirementPhaseCommencement', () => {
  it('moves a balance $1 below the general transfer balance cap into retirement phase', () => {
    expect(calculate(2_099_999)).toMatchObject({
      status: 'calculated',
      transferBalanceCapApplied: 2_100_000,
      retirementPhaseOpeningBalance: 2_099_999,
      remainingAccumulationSuper: 0,
    })
  })

  it('moves a balance exactly at the cap into retirement phase', () => {
    expect(calculate(2_100_000)).toMatchObject({
      retirementPhaseOpeningBalance: 2_100_000,
      remainingAccumulationSuper: 0,
    })
  })

  it('keeps the amount $1 above the cap in accumulation phase', () => {
    expect(calculate(2_100_001)).toMatchObject({
      retirementPhaseOpeningBalance: 2_100_000,
      remainingAccumulationSuper: 1,
    })
  })

  it('uses a known remaining personal cap when supplied', () => {
    const result = calculateRetirementPhaseCommencement(
      {
        personId: 'person-1',
        householdRetirementDate: '2050-01-01',
        personSuperAccessDate: '2050-01-01',
        eligibleSuper: 800_000,
        transferBalanceCapBasis: {
          kind: 'known_remaining_cap',
          remainingPersonalTransferBalanceCap: 500_000,
        },
      },
      superRules2026_27,
    )

    expect(result).toMatchObject({
      status: 'calculated',
      transferBalanceCapApplied: 500_000,
      retirementPhaseOpeningBalance: 500_000,
      remainingAccumulationSuper: 300_000,
    })
  })

  it('keeps two people separate and applies their independent access dates', () => {
    const retirementDate = '2044-01-01' as const
    const firstAccess = getEarliestModelledSuperAccess(
      '1985-03-10',
      retirementDate,
      australianRuleRepository,
      '2026-08-01',
    )
    const secondAccess = getEarliestModelledSuperAccess(
      '1988-11-25',
      retirementDate,
      australianRuleRepository,
      '2026-08-01',
    )

    const first = calculateRetirementPhaseCommencement(
      {
        personId: 'first',
        householdRetirementDate: retirementDate,
        personSuperAccessDate: firstAccess.exactAccessDate,
        eligibleSuper: 1_000_000,
      },
      superRules2026_27,
    )
    const second = calculateRetirementPhaseCommencement(
      {
        personId: 'second',
        householdRetirementDate: retirementDate,
        personSuperAccessDate: secondAccess.exactAccessDate,
        eligibleSuper: 2_500_000,
      },
      superRules2026_27,
    )

    expect(first).toMatchObject({
      personId: 'first',
      retirementPhaseCommencementDate: '2045-03-10',
      retirementPhaseOpeningBalance: 1_000_000,
      remainingAccumulationSuper: 0,
    })
    expect(second).toMatchObject({
      personId: 'second',
      retirementPhaseCommencementDate: '2048-11-25',
      retirementPhaseOpeningBalance: 2_100_000,
      remainingAccumulationSuper: 400_000,
    })
  })

  it('returns a structured history-required result when prior usage is unknown', () => {
    const result = calculateRetirementPhaseCommencement(
      {
        personId: 'person-1',
        householdRetirementDate: '2050-01-01',
        personSuperAccessDate: '2050-01-01',
        eligibleSuper: 800_000,
        transferBalanceCapBasis: { kind: 'prior_usage_unknown' },
      },
      superRules2026_27,
    )

    expect(result).toEqual({
      status: 'transfer_balance_history_required',
      personId: 'person-1',
      retirementPhaseCommencementDate: '2050-01-01',
      eligibleSuper: 800_000,
      transferBalanceHistoryRequired: true,
    })
  })

  it('rejects invalid eligible balances and personal caps explicitly', () => {
    expect(() => calculate(-1)).toThrow(RangeError)
    expect(() =>
      calculateRetirementPhaseCommencement(
        {
          personId: 'person-1',
          householdRetirementDate: '2050-01-01',
          personSuperAccessDate: '2050-01-01',
          eligibleSuper: 100,
          transferBalanceCapBasis: {
            kind: 'known_remaining_cap',
            remainingPersonalTransferBalanceCap: Number.NaN,
          },
        },
        superRules2026_27,
      ),
    ).toThrow(RangeError)
  })
})
