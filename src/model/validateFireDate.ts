import type { FireInputs, ISODate } from '../types/inputs'
import type { FireResult } from '../types/result'
import type { ModelWarning } from '../types/warnings'
import type {
  WorkingAccumulationMonth,
  WorkingAccumulationPath,
} from './accumulate'
import {
  calculateFireCapitalRequirement,
  type FireCapitalRequirementCalculation,
} from './fireCapitalRequirement'
import {
  simulateRetirement,
  type RetirementRuleResolver,
  type RetirementSimulationResult,
  type RetirementStartingState,
} from './retirementSimulation'
import { SOLVER_MONETARY_TOLERANCE } from './solver'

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
}

export interface FireDateValidationResult {
  fireDate: ISODate
  validation: FireResult['validation']
  capitalRequirement?: FireCapitalRequirementCalculation
  retirementSimulation?: RetirementSimulationResult
  accessibleNonSuperAtFireNominal: number
  capitalSurplusAtFireNominal?: number
  productionCandidateFeasible: boolean
  exactCapitalRequirementFeasible?: boolean
  exactRequirementAgreesWithProduction: boolean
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

  const startingState = toRetirementOpeningState(candidate)
  const accessibleNonSuperAtFireNominal =
    startingState.nonSuperInvestmentsBalanceNominal
  const productionCandidateFeasible =
    input.productionCandidateFeasible ?? true
  const warnings: ModelWarning[] = []
  let capitalRequirement: FireCapitalRequirementCalculation

  try {
    capitalRequirement = calculateFireCapitalRequirement({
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
  } catch (error) {
    const solverError = error instanceof Error ? error.message : String(error)
    warnings.push({
      code: 'PV_SIMULATION_MISMATCH',
      message: `Exact FIRE capital requirement could not be calculated: ${solverError}`,
    })
    return {
      fireDate: input.fireDate,
      validation: {
        pvDefinedFireDateValidated: false,
        solverError,
      },
      accessibleNonSuperAtFireNominal,
      productionCandidateFeasible,
      exactRequirementAgreesWithProduction: false,
      warnings,
    }
  }

  const capitalSurplusAtFireNominal =
    accessibleNonSuperAtFireNominal -
    capitalRequirement.totalRequiredAccessibleCapitalAtFireNominal
  const exactCapitalRequirementFeasible =
    capitalSurplusAtFireNominal >= -SOLVER_MONETARY_TOLERANCE
  const exactRequirementAgreesWithProduction =
    exactCapitalRequirementFeasible === productionCandidateFeasible
  const retirementSimulation = simulateRetirement({
    inputs: input.inputs,
    retirementStartDate: input.fireDate,
    projectionEndDate: input.projectionEndDate,
    startingState,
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
  const forwardSimulationFeasible =
    retirementSimulation.feasible
  const pvDefinedFireDateValidated =
    exactRequirementAgreesWithProduction && forwardSimulationFeasible

  if (!pvDefinedFireDateValidated) {
    warnings.push({
      code: 'PV_SIMULATION_MISMATCH',
      message: buildMismatchMessage(
        exactRequirementAgreesWithProduction,
        retirementSimulation,
      ),
    })
  }

  return {
    fireDate: input.fireDate,
    validation: {
      pvDefinedFireDateValidated,
      ...(retirementSimulation.firstUnfundedMonth === undefined
        ? {}
        : { firstUnfundedMonth: retirementSimulation.firstUnfundedMonth }),
    },
    capitalRequirement,
    retirementSimulation,
    accessibleNonSuperAtFireNominal,
    capitalSurplusAtFireNominal,
    productionCandidateFeasible,
    exactCapitalRequirementFeasible,
    exactRequirementAgreesWithProduction,
    forwardSimulationFeasible,
    warnings,
  }
}

function buildMismatchMessage(
  exactRequirementAgreesWithProduction: boolean,
  simulation: RetirementSimulationResult,
): string {
  const reasons: string[] = []
  if (!exactRequirementAgreesWithProduction) {
    reasons.push('production candidate result disagrees with exact capital requirement')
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
  return `PV/retirement validation mismatch: ${reasons.join('; ')}`
}

function toRetirementOpeningState(
  candidate: WorkingAccumulationMonth,
): RetirementStartingState {
  return {
    nonSuperInvestmentsBalanceNominal:
      candidate.openingNonSuperBalanceNominal,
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
