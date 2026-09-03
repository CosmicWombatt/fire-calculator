import type { FireInputs, ISODate } from '../types/inputs'
import type {
  WorkingAccumulationMonth,
  WorkingAccumulationPath,
} from './accumulate'
import type { AccessibleSuperPoint } from './accessibilityPeriods'
import { addCalendarMonths, compareISODates } from './dates'
import { applyReturnSchedule } from './presentValue'
import { memoizeRetirementRuleResolver } from './retirementRuleCache'
import {
  simulateRetirement,
  type RetirementRuleResolver,
  type RetirementSimulationResult,
  type RetirementStartingState,
} from './retirementSimulation'
import {
  cloneFireMortgageDebtCharacterState,
  cloneFireNonSuperState,
} from './fireInfrastructureState'

export interface CandidateFireSearchInput {
  inputs: FireInputs
  accumulationPath: WorkingAccumulationPath
  projectionEndDate: ISODate
  rules?: RetirementRuleResolver
  assessableIncomePerFortnightExcludingDeemingNominal?: number
  evaluateRetirementFeasibility?: CandidateRetirementFeasibilityEvaluator
}

export interface CandidateFireSearchDiagnostics {
  candidateMonthsExamined: readonly ISODate[]
  /** No rejecting analytical filter is retained in Milestone 4. */
  candidatesRejectedByPreSuperTest: number
  /** Compatibility name for the full candidate simulation count. */
  postAccessFeasibilitySimulationsExecuted: number
  fullProgressiveCandidateSimulationsExecuted: number
  safeStructuralRejections: number
}

export interface CandidateFireSearchResult {
  fireDate: ISODate | null
  winningCandidate: KnownCandidateSimulation | null
  diagnostics: CandidateFireSearchDiagnostics
}

export interface KnownCandidateSimulation {
  inputs: FireInputs
  candidate: WorkingAccumulationMonth
  projectionEndDate: ISODate
  rules?: RetirementRuleResolver
  assessableIncomePerFortnightExcludingDeemingNominal?: number
  requireFullRetirementCashReserve: boolean
  startingState: RetirementStartingState
  simulation: RetirementSimulationResult
}

export function canReuseKnownCandidateSimulation(
  known: KnownCandidateSimulation | undefined,
  request: {
    inputs: FireInputs
    candidate: WorkingAccumulationMonth
    projectionEndDate: ISODate
    rules?: RetirementRuleResolver
    assessableIncomePerFortnightExcludingDeemingNominal?: number
    requireFullRetirementCashReserve: boolean
  },
): known is KnownCandidateSimulation {
  return known !== undefined &&
    known.inputs === request.inputs &&
    known.candidate === request.candidate &&
    known.projectionEndDate === request.projectionEndDate &&
    known.rules === request.rules &&
    known.assessableIncomePerFortnightExcludingDeemingNominal ===
      request.assessableIncomePerFortnightExcludingDeemingNominal &&
    known.requireFullRetirementCashReserve ===
      request.requireFullRetirementCashReserve
}

export interface CandidateFeasibilityContext {
  candidateRetirementMonth: ISODate
  retirementStartingState: RetirementStartingState
  progressiveSimulation: RetirementSimulationResult
}

export type CandidateRetirementFeasibilityEvaluator = (
  context: CandidateFeasibilityContext,
) => boolean

/** Projects a candidate-date residual using the PV/FV inverse identity. */
export function projectResidualToFirstAccess(
  residualAtFire: number,
  firstAccessibleSuperPoint: AccessibleSuperPoint,
  nominalMonthlyNonSuperReturns: readonly number[],
): number {
  if (!Number.isFinite(residualAtFire) || residualAtFire < 0) {
    throw new RangeError('residualAtFire must be finite and non-negative')
  }

  if (nominalMonthlyNonSuperReturns.length !== firstAccessibleSuperPoint.returnPeriodsFromCandidateStart) {
    throw new RangeError('return schedule must match first-access return periods')
  }
  return applyReturnSchedule(residualAtFire, nominalMonthlyNonSuperReturns)
}

