import type { FireInputs, ISODate } from '../types/inputs'
import type { FireResult } from '../types/result'
import type { ModelWarning } from '../types/warnings'
import type {
  WorkingAccumulationPath,
} from './accumulate'
import {
  calculateFireCapitalRequirement,
  reconcileFireCapitalRequirement,
  type FireCapitalRequirementCalculation,
} from './fireCapitalRequirement'
import {
  solveAuthoritativeCapitalRequirement,
  type AuthoritativeCapitalRequirementResult,
} from './authoritativeCapitalRequirement'
import {
  simulateRetirement,
  type RetirementRuleResolver,
  type RetirementSimulationResult,
} from './retirementSimulation'
import { SOLVER_MONETARY_TOLERANCE } from './solver'
import { sumNonSuperLedger } from './nonSuperLedger'
import { calendarMonthsBetween, firstDayOfMonth } from './dates'
import { toAsOfReal } from './money'
import {
  canReuseKnownCandidateSimulation,
  toRetirementOpeningState,
  type KnownCandidateSimulation,
} from './candidateFireSearch'

export interface ValidateFireDateInput {
  inputs: FireInputs
  accumulationPath: WorkingAccumulationPath
  fireDate: ISODate
  projectionEndDate: ISODate
  /** A winning production-search candidate is normally feasible. */
  productionCandidateFeasible?: boolean
  rules?: RetirementRuleResolver
  assessableIncomePerFortnightExcludingDeemingNominal?: number
  reserveAware?: boolean
  /** Candidate consistency checks can skip the expensive reporting solve. */
  calculateCapitalRequirement?: boolean
  knownCandidateSimulation?: KnownCandidateSimulation
}

export interface FireDateValidationResult {
  fireDate: ISODate
  validation: FireResult['validation']
  capitalRequirement?: FireCapitalRequirementCalculation
  authoritativeCapitalRequirement?: AuthoritativeCapitalRequirementResult
  retirementSimulation?: RetirementSimulationResult
  accessibleNonSuperAtFireNominal: number
  capitalSurplusAtFireNominal?: number
  productionCandidateFeasible: boolean
  authoritativeCapitalRequirementFeasible?: boolean
  authoritativeRequirementAgreesWithProduction: boolean
  forwardSimulationFeasible?: boolean
  warnings: readonly ModelWarning[]
}

