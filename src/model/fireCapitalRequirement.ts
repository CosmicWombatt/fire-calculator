import { getEarliestModelledSuperAccess } from '../super/preservation'
import type { FireInputs, ISODate } from '../types/inputs'
import type { FireCapitalRequirement } from '../types/result'
import type { AccessibleSuperPoint } from './accessibilityPeriods'
import { calendarMonthsBetween, firstDayOfMonth } from './dates'
import { toAsOfReal } from './money'
import {
  calculatePostSuperFundingGap,
  type PostSuperFundingGapResult,
} from './postSuperFundingGap'
import { calculatePreSuperCapital } from './preSuperCapital'
import { presentValueOfTerminalAmount } from './presentValue'
import type {
  RetirementRuleResolver,
  RetirementStartingState,
} from './retirementSimulation'
import { annualEffectiveRateToMonthly } from './returns'

export interface FireCapitalRequirementInput {
  inputs: FireInputs
  candidateRetirementMonth: ISODate
  projectionEndDate: ISODate
  retirementStartingState: RetirementStartingState
  rules?: RetirementRuleResolver
  assessableIncomePerFortnightExcludingDeemingNominal?: number
}

/**
 * Public real-dollar requirement plus explicit nominal calculation detail.
 * The extra fields preserve the internal decomposition for audit and testing.
 */
export interface FireCapitalRequirementCalculation
  extends FireCapitalRequirement {
  firstAccessibleSuperPointAtCandidate: AccessibleSuperPoint
  preSuperLivingCapitalAtFireNominal: number
  preSuperMortgageCapitalAtFireNominal: number
  postSuperFundingGapAtFirstAccessNominal: number
  positivePostSuperGapAtFirstAccessNominal: number
  positivePostSuperGapCapitalAtFireNominal: number
  totalRequiredAccessibleCapitalAtFireNominal: number
  postSuperFundingGapCalculation: PostSuperFundingGapResult
}

export function calculateFireCapitalRequirement(
  input: FireCapitalRequirementInput,
): FireCapitalRequirementCalculation {
  const nominalMonthlyNonSuperReturn = annualEffectiveRateToMonthly(
    input.inputs.assumptions.nonSuperNominalReturnAfterTaxFees,
  )
  const personSuperAccessDates = input.inputs.people.map((person) => ({
    personId: person.id,
    exactAccessDate: getEarliestModelledSuperAccess(
      person.dateOfBirth,
      input.candidateRetirementMonth,
    ).exactAccessDate,
  }))
  const preSuper = calculatePreSuperCapital({
    candidateRetirementMonth: input.candidateRetirementMonth,
    asOfDate: input.inputs.asOfDate,
    personSuperAccessDates,
    expenses: input.inputs.expenses,
    debts: input.inputs.debts,
    debtStates: input.retirementStartingState.debts.map(
      ({ debtId, principalBalanceNominal }) => ({
        debtId,
        openingPrincipalBalanceNominal: principalBalanceNominal,
        mortgageExcessOffsetNominal: input.retirementStartingState.debts.find((debt) => debt.debtId === debtId)?.mortgageExcessOffsetNominal ?? 0,
      }),
    ),
    annualInflationRate: input.inputs.assumptions.inflation,
    nominalMonthlyNonSuperReturn,
  })
  const postSuper = calculatePostSuperFundingGap({
    inputs: input.inputs,
    candidateRetirementMonth: input.candidateRetirementMonth,
    projectionEndDate: input.projectionEndDate,
    retirementStartingState: input.retirementStartingState,
    ...(input.rules === undefined ? {} : { rules: input.rules }),
    ...(input.assessableIncomePerFortnightExcludingDeemingNominal === undefined
      ? {}
      : {
          assessableIncomePerFortnightExcludingDeemingNominal:
            input.assessableIncomePerFortnightExcludingDeemingNominal,
        }),
  })
  const firstAccess = postSuper.firstAccessibleSuperPointAtCandidate

  if (
    firstAccess.month !==
      preSuper.firstAccessibleSuperPointAtCandidate.month ||
    firstAccess.instant !==
      preSuper.firstAccessibleSuperPointAtCandidate.instant ||
    firstAccess.returnPeriodsFromCandidateStart !==
      preSuper.firstAccessibleSuperPointAtCandidate
        .returnPeriodsFromCandidateStart
  ) {
    throw new Error('pre-super and post-super first-access points disagree')
  }

  const postSuperFundingGapAtFirstAccessNominal =
    postSuper.postSuperFundingGapAtFirstAccess
  const positivePostSuperGapAtFirstAccessNominal = Math.max(
    0,
    postSuperFundingGapAtFirstAccessNominal,
  )
  const positivePostSuperGapCapitalAtFireNominal =
    presentValueOfTerminalAmount(
      positivePostSuperGapAtFirstAccessNominal,
      firstAccess.returnPeriodsFromCandidateStart,
      nominalMonthlyNonSuperReturn,
    )
  const totalRequiredAccessibleCapitalAtFireNominal =
    preSuper.preSuperLivingCapitalAtFire +
    preSuper.preSuperMortgageCapitalAtFire +
    positivePostSuperGapCapitalAtFireNominal
  const candidateYearsFromAsOf =
    calendarMonthsBetween(
      firstDayOfMonth(input.inputs.asOfDate),
      input.candidateRetirementMonth,
    ) / 12
  const firstAccessYearsFromAsOf =
    calendarMonthsBetween(
      firstDayOfMonth(input.inputs.asOfDate),
      firstAccess.month,
    ) / 12
  const inflation = input.inputs.assumptions.inflation

  return {
    firstAccessibleSuperPointAtCandidate: firstAccess,
    preSuperLivingCapitalAtFireNominal:
      preSuper.preSuperLivingCapitalAtFire,
    preSuperMortgageCapitalAtFireNominal:
      preSuper.preSuperMortgageCapitalAtFire,
    postSuperFundingGapAtFirstAccessNominal,
    positivePostSuperGapAtFirstAccessNominal,
    positivePostSuperGapCapitalAtFireNominal,
    totalRequiredAccessibleCapitalAtFireNominal,
    preSuperLivingCapitalAtFireReal: toAsOfReal(
      preSuper.preSuperLivingCapitalAtFire,
      candidateYearsFromAsOf,
      inflation,
    ),
    preSuperMortgageCapitalAtFireReal: toAsOfReal(
      preSuper.preSuperMortgageCapitalAtFire,
      candidateYearsFromAsOf,
      inflation,
    ),
    postSuperFundingGapAtFirstAccessReal: toAsOfReal(
      postSuperFundingGapAtFirstAccessNominal,
      firstAccessYearsFromAsOf,
      inflation,
    ),
    positivePostSuperGapCapitalAtFireReal: toAsOfReal(
      positivePostSuperGapCapitalAtFireNominal,
      candidateYearsFromAsOf,
      inflation,
    ),
    totalRequiredAccessibleCapitalAtFireReal: toAsOfReal(
      totalRequiredAccessibleCapitalAtFireNominal,
      candidateYearsFromAsOf,
      inflation,
    ),
    postSuperFundingGapCalculation: postSuper,
  }
}
