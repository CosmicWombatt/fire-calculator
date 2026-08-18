import { compareISODates } from '../model/dates'
import type { SuperRuleSet } from '../rules/repository'
import type { ISODate } from '../types/inputs'

export type PersonalTransferBalanceCapBasis =
  | { kind: 'no_prior_usage' }
  | {
      kind: 'known_remaining_cap'
      remainingPersonalTransferBalanceCap: number
    }
  | { kind: 'prior_usage_unknown' }

export interface RetirementPhaseCommencementInput {
  personId: string
  householdRetirementDate: ISODate
  personSuperAccessDate: ISODate
  eligibleSuper: number
  transferBalanceCapBasis?: PersonalTransferBalanceCapBasis
}

interface RetirementPhaseCommencementResultBase {
  personId: string
  retirementPhaseCommencementDate: ISODate
  eligibleSuper: number
}

export interface CalculatedRetirementPhaseCommencement
  extends RetirementPhaseCommencementResultBase {
  status: 'calculated'
  transferBalanceHistoryRequired: false
  transferBalanceCapApplied: number
  transferBalanceCapBasis:
    | 'general_cap_no_prior_usage'
    | 'known_remaining_personal_cap'
  retirementPhaseOpeningBalance: number
  remainingAccumulationSuper: number
}

export interface RetirementPhaseHistoryRequired
  extends RetirementPhaseCommencementResultBase {
  status: 'transfer_balance_history_required'
  transferBalanceHistoryRequired: true
}

export type RetirementPhaseCommencementResult =
  | CalculatedRetirementPhaseCommencement
  | RetirementPhaseHistoryRequired

export function retirementPhaseCommencementDate(
  householdRetirementDate: ISODate,
  personSuperAccessDate: ISODate,
): ISODate {
  return compareISODates(householdRetirementDate, personSuperAccessDate) >= 0
    ? householdRetirementDate
    : personSuperAccessDate
}

export function calculateRetirementPhaseCommencement(
  input: RetirementPhaseCommencementInput,
  rules: SuperRuleSet,
): RetirementPhaseCommencementResult {
  assertNonNegativeFinite(input.eligibleSuper, 'eligibleSuper')

  const commencementDate = retirementPhaseCommencementDate(
    input.householdRetirementDate,
    input.personSuperAccessDate,
  )
  const capBasis = input.transferBalanceCapBasis ?? {
    kind: 'no_prior_usage' as const,
  }

  if (capBasis.kind === 'prior_usage_unknown') {
    return {
      status: 'transfer_balance_history_required',
      personId: input.personId,
      retirementPhaseCommencementDate: commencementDate,
      eligibleSuper: input.eligibleSuper,
      transferBalanceHistoryRequired: true,
    }
  }

  const transferBalanceCapApplied =
    capBasis.kind === 'known_remaining_cap'
      ? capBasis.remainingPersonalTransferBalanceCap
      : rules.generalTransferBalanceCap.value

  assertNonNegativeFinite(
    transferBalanceCapApplied,
    capBasis.kind === 'known_remaining_cap'
      ? 'remainingPersonalTransferBalanceCap'
      : 'generalTransferBalanceCap',
  )

  const retirementPhaseOpeningBalance = Math.min(
    input.eligibleSuper,
    transferBalanceCapApplied,
  )

  return {
    status: 'calculated',
    personId: input.personId,
    retirementPhaseCommencementDate: commencementDate,
    eligibleSuper: input.eligibleSuper,
    transferBalanceHistoryRequired: false,
    transferBalanceCapApplied,
    transferBalanceCapBasis:
      capBasis.kind === 'known_remaining_cap'
        ? 'known_remaining_personal_cap'
        : 'general_cap_no_prior_usage',
    retirementPhaseOpeningBalance,
    remainingAccumulationSuper:
      input.eligibleSuper - retirementPhaseOpeningBalance,
  }
}

function assertNonNegativeFinite(value: number, name: string): void {
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError(`${name} must be a finite non-negative number`)
  }
}
