import type { FireInputs, ISODate } from '../types/inputs'
import {
  sumNonSuperLedger,
  type NonSuperBalanceByPersonNominal,
} from './nonSuperLedger'
import { buildAuthoritativeCapitalTrialState } from './authoritativeCapitalTrialState'
import { memoizeRetirementRuleResolver } from './retirementRuleCache'
import {
  simulateRetirement,
  type RetirementRuleResolver,
  type RetirementSimulationResult,
  type RetirementStartingState,
} from './retirementSimulation'
import {
  SOLVER_MAX_BRACKET_EXPANSIONS,
  SOLVER_MAX_ITERATIONS,
  SOLVER_MONETARY_TOLERANCE,
  SolverBracketError,
  SolverConvergenceError,
} from './solver'

export interface AuthoritativeCapitalRequirementInput {
  inputs: FireInputs
  retirementStartDate: ISODate
  projectionEndDate: ISODate
  retirementStartingState: RetirementStartingState
  rules?: RetirementRuleResolver
  assessableIncomePerFortnightExcludingDeemingNominal?: number
  knownFeasibleActualCandidate?: {
    inputs: FireInputs
    retirementStartDate: ISODate
    projectionEndDate: ISODate
    retirementStartingState: RetirementStartingState
    rules?: RetirementRuleResolver
    assessableIncomePerFortnightExcludingDeemingNominal?: number
    simulation: RetirementSimulationResult
  }
}

export interface AuthoritativeCapitalRequirementResult {
  requiredAccessibleCapitalAtRetirementNominal: number
  requiredOwnerBalancesNominal: NonSuperBalanceByPersonNominal
  lowerInfeasibleBoundNominal: number | null
  upperFeasibleBoundNominal: number
  toleranceNominal: number
  iterations: number
  bracketExpansions: number
  simulationsExecuted: number
  upperBoundSource: 'zero' | 'candidate' | 'expanded'
  simulationAtRequiredCapital: RetirementSimulationResult
}

/**
 * Solves the minimum opening accessible non-super capital for the full normal
 * progressive retirement simulation. All non-capital candidate state is fixed.
 * The optional retirement reserve is deliberately excluded from this core
 * capital requirement.
 */
