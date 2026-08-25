import { getEarliestModelledSuperAccess } from '../super/preservation'
import type { FireInputs, ISODate } from '../types/inputs'
import type {
  WorkingAccumulationMonth,
  WorkingAccumulationPath,
} from './accumulate'
import { buildAccessibilityPeriods, type AccessibleSuperPoint } from './accessibilityPeriods'
import { addCalendarMonths, compareISODates } from './dates'
import {
  evaluatePostSuperFundingGapCandidate,
  type PostSuperFundingGapInput,
} from './postSuperFundingGap'
import { calculatePreSuperCapital } from './preSuperCapital'
import { applyReturnSchedule } from './presentValue'
import type {
  RetirementRuleResolver,
  RetirementStartingState,
} from './retirementSimulation'
import { resolveRetiredNonSuperMonthlyReturn } from './nonSuperReturnSchedule'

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
  candidatesRejectedByPreSuperTest: number
  postAccessFeasibilitySimulationsExecuted: number
}

export interface CandidateFireSearchResult {
  fireDate: ISODate | null
  diagnostics: CandidateFireSearchDiagnostics
}

export interface CandidateFeasibilityContext {
  candidateRetirementMonth: ISODate
  firstAccessibleSuperPointAtCandidate: AccessibleSuperPoint
  normalisedPostSuperInput: PostSuperFundingGapInput
  nonNegativeCapitalAtFirstAccess: number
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
  const evaluateFeasibility =
    input.evaluateRetirementFeasibility ?? defaultFeasibilityEvaluator
  const candidateMonthsExamined: ISODate[] = []
  let candidatesRejectedByPreSuperTest = 0
  let postAccessFeasibilitySimulationsExecuted = 0

  for (const candidate of input.accumulationPath.months) {
    if (compareISODates(candidate.month, input.projectionEndDate) > 0) break
    candidateMonthsExamined.push(candidate.month)
    const retirementStartingState = toRetirementOpeningState(candidate)
    const personSuperAccessDates = input.inputs.people.map((person) => ({
      personId: person.id,
      exactAccessDate: getEarliestModelledSuperAccess(
        person.dateOfBirth,
        candidate.month,
      ).exactAccessDate,
    }))
    const firstAccessPreview = buildAccessibilityPeriods(candidate.month, personSuperAccessDates).firstAccessibleSuperPointAtCandidate!
    const returnScheduleEnd = compareISODates(firstAccessPreview.month, input.projectionEndDate) > 0 ? firstAccessPreview.month : input.projectionEndDate
    const monthlyReturns: number[] = []
    for (let month = candidate.month; compareISODates(month, returnScheduleEnd) <= 0; month = addCalendarMonths(month, 1)) {
      monthlyReturns.push(resolveRetiredNonSuperMonthlyReturn(input.inputs, month, input.rules).monthlyEffectiveReturn)
    }
    const preSuper = calculatePreSuperCapital({
      candidateRetirementMonth: candidate.month,
      asOfDate: input.inputs.asOfDate,
      personSuperAccessDates,
      expenses: input.inputs.expenses,
      debts: input.inputs.debts,
      debtStates: retirementStartingState.debts.map(
        ({ debtId, principalBalanceNominal, mortgageExcessOffsetNominal }) => ({
          debtId,
          openingPrincipalBalanceNominal: principalBalanceNominal,
          mortgageExcessOffsetNominal,
        }),
      ),
      annualInflationRate: input.inputs.assumptions.inflation,
      nominalMonthlyNonSuperReturns: monthlyReturns,
    })
    const totalPreSuperRequirement = preSuper.totalPreSuperCapitalAtFire

    if (
      retirementStartingState.nonSuperInvestmentsBalanceNominal <
      totalPreSuperRequirement
    ) {
      candidatesRejectedByPreSuperTest += 1
      continue
    }

    const residualAtFire =
      retirementStartingState.nonSuperInvestmentsBalanceNominal -
      totalPreSuperRequirement
    const residualAtFirstAccess = projectResidualToFirstAccess(
      residualAtFire,
      preSuper.firstAccessibleSuperPointAtCandidate,
      monthlyReturns.slice(0, preSuper.firstAccessibleSuperPointAtCandidate.returnPeriodsFromCandidateStart),
    )
    const normalisedPostSuperInput: PostSuperFundingGapInput = {
      inputs: input.inputs,
      candidateRetirementMonth: candidate.month,
      projectionEndDate: input.projectionEndDate,
      retirementStartingState,
      ...(input.rules === undefined ? {} : { rules: input.rules }),
      ...(input.assessableIncomePerFortnightExcludingDeemingNominal === undefined
        ? {}
        : {
            assessableIncomePerFortnightExcludingDeemingNominal:
              input.assessableIncomePerFortnightExcludingDeemingNominal,
          }),
    }
    postAccessFeasibilitySimulationsExecuted += 1
    const feasible = evaluateFeasibility({
      candidateRetirementMonth: candidate.month,
      firstAccessibleSuperPointAtCandidate:
        preSuper.firstAccessibleSuperPointAtCandidate,
      normalisedPostSuperInput,
      nonNegativeCapitalAtFirstAccess: residualAtFirstAccess,
    })

    if (feasible) {
      return {
        fireDate: candidate.month,
        diagnostics: {
          candidateMonthsExamined,
          candidatesRejectedByPreSuperTest,
          postAccessFeasibilitySimulationsExecuted,
        },
      }
    }
  }

  return {
    fireDate: null,
    diagnostics: {
      candidateMonthsExamined,
      candidatesRejectedByPreSuperTest,
      postAccessFeasibilitySimulationsExecuted,
    },
  }
}

function defaultFeasibilityEvaluator(
  context: CandidateFeasibilityContext,
): boolean {
  return evaluatePostSuperFundingGapCandidate(
    context.normalisedPostSuperInput,
    context.nonNegativeCapitalAtFirstAccess,
  ).feasible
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