export function validateFireDate(
  input: ValidateFireDateInput,
): FireDateValidationResult {
  const candidate = input.accumulationPath.months.find(
    ({ month }) => month === input.fireDate,
  )
  if (candidate === undefined) {
    throw new RangeError('fireDate is not present in accumulationPath')
  }

  const requireFullRetirementCashReserve = input.reserveAware === true
  const knownCandidateSimulation = input.knownCandidateSimulation
  const reusable = canReuseKnownCandidateSimulation(
    knownCandidateSimulation,
    {
      inputs: input.inputs,
      candidate,
      projectionEndDate: input.projectionEndDate,
      rules: input.rules,
      assessableIncomePerFortnightExcludingDeemingNominal:
        input.assessableIncomePerFortnightExcludingDeemingNominal,
      requireFullRetirementCashReserve,
    },
  )
  const startingState = reusable
    ? knownCandidateSimulation.startingState
    : toRetirementOpeningState(candidate)
  const accessibleNonSuperAtFireNominal =
    sumNonSuperLedger(startingState.nonSuperBalanceByPersonNominal!)
  const productionCandidateFeasible =
    input.productionCandidateFeasible ?? true
  const warnings: ModelWarning[] = []
  const retirementSimulation = reusable
    ? knownCandidateSimulation.simulation
    : simulateRetirement({
    inputs: input.inputs,
    retirementStartDate: input.fireDate,
    projectionEndDate: input.projectionEndDate,
    startingState,
    nonSuperTaxation: 'person_progressive_ytd',
    ...(input.reserveAware === true
      ? { requireFullRetirementCashReserve: true }
      : {}),
    ...(input.rules === undefined ? {} : { rules: input.rules }),
    ...(input.assessableIncomePerFortnightExcludingDeemingNominal === undefined
      ? {}
      : {
          assessableIncomePerFortnightExcludingDeemingNominal:
            input.assessableIncomePerFortnightExcludingDeemingNominal,
        }),
  })
  const forwardSimulationFeasible = retirementSimulation.feasible
  const progressiveCandidateValidated =
    productionCandidateFeasible && forwardSimulationFeasible
  if (!progressiveCandidateValidated) {
    warnings.push({
      code: 'AUTHORITATIVE_SIMULATION_INCONSISTENCY',
      message: buildAuthoritativeValidationMessage(
        productionCandidateFeasible,
        retirementSimulation,
      ),
    })
  }

  let capitalRequirement: FireCapitalRequirementCalculation | undefined
  let authoritativeCapitalRequirement:
    | AuthoritativeCapitalRequirementResult
    | undefined
  let solverError: string | undefined

  if (input.calculateCapitalRequirement !== false) try {
    const analyticalCapitalRequirement = calculateFireCapitalRequirement({
      inputs: input.inputs,
      candidateRetirementMonth: input.fireDate,
      projectionEndDate: input.projectionEndDate,
      retirementStartingState: startingState,
      ...(input.rules === undefined ? {} : { rules: input.rules }),
      ...(input.assessableIncomePerFortnightExcludingDeemingNominal === undefined
        ? {}
        : {
            assessableIncomePerFortnightExcludingDeemingNominal:
              input.assessableIncomePerFortnightExcludingDeemingNominal,
          }),
    })
    authoritativeCapitalRequirement = solveAuthoritativeCapitalRequirement({
      inputs: input.inputs,
      retirementStartDate: input.fireDate,
      projectionEndDate: input.projectionEndDate,
      retirementStartingState: startingState,
      knownFeasibleActualCandidate: forwardSimulationFeasible
        ? {
            inputs: input.inputs,
            retirementStartDate: input.fireDate,
            projectionEndDate: input.projectionEndDate,
            retirementStartingState: startingState,
            rules: input.rules,
            assessableIncomePerFortnightExcludingDeemingNominal:
              input.assessableIncomePerFortnightExcludingDeemingNominal,
            simulation: retirementSimulation,
          }
        : undefined,
      ...(input.rules === undefined ? {} : { rules: input.rules }),
      ...(input.assessableIncomePerFortnightExcludingDeemingNominal === undefined
        ? {}
        : {
            assessableIncomePerFortnightExcludingDeemingNominal:
              input.assessableIncomePerFortnightExcludingDeemingNominal,
          }),
    })
    const yearsFromAsOf = calendarMonthsBetween(
      firstDayOfMonth(input.inputs.asOfDate),
      input.fireDate,
    ) / 12
    const authoritativeTotalReal = toAsOfReal(
      authoritativeCapitalRequirement.requiredAccessibleCapitalAtRetirementNominal,
      yearsFromAsOf,
      input.inputs.assumptions.inflation,
    )
    capitalRequirement = reconcileFireCapitalRequirement(
      analyticalCapitalRequirement,
      authoritativeCapitalRequirement.requiredAccessibleCapitalAtRetirementNominal,
      authoritativeTotalReal,
    )
  } catch (error) {
    solverError = error instanceof Error ? error.message : String(error)
    warnings.push({
      code: 'SOLVER_FAILED_TO_BRACKET',
      message: `FIRE capital requirement could not be calculated: ${solverError}`,
    })
  }

  const capitalSurplusAtFireNominal = capitalRequirement === undefined
    ? undefined
    : accessibleNonSuperAtFireNominal -
      capitalRequirement.totalRequiredAccessibleCapitalAtFireNominal
  const authoritativeCapitalRequirementFeasible = capitalSurplusAtFireNominal === undefined
    ? undefined
    : capitalSurplusAtFireNominal >= -SOLVER_MONETARY_TOLERANCE
  const authoritativeRequirementAgreesWithProduction =
    authoritativeCapitalRequirementFeasible !== undefined &&
    authoritativeCapitalRequirementFeasible === productionCandidateFeasible

  return {
    fireDate: input.fireDate,
    validation: {
      authoritativeRetirementSimulationValidated: progressiveCandidateValidated,
      ...(retirementSimulation.firstUnfundedMonth === undefined
        ? {}
        : { firstUnfundedMonth: retirementSimulation.firstUnfundedMonth }),
      ...(solverError === undefined ? {} : { solverError }),
    },
    capitalRequirement,
    authoritativeCapitalRequirement,
    retirementSimulation,
    accessibleNonSuperAtFireNominal,
    ...(capitalSurplusAtFireNominal === undefined
      ? {}
      : { capitalSurplusAtFireNominal }),
    productionCandidateFeasible,
    ...(authoritativeCapitalRequirementFeasible === undefined
      ? {}
      : { authoritativeCapitalRequirementFeasible }),
    authoritativeRequirementAgreesWithProduction,
    forwardSimulationFeasible,
    warnings,
  }
}

function buildAuthoritativeValidationMessage(
  productionCandidateFeasible: boolean,
  simulation: RetirementSimulationResult,
): string {
  const reasons: string[] = []
  if (!productionCandidateFeasible) {
    reasons.push('production search did not identify the date as feasible')
  }
  if (!simulation.allRequiredCashFlowsFunded) {
    reasons.push(
      `retirement simulation has an unfunded cash flow${
        simulation.firstUnfundedMonth === undefined
          ? ''
          : ` in ${simulation.firstUnfundedMonth}`
      }`,
    )
  }
  if (!simulation.targetEndingBalanceMet) {
    reasons.push('retirement simulation does not meet target ending balance')
  }
  return `Authoritative retirement candidate validation failed: ${reasons.join('; ')}`
}