export function solveAuthoritativeCapitalRequirement(
  input: AuthoritativeCapitalRequirementInput,
): AuthoritativeCapitalRequirementResult {
  // Keep the established ownership-ledger bracket seed so legacy solver
  // endpoints remain bit-for-bit stable. Trial-state scaling itself uses the
  // authoritative scalar total inside buildAuthoritativeCapitalTrialState.
  const actualCandidateTotal =
    input.retirementStartingState.nonSuperBalanceByPersonNominal === undefined
      ? input.retirementStartingState.nonSuperInvestmentsBalanceNominal
      : sumNonSuperLedger(
          input.retirementStartingState.nonSuperBalanceByPersonNominal,
        )
  const rules = input.rules === undefined
    ? undefined
    : memoizeRetirementRuleResolver(input.rules)
  const simulations = new Map<number, RetirementSimulationResult>()
  let simulationsExecuted = 0
  const known = input.knownFeasibleActualCandidate
  if (
    known?.simulation.feasible === true &&
    known.inputs === input.inputs &&
    known.retirementStartDate === input.retirementStartDate &&
    known.projectionEndDate === input.projectionEndDate &&
    known.retirementStartingState === input.retirementStartingState &&
    known.rules === input.rules &&
    known.assessableIncomePerFortnightExcludingDeemingNominal ===
      input.assessableIncomePerFortnightExcludingDeemingNominal
  ) {
    simulations.set(actualCandidateTotal, known.simulation)
  }

  const simulateAt = (capital: number): RetirementSimulationResult => {
    const existing = simulations.get(capital)
    if (existing !== undefined) return existing
    const trialState = buildAuthoritativeCapitalTrialState({
      inputs: input.inputs,
      candidateState: input.retirementStartingState,
      trialNonSuperNominal: capital,
    })
    const simulation = simulateRetirement({
      inputs: input.inputs,
      retirementStartDate: input.retirementStartDate,
      projectionEndDate: input.projectionEndDate,
      startingState: {
        ...trialState,
        people: trialState.people,
        debts: trialState.debts,
      },
      nonSuperTaxation: 'person_progressive_ytd',
      ...(rules === undefined ? {} : { rules }),
      ...(input.assessableIncomePerFortnightExcludingDeemingNominal === undefined
        ? {}
        : {
            assessableIncomePerFortnightExcludingDeemingNominal:
              input.assessableIncomePerFortnightExcludingDeemingNominal,
          }),
    })
    simulations.set(capital, simulation)
    simulationsExecuted += 1
    return simulation
  }

  const zeroSimulation = simulateAt(0)
  if (zeroSimulation.feasible) {
    return {
      requiredAccessibleCapitalAtRetirementNominal: 0,
      requiredOwnerBalancesNominal: resolveTrialOwnerBalances(input, 0),
      lowerInfeasibleBoundNominal: null,
      upperFeasibleBoundNominal: 0,
      toleranceNominal: SOLVER_MONETARY_TOLERANCE,
      iterations: 0,
      bracketExpansions: 0,
      simulationsExecuted,
      upperBoundSource: 'zero',
      simulationAtRequiredCapital: zeroSimulation,
    }
  }

  let lowerInfeasibleBound = 0
  let upperFeasibleBound = Math.max(1, actualCandidateTotal)
  let bracketExpansions = 0
  let upperBoundSource: AuthoritativeCapitalRequirementResult['upperBoundSource'] =
    actualCandidateTotal > 0 ? 'candidate' : 'expanded'

  while (!simulateAt(upperFeasibleBound).feasible) {
    lowerInfeasibleBound = upperFeasibleBound
    upperFeasibleBound *= 2
    bracketExpansions += 1
    upperBoundSource = 'expanded'
    if (
      bracketExpansions >= SOLVER_MAX_BRACKET_EXPANSIONS ||
      !Number.isFinite(upperFeasibleBound)
    ) {
      throw new SolverBracketError(
        'positive',
        bracketExpansions,
        lowerInfeasibleBound,
      )
    }
  }

  let iterations = 0
  while (
    upperFeasibleBound - lowerInfeasibleBound > SOLVER_MONETARY_TOLERANCE &&
    iterations < SOLVER_MAX_ITERATIONS
  ) {
    const midpoint =
      lowerInfeasibleBound +
      (upperFeasibleBound - lowerInfeasibleBound) / 2
    if (!Number.isFinite(midpoint)) {
      throw new SolverConvergenceError(
        iterations,
        lowerInfeasibleBound,
        upperFeasibleBound,
      )
    }
    if (simulateAt(midpoint).feasible) {
      upperFeasibleBound = midpoint
    } else {
      lowerInfeasibleBound = midpoint
    }
    iterations += 1
  }

  if (upperFeasibleBound - lowerInfeasibleBound > SOLVER_MONETARY_TOLERANCE) {
    throw new SolverConvergenceError(
      iterations,
      lowerInfeasibleBound,
      upperFeasibleBound,
    )
  }

  const simulationAtRequiredCapital = simulateAt(upperFeasibleBound)
  return {
    requiredAccessibleCapitalAtRetirementNominal: upperFeasibleBound,
    requiredOwnerBalancesNominal: resolveTrialOwnerBalances(
      input,
      upperFeasibleBound,
    ),
    lowerInfeasibleBoundNominal: lowerInfeasibleBound,
    upperFeasibleBoundNominal: upperFeasibleBound,
    toleranceNominal: SOLVER_MONETARY_TOLERANCE,
    iterations,
    bracketExpansions,
    simulationsExecuted,
    upperBoundSource,
    simulationAtRequiredCapital,
  }
}

function resolveTrialOwnerBalances(
  input: AuthoritativeCapitalRequirementInput,
  capital: number,
): NonSuperBalanceByPersonNominal {
  return buildAuthoritativeCapitalTrialState({
    inputs: input.inputs,
    candidateState: input.retirementStartingState,
    trialNonSuperNominal: capital,
  }).nonSuperBalanceByPersonNominal!
}
