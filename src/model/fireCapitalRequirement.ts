import { getEarliestModelledSuperAccess, resolveSuperAccessRules } from '../super/preservation'
import type { FireInputs, ISODate } from '../types/inputs'
import type { FireCapitalRequirement } from '../types/result'
import { buildAccessibilityPeriods, type AccessibleSuperPoint } from './accessibilityPeriods'
import { addCalendarMonths, calendarMonthsBetween, firstDayOfMonth } from './dates'
import { toAsOfReal } from './money'
import {
  calculatePostSuperFundingGap,
  type PostSuperFundingGapResult,
} from './postSuperFundingGap'
import { calculatePreSuperCapital } from './preSuperCapital'
import { presentValueOfEndOfMonthCashFlowsThroughSchedule } from './presentValue'
import type {
  RetirementRuleResolver,
  RetirementStartingState,
} from './retirementSimulation'
import { resolveRetiredNonSuperMonthlyReturn } from './nonSuperReturnSchedule'

export interface FireCapitalRequirementInput {
  inputs: FireInputs
  candidateRetirementMonth: ISODate
  projectionEndDate: ISODate
  retirementStartingState: RetirementStartingState
  rules?: RetirementRuleResolver
  assessableIncomePerFortnightExcludingDeemingNominal?: number
}

/**
 * Analytical explanatory decomposition plus explicit nominal audit detail.
 * Before it enters a public FireResult, reconcileFireCapitalRequirement must
 * replace the compatibility total with the authoritative simulation solve.
 */
export interface FireCapitalRequirementCalculation
  extends FireCapitalRequirement {
  firstAccessibleSuperPointAtCandidate: AccessibleSuperPoint
  preSuperLivingCapitalAtFireNominal: number
  preSuperMortgageCapitalAtFireNominal: number
  postSuperFundingGapAtFirstAccessNominal: number
  positivePostSuperGapAtFirstAccessNominal: number
  positivePostSuperGapCapitalAtFireNominal: number
  analyticalTotalRequiredAccessibleCapitalAtFireNominal: number
  simulationAdjustmentNominal: number
  totalRequiredAccessibleCapitalAtFireNominal: number
  postSuperFundingGapCalculation: PostSuperFundingGapResult
}

export function calculateFireCapitalRequirement(
  input: FireCapitalRequirementInput,
): FireCapitalRequirementCalculation {
  const superAccessRules = resolveSuperAccessRules(input.inputs.asOfDate, input.rules)
  const personSuperAccessDates = input.inputs.people.map((person) => ({
    personId: person.id,
    exactAccessDate: getEarliestModelledSuperAccess(
      person.dateOfBirth,
      input.candidateRetirementMonth,
      superAccessRules,
    ).exactAccessDate,
  }))
  const firstAccessPreview = buildAccessibilityPeriods(input.candidateRetirementMonth, personSuperAccessDates).firstAccessibleSuperPointAtCandidate!
  const returnScheduleEnd = firstAccessPreview.month > input.projectionEndDate ? firstAccessPreview.month : input.projectionEndDate
  const nominalMonthlyNonSuperReturns: number[] = []
  for (let month = input.candidateRetirementMonth; month <= returnScheduleEnd; month = addCalendarMonths(month, 1)) {
    nominalMonthlyNonSuperReturns.push(resolveRetiredNonSuperMonthlyReturn(input.inputs, month, input.rules).monthlyEffectiveReturn)
  }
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
    nominalMonthlyNonSuperReturns,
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
    (firstAccess.returnPeriodsFromCandidateStart === 0
      ? positivePostSuperGapAtFirstAccessNominal
      : presentValueOfEndOfMonthCashFlowsThroughSchedule(
          [...Array(firstAccess.returnPeriodsFromCandidateStart - 1).fill(0), positivePostSuperGapAtFirstAccessNominal],
          nominalMonthlyNonSuperReturns.slice(0, firstAccess.returnPeriodsFromCandidateStart),
        ))
  const analyticalTotalRequiredAccessibleCapitalAtFireNominal =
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
    analyticalTotalRequiredAccessibleCapitalAtFireNominal,
    simulationAdjustmentNominal: 0,
    totalRequiredAccessibleCapitalAtFireNominal:
      analyticalTotalRequiredAccessibleCapitalAtFireNominal,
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
    analyticalTotalRequiredAccessibleCapitalAtFireReal: toAsOfReal(
      analyticalTotalRequiredAccessibleCapitalAtFireNominal,
      candidateYearsFromAsOf,
      inflation,
    ),
    simulationAdjustmentReal: 0,
    totalRequiredAccessibleCapitalAtFireReal: toAsOfReal(
      analyticalTotalRequiredAccessibleCapitalAtFireNominal,
      candidateYearsFromAsOf,
      inflation,
    ),
    postSuperFundingGapCalculation: postSuper,
  }
}

export function reconcileFireCapitalRequirement(
  analytical: FireCapitalRequirementCalculation,
  authoritativeTotalNominal: number,
  authoritativeTotalReal: number,
): FireCapitalRequirementCalculation {
  const simulationAdjustmentNominal =
    authoritativeTotalNominal -
    analytical.analyticalTotalRequiredAccessibleCapitalAtFireNominal
  return {
    ...analytical,
    simulationAdjustmentNominal,
    totalRequiredAccessibleCapitalAtFireNominal: authoritativeTotalNominal,
    simulationAdjustmentReal:
      authoritativeTotalReal -
      analytical.analyticalTotalRequiredAccessibleCapitalAtFireReal,
    totalRequiredAccessibleCapitalAtFireReal: authoritativeTotalReal,
  }
}
