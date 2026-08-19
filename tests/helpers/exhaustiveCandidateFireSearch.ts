import type {
  WorkingAccumulationMonth,
  WorkingAccumulationPath,
} from '../../src/model/accumulate'
import {
  calculateFireCapitalRequirement,
  type FireCapitalRequirementInput,
} from '../../src/model/fireCapitalRequirement'
import type { FireInputs, ISODate } from '../../src/types/inputs'

export interface ExhaustiveCandidateFireSearchInput {
  inputs: FireInputs
  accumulationPath: WorkingAccumulationPath
  projectionEndDate: ISODate
  rules?: FireCapitalRequirementInput['rules']
  assessableIncomePerFortnightExcludingDeemingNominal?: number
}

export interface ExhaustiveCandidateFireSearchResult {
  fireDate: ISODate | null
  candidateMonthsExamined: readonly ISODate[]
  signedGapSolvesExecuted: number
}

/**
 * Slow test oracle: solves the complete signed capital requirement for every
 * candidate. Production code must use candidateFireSearch.ts instead.
 */
export function exhaustiveCandidateFireSearch(
  input: ExhaustiveCandidateFireSearchInput,
): ExhaustiveCandidateFireSearchResult {
  const candidateMonthsExamined: ISODate[] = []
  let signedGapSolvesExecuted = 0

  for (const candidate of input.accumulationPath.months) {
    if (candidate.month > input.projectionEndDate) break
    candidateMonthsExamined.push(candidate.month)
    const requirement = calculateFireCapitalRequirement({
      inputs: input.inputs,
      candidateRetirementMonth: candidate.month,
      projectionEndDate: input.projectionEndDate,
      retirementStartingState: toRetirementOpeningState(candidate),
      ...(input.rules === undefined ? {} : { rules: input.rules }),
      ...(input.assessableIncomePerFortnightExcludingDeemingNominal === undefined
        ? {}
        : {
            assessableIncomePerFortnightExcludingDeemingNominal:
              input.assessableIncomePerFortnightExcludingDeemingNominal,
          }),
    })
    signedGapSolvesExecuted += 1

    if (
      candidate.openingNonSuperBalanceNominal >=
      requirement.totalRequiredAccessibleCapitalAtFireNominal
    ) {
      return {
        fireDate: candidate.month,
        candidateMonthsExamined,
        signedGapSolvesExecuted,
      }
    }
  }

  return {
    fireDate: null,
    candidateMonthsExamined,
    signedGapSolvesExecuted,
  }
}

function toRetirementOpeningState(candidate: WorkingAccumulationMonth) {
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
