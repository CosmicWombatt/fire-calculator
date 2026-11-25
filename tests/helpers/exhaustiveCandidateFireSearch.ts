import type {
  WorkingAccumulationMonth,
  WorkingAccumulationPath,
} from '../../src/model/accumulate'
import {
  cloneFireMortgageDebtCharacterState,
  cloneFireNonSuperState,
} from '../../src/model/fireInfrastructureState'
import type { RetirementRuleResolver, RetirementStartingState } from '../../src/model/retirementSimulation'
import { simulateRetirement } from '../../src/model/retirementSimulation'
import type { FireInputs, ISODate } from '../../src/types/inputs'

export interface ExhaustiveCandidateFireSearchInput {
  inputs: FireInputs
  accumulationPath: WorkingAccumulationPath
  projectionEndDate: ISODate
  rules?: RetirementRuleResolver
  assessableIncomePerFortnightExcludingDeemingNominal?: number
}

export interface ExhaustiveCandidateFireSearchResult {
  fireDate: ISODate | null
  candidateMonthsExamined: readonly ISODate[]
  signedGapSolvesExecuted: number
  fullProgressiveSimulationsExecuted: number
}

/**
 * Independent slow test oracle: chronologically runs a fresh full progressive
 * retirement simulation for every candidate. It never calls production search.
 */
export function exhaustiveCandidateFireSearch(
  input: ExhaustiveCandidateFireSearchInput,
): ExhaustiveCandidateFireSearchResult {
  const candidateMonthsExamined: ISODate[] = []
  let fullProgressiveSimulationsExecuted = 0

  for (const candidate of input.accumulationPath.months) {
    if (candidate.month > input.projectionEndDate) break
    candidateMonthsExamined.push(candidate.month)
    const simulation = simulateRetirement({
      inputs: input.inputs,
      retirementStartDate: candidate.month,
      projectionEndDate: input.projectionEndDate,
      startingState: referenceRetirementOpeningState(candidate),
      nonSuperTaxation: 'person_progressive_ytd',
      ...(input.rules === undefined ? {} : { rules: input.rules }),
      ...(input.assessableIncomePerFortnightExcludingDeemingNominal === undefined
        ? {}
        : {
            assessableIncomePerFortnightExcludingDeemingNominal:
              input.assessableIncomePerFortnightExcludingDeemingNominal,
          }),
    })
    fullProgressiveSimulationsExecuted += 1

    if (simulation.feasible) {
      return {
        fireDate: candidate.month,
        candidateMonthsExamined,
        signedGapSolvesExecuted: 0,
        fullProgressiveSimulationsExecuted,
      }
    }
  }

  return {
    fireDate: null,
    candidateMonthsExamined,
    signedGapSolvesExecuted: 0,
    fullProgressiveSimulationsExecuted,
  }
}

export function referenceRetirementOpeningState(
  candidate: WorkingAccumulationMonth,
): RetirementStartingState {
  return {
    nonSuperInvestmentsBalanceNominal:
      candidate.openingNonSuperBalanceNominal,
    nonSuperBalanceByPersonNominal: {
      ...candidate.openingNonSuperBalanceByPersonNominal,
    },
    ...(candidate.openingFireNonSuperState === undefined ? {} : {
      fireNonSuperState: cloneFireNonSuperState(candidate.openingFireNonSuperState),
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
        debtCharacterState: cloneFireMortgageDebtCharacterState(debt.openingDebtCharacterState),
      }),
    })),
  }
}
