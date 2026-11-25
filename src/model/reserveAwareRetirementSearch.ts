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
} from './retirementSimulation'
import {
  canReuseKnownCandidateSimulation,
  toRetirementOpeningState,
  type KnownCandidateSimulation,
} from './candidateFireSearch'

export interface ReserveAwareCandidateResult {
  candidateDate: ISODate
  feasible: boolean
  simulation: RetirementSimulationResult
  knownSimulation: KnownCandidateSimulation
  simulationReused: boolean
}

export interface ReserveAwareRetirementSearchResult {
  retirementDate: ISODate | null
  winningCandidate: ReserveAwareCandidateResult | null
  candidateMonthsExamined: readonly ISODate[]
  simulationsExecuted: number
}

export interface ReserveAwareRetirementSearchInput {
  inputs: FireInputs
  accumulationPath: WorkingAccumulationPath
  projectionEndDate: ISODate
  startDate: ISODate
  rules?: RetirementRuleResolver
  /** Defaults true for strategy-readiness callers; false supports final zero-reserve retesting. */
  requireFullRetirementCashReserve?: boolean
  knownCandidateSimulation?: KnownCandidateSimulation
  /** Final FIRE with a reserve also requires the core plan to pass. */
  requireCoreFeasibility?: boolean
  knownCoreCandidateSimulation?: KnownCandidateSimulation
}

type ReserveAwareCandidateEvaluationInput =
  Omit<ReserveAwareRetirementSearchInput, 'startDate'> & {
    reuseRuleIdentity?: RetirementRuleResolver
  }

/** Sequentially searches the working path for strategy readiness or final FIRE. */
export function searchReserveAwareRetirementDate(
  input: ReserveAwareRetirementSearchInput,
): ReserveAwareRetirementSearchResult {
  const candidateMonthsExamined: ISODate[] = []
  let simulationsExecuted = 0
  const candidateRules = input.rules === undefined
    ? undefined
    : memoizeRetirementRuleResolver(input.rules)
  for (const candidate of input.accumulationPath.months) {
    if (compareISODates(candidate.month, input.startDate) < 0) continue
    if (compareISODates(candidate.month, input.projectionEndDate) > 0) break
    candidateMonthsExamined.push(candidate.month)
    const evaluationInput = {
      ...input,
      ...(candidateRules === undefined ? {} : { rules: candidateRules }),
      reuseRuleIdentity: input.rules,
    }
    const result = evaluateReserveAwareCandidate(evaluationInput, candidate)
    if (!result.simulationReused) simulationsExecuted += 1
    if (!result.feasible) continue

    if (input.requireCoreFeasibility) {
      const coreResult = evaluateReserveAwareCandidate({
        ...evaluationInput,
        requireFullRetirementCashReserve: false,
        knownCandidateSimulation: input.knownCoreCandidateSimulation,
      }, candidate)
      if (!coreResult.simulationReused) simulationsExecuted += 1
      if (!coreResult.feasible) continue
    }

    return {
      retirementDate: candidate.month,
      winningCandidate: result,
      candidateMonthsExamined,
      simulationsExecuted,
    }
  }
  return {
    retirementDate: null,
    winningCandidate: null,
    candidateMonthsExamined,
    simulationsExecuted,
  }
}

export function evaluateReserveAwareCandidate(
  input: ReserveAwareCandidateEvaluationInput,
  candidate: WorkingAccumulationMonth,
): ReserveAwareCandidateResult {
  const requireFullRetirementCashReserve =
    input.requireFullRetirementCashReserve ?? true
  const knownCandidateSimulation = input.knownCandidateSimulation
  const reusable = canReuseKnownCandidateSimulation(
    knownCandidateSimulation,
    {
      inputs: input.inputs,
      candidate,
      projectionEndDate: input.projectionEndDate,
      rules: input.reuseRuleIdentity ?? input.rules,
      requireFullRetirementCashReserve,
    },
  )
  const startingState = reusable
    ? knownCandidateSimulation.startingState
    : toRetirementOpeningState(candidate)
  const simulation = reusable
    ? knownCandidateSimulation.simulation
    : simulateRetirement({
    inputs: input.inputs,
    retirementStartDate: candidate.month,
    projectionEndDate: input.projectionEndDate,
    startingState,
    ...(input.rules === undefined ? {} : { rules: input.rules }),
    requireFullRetirementCashReserve:
      requireFullRetirementCashReserve,
    nonSuperTaxation: 'person_progressive_ytd',
  })
  const knownSimulation = reusable
    ? knownCandidateSimulation
    : {
        inputs: input.inputs,
        candidate,
        projectionEndDate: input.projectionEndDate,
        rules: input.reuseRuleIdentity ?? input.rules,
        requireFullRetirementCashReserve,
        startingState,
        simulation,
      }
  return {
    candidateDate: candidate.month,
    feasible: simulation.feasible,
    simulation,
    knownSimulation,
    simulationReused: reusable,
  }
}