export function searchEarliestFireDate(
  input: CandidateFireSearchInput,
): CandidateFireSearchResult {
  validatePath(input.accumulationPath, input.projectionEndDate)
  const candidateMonthsExamined: ISODate[] = []
  let fullProgressiveCandidateSimulationsExecuted = 0
  const candidateRules = input.rules === undefined
    ? undefined
    : memoizeRetirementRuleResolver(input.rules)

  for (const candidate of input.accumulationPath.months) {
    if (compareISODates(candidate.month, input.projectionEndDate) > 0) break
    candidateMonthsExamined.push(candidate.month)
    const retirementStartingState = toRetirementOpeningState(candidate)
    const progressiveSimulation = simulateRetirement({
      inputs: input.inputs,
      retirementStartDate: candidate.month,
      projectionEndDate: input.projectionEndDate,
      startingState: retirementStartingState,
      nonSuperTaxation: 'person_progressive_ytd',
      ...(candidateRules === undefined ? {} : { rules: candidateRules }),
      ...(input.assessableIncomePerFortnightExcludingDeemingNominal === undefined
        ? {}
        : {
            assessableIncomePerFortnightExcludingDeemingNominal:
              input.assessableIncomePerFortnightExcludingDeemingNominal,
          }),
    })
    fullProgressiveCandidateSimulationsExecuted += 1
    const feasible = input.evaluateRetirementFeasibility?.({
      candidateRetirementMonth: candidate.month,
      retirementStartingState,
      progressiveSimulation,
    }) ?? progressiveSimulation.feasible

    if (feasible) {
      return {
        fireDate: candidate.month,
        winningCandidate: {
          inputs: input.inputs,
          candidate,
          projectionEndDate: input.projectionEndDate,
          rules: input.rules,
          assessableIncomePerFortnightExcludingDeemingNominal:
            input.assessableIncomePerFortnightExcludingDeemingNominal,
          requireFullRetirementCashReserve: false,
          startingState: retirementStartingState,
          simulation: progressiveSimulation,
        },
        diagnostics: {
          candidateMonthsExamined,
          candidatesRejectedByPreSuperTest: 0,
          postAccessFeasibilitySimulationsExecuted:
            fullProgressiveCandidateSimulationsExecuted,
          fullProgressiveCandidateSimulationsExecuted,
          safeStructuralRejections: 0,
        },
      }
    }
  }

  return {
    fireDate: null,
    winningCandidate: null,
    diagnostics: {
      candidateMonthsExamined,
      candidatesRejectedByPreSuperTest: 0,
      postAccessFeasibilitySimulationsExecuted:
        fullProgressiveCandidateSimulationsExecuted,
      fullProgressiveCandidateSimulationsExecuted,
      safeStructuralRejections: 0,
    },
  }
}

export function toRetirementOpeningState(
  candidate: WorkingAccumulationMonth,
): RetirementStartingState {
  return {
    nonSuperInvestmentsBalanceNominal:
      candidate.openingNonSuperBalanceNominal,
    nonSuperBalanceByPersonNominal: {
      ...candidate.openingNonSuperBalanceByPersonNominal,
    },
    ...(candidate.openingFireNonSuperState === undefined ? {} : {
      fireNonSuperState: cloneFireNonSuperState(
        candidate.openingFireNonSuperState,
      ),
    }),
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
      ...(debt.openingDebtCharacterState === undefined ? {} : {
        debtCharacterState: cloneFireMortgageDebtCharacterState(
          debt.openingDebtCharacterState,
        ),
      }),
    })),
  }
}

function validatePath(
  path: WorkingAccumulationPath,
  projectionEndDate: ISODate,
): void {
  if (compareISODates(projectionEndDate, path.projectionStartDate) < 0) {
    throw new RangeError('projectionEndDate precedes the accumulation path')
  }
  for (let index = 0; index < path.months.length; index += 1) {
    const expected = addCalendarMonths(path.projectionStartDate, index)
    if (path.months[index]!.month !== expected) {
      throw new RangeError(
        'accumulationPath months must be consecutive and chronological',
      )
    }
  }
}
