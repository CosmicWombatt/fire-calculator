import type { FireInputs, ISODate } from '../types/inputs'
import { cloneNonSuperLedger, sumNonSuperLedger, type NonSuperBalanceByPersonNominal } from './nonSuperLedger'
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
  const originalOwnerBalances = resolveStartingOwnerBalances(input)
  const actualCandidateTotal = sumNonSuperLedger(originalOwnerBalances)
  const ownershipRay = ownershipRayForCapitalTrials(
    input.inputs,
    originalOwnerBalances,
  )
  const rules = input.rules === undefined
    ? undefined
    : memoizeRetirementRuleResolver(input.rules)
  const simulations = new Map<number, RetirementSimulationResult>()

  const simulateAt = (capital: number): RetirementSimulationResult => {
    const existing = simulations.get(capital)
    if (existing !== undefined) return existing
    const ownerBalances = scaleOwnershipRay(capital, ownershipRay)
    const simulation = simulateRetirement({
      inputs: input.inputs,
      retirementStartDate: input.retirementStartDate,
      projectionEndDate: input.projectionEndDate,
      startingState: {
        ...input.retirementStartingState,
        nonSuperInvestmentsBalanceNominal: capital,
        nonSuperBalanceByPersonNominal: ownerBalances,
        people: input.retirementStartingState.people.map((person) => ({
          ...person,
        })),
        debts: input.retirementStartingState.debts.map((debt) => ({ ...debt })),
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
    return simulation
  }

  const zeroSimulation = simulateAt(0)
  if (zeroSimulation.feasible) {
    return {
      requiredAccessibleCapitalAtRetirementNominal: 0,
      requiredOwnerBalancesNominal: scaleOwnershipRay(0, ownershipRay),
      lowerInfeasibleBoundNominal: null,
      upperFeasibleBoundNominal: 0,
      toleranceNominal: SOLVER_MONETARY_TOLERANCE,
      iterations: 0,
      bracketExpansions: 0,
      simulationsExecuted: simulations.size,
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
    requiredOwnerBalancesNominal: scaleOwnershipRay(
      upperFeasibleBound,
      ownershipRay,
    ),
    lowerInfeasibleBoundNominal: lowerInfeasibleBound,
    upperFeasibleBoundNominal: upperFeasibleBound,
    toleranceNominal: SOLVER_MONETARY_TOLERANCE,
    iterations,
    bracketExpansions,
    simulationsExecuted: simulations.size,
    upperBoundSource,
    simulationAtRequiredCapital,
  }
}

function resolveStartingOwnerBalances(
  input: AuthoritativeCapitalRequirementInput,
): NonSuperBalanceByPersonNominal {
  const supplied = input.retirementStartingState.nonSuperBalanceByPersonNominal
  if (supplied !== undefined) return cloneNonSuperLedger(supplied)
  return scaleOwnershipRay(
    input.retirementStartingState.nonSuperInvestmentsBalanceNominal,
    input.inputs.nonSuper.ownershipShareByPerson,
  )
}

function ownershipRayForCapitalTrials(
  inputs: FireInputs,
  candidateOwnerBalances: NonSuperBalanceByPersonNominal,
): Readonly<Record<string, number>> {
  const candidateTotal = sumNonSuperLedger(candidateOwnerBalances)
  if (candidateTotal > 0) {
    return Object.fromEntries(
      inputs.people.map(({ id }) => [
        id,
        (candidateOwnerBalances[id] ?? 0) / candidateTotal,
      ]),
    )
  }
  return { ...inputs.nonSuper.ownershipShareByPerson }
}

function scaleOwnershipRay(
  total: number,
  ownershipRay: Readonly<Record<string, number>>,
): NonSuperBalanceByPersonNominal {
  if (!Number.isFinite(total) || total < 0) {
    throw new RangeError('trial accessible capital must be finite and non-negative')
  }
  const entries = Object.entries(ownershipRay)
  if (entries.length === 0) {
    throw new RangeError('capital ownership ray must not be empty')
  }
  const balances: Record<string, number> = {}
  let assigned = 0
  entries.forEach(([personId, share], index) => {
    const balance = index === entries.length - 1
      ? total - assigned
      : total * share
    balances[personId] = balance
    assigned += balance
  })
  return balances
}
