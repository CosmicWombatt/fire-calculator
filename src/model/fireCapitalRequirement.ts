import { australianRuleRepository } from '../rules/repository'
import { getEarliestModelledSuperAccess } from '../super/preservation'
import type { FireInputs, ISODate } from '../types/inputs'
import type { FireCapitalRequirement } from '../types/result'
import { firstAccessibleSuperPointAtCandidate, type AccessibleSuperPoint } from './accessibilityPeriods'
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
  postSuperFundingGapCalculation?: PostSuperFundingGapResult
}

function resolvePersonSuperAccessDates(
  input: Pick<FireCapitalRequirementInput, 'inputs' | 'candidateRetirementMonth' | 'rules'>,
) {
  const rules = input.rules ?? australianRuleRepository
  return input.inputs.people.map((person) => ({
    personId: person.id,
    exactAccessDate: getEarliestModelledSuperAccess(
      person.dateOfBirth,
      input.candidateRetirementMonth,
      rules,
      input.inputs.asOfDate,
    ).exactAccessDate,
  }))
}

export function calculateFireCapitalRequirement(
  input: FireCapitalRequirementInput,
): FireCapitalRequirementCalculation {
  const nominalMonthlyNonSuperReturns: number[] = []
  for (let month = input.candidateRetirementMonth; month <= input.projectionEndDate; month = addCalendarMonths(month, 1)) {
    nominalMonthlyNonSuperReturns.push(resolveRetiredNonSuperMonthlyReturn(input.inputs, month, input.rules).monthlyEffectiveReturn)
  }
  const preSuper = calculatePreSuperCapital({
    candidateRetirementMonth: input.candidateRetirementMonth,
    projectionEndDate: input.projectionEndDate,
    asOfDate: input.inputs.asOfDate,
    personSuperAccessDates: resolvePersonSuperAccessDates(input),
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
  const firstAccess = preSuper.firstAccessibleSuperPointAtCandidate
  const postSuper = firstAccess.month > input.projectionEndDate
    ? undefined
    : calculatePostSuperFundingGap({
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
  const postSuperAccess = postSuper?.firstAccessibleSuperPointAtCandidate

  if (
    postSuperAccess !== undefined &&
    (postSuperAccess.month !== firstAccess.month ||
      postSuperAccess.instant !== firstAccess.instant ||
      postSuperAccess.returnPeriodsFromCandidateStart !== firstAccess.returnPeriodsFromCandidateStart)
  ) {
    throw new Error('pre-super and post-super first-access points disagree')
  }

  const postSuperFundingGapAtFirstAccessNominal =
    postSuper?.postSuperFundingGapAtFirstAccess ?? 0
  const positivePostSuperGapAtFirstAccessNominal = Math.max(
    0,
    postSuperFundingGapAtFirstAccessNominal,
  )
  const positivePostSuperGapCapitalAtFireNominal =
    (postSuper === undefined || firstAccess.returnPeriodsFromCandidateStart === 0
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
    postSuperFundingGapAtFirstAccessReal: postSuper === undefined
      ? 0
      : toAsOfReal(postSuperFundingGapAtFirstAccessNominal, firstAccessYearsFromAsOf, inflation),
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
    ...(postSuper === undefined ? {} : { postSuperFundingGapCalculation: postSuper }),
  }
}

export function emptyFireCapitalBreakdown(
  input: Pick<FireCapitalRequirementInput, 'inputs' | 'candidateRetirementMonth' | 'rules'>,
): FireCapitalRequirementCalculation {
  const firstAccess = firstAccessibleSuperPointAtCandidate(
    input.candidateRetirementMonth,
    resolvePersonSuperAccessDates(input),
  )!

  return {
    firstAccessibleSuperPointAtCandidate: firstAccess,
    preSuperLivingCapitalAtFireNominal: 0,
    preSuperMortgageCapitalAtFireNominal: 0,
    postSuperFundingGapAtFirstAccessNominal: 0,
    positivePostSuperGapAtFirstAccessNominal: 0,
    positivePostSuperGapCapitalAtFireNominal: 0,
    analyticalTotalRequiredAccessibleCapitalAtFireNominal: 0,
    simulationAdjustmentNominal: 0,
    totalRequiredAccessibleCapitalAtFireNominal: 0,
    preSuperLivingCapitalAtFireReal: 0,
    preSuperMortgageCapitalAtFireReal: 0,
    postSuperFundingGapAtFirstAccessReal: 0,
    positivePostSuperGapCapitalAtFireReal: 0,
    analyticalTotalRequiredAccessibleCapitalAtFireReal: 0,
    simulationAdjustmentReal: 0,
    totalRequiredAccessibleCapitalAtFireReal: 0,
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
