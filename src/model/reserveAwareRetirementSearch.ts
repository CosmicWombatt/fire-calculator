import type { FireInputs, ISODate } from '../types/inputs'
import type {
  WorkingAccumulationMonth,
  WorkingAccumulationPath,
} from './accumulate'
import { compareISODates } from './dates'
import { memoizeRetirementRuleResolver } from './retirementRuleCache'
import {
  simulateRetirement,
  type RetirementRuleResolver,
  type RetirementSimulationResult,
  type RetirementStartingState,
} from './retirementSimulation'

export interface ReserveAwareCandidateResult {
  candidateDate: ISODate
  feasible: boolean
  simulation: RetirementSimulationResult
}

export interface ReserveAwareRetirementSearchResult {
  retirementDate: ISODate | null
  winningCandidate: ReserveAwareCandidateResult | null
  candidateMonthsExamined: readonly ISODate[]
}

export interface ReserveAwareRetirementSearchInput {
  inputs: FireInputs
  accumulationPath: WorkingAccumulationPath
  projectionEndDate: ISODate
  startDate: ISODate
  rules?: RetirementRuleResolver
  /** Defaults true for strategy-readiness callers; false supports final zero-reserve retesting. */
  requireFullRetirementCashReserve?: boolean
}

/** Sequentially searches the unchanged working path for full reserve readiness. */
export function searchReserveAwareRetirementDate(
  input: ReserveAwareRetirementSearchInput,
): ReserveAwareRetirementSearchResult {
  const candidateMonthsExamined: ISODate[] = []
  const candidateRules = input.rules === undefined
    ? undefined
    : memoizeRetirementRuleResolver(input.rules)
  for (const candidate of input.accumulationPath.months) {
    if (compareISODates(candidate.month, input.startDate) < 0) continue
    if (compareISODates(candidate.month, input.projectionEndDate) > 0) break
    candidateMonthsExamined.push(candidate.month)
    const result = evaluateReserveAwareCandidate(
      {
        ...input,
        ...(candidateRules === undefined ? {} : { rules: candidateRules }),
      },
      candidate,
    )
    if (result.feasible) {
      return {
        retirementDate: candidate.month,
        winningCandidate: result,
        candidateMonthsExamined,
      }
    }
  }
  return {
    retirementDate: null,
    winningCandidate: null,
    candidateMonthsExamined,
  }
}

export function evaluateReserveAwareCandidate(
  input: Omit<ReserveAwareRetirementSearchInput, 'startDate'>,
  candidate: WorkingAccumulationMonth,
): ReserveAwareCandidateResult {
  const simulation = simulateRetirement({
    inputs: input.inputs,
    retirementStartDate: candidate.month,
    projectionEndDate: input.projectionEndDate,
    startingState: toRetirementOpeningState(candidate),
    ...(input.rules === undefined ? {} : { rules: input.rules }),
    requireFullRetirementCashReserve:
      input.requireFullRetirementCashReserve ?? true,
    nonSuperTaxation: 'person_progressive_ytd',
  })
  return {
    candidateDate: candidate.month,
    feasible: simulation.feasible,
    simulation,
  }
}

function toRetirementOpeningState(
  candidate: WorkingAccumulationMonth,
): RetirementStartingState {
  return {
    nonSuperInvestmentsBalanceNominal: candidate.openingNonSuperBalanceNominal,
    nonSuperBalanceByPersonNominal: {
      ...candidate.openingNonSuperBalanceByPersonNominal,
    },
    people: candidate.people.map((person) => ({
      personId: person.id,
      accumulationSuperBalanceNominal: person.openingSuperBalanceNominal,
      retirementPhaseSuperBalanceNominal: 0,
      retirementPhaseCommenced: false,
    })),
    debts: candidate.debts.map((debt) => ({
      debtId: debt.id,
      principalBalanceNominal: debt.openingPrincipalBalanceNominal,
      mortgageExcessOffsetNominal: debt.openingMortgageExcessOffsetNominal,
    })),
  }
}
