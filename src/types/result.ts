import type { ISODate } from './inputs'
import type { ProjectionMonth } from './projection'
import type { ModelWarning } from './warnings'

// The specification names these summaries but does not yet define their fields.
export type RuleSetSummary = Record<string, unknown>
export type AssumptionsSummary = Record<string, unknown>

export interface FireCapitalRequirement {
  // PV at FIRE of living expenses before first accessible super.
  preSuperLivingCapitalAtFireReal: number
  // PV/value at FIRE of mortgage obligations before first accessible super.
  preSuperMortgageCapitalAtFireReal: number
  // Signed funding gap at first super access; this may be negative.
  postSuperFundingGapAtFirstAccessReal: number
  // PV at FIRE of the positive portion of the post-super funding gap.
  positivePostSuperGapCapitalAtFireReal: number
  totalRequiredAccessibleCapitalAtFireReal: number
}

export interface FireResult {
  asOfDate: ISODate
  projectionStartDate: ISODate
  projectionEndDate: ISODate

  financialIndependenceDate: ISODate | null
  fireDate: ISODate | null
  fireAgeByPerson: Record<string, number> | null
  yearsToFire: number | null

  fireNumberTodayReal: number | null
  capitalRequirementAtFire: FireCapitalRequirement | null
  accessibleNonSuperAtFireReal: number | null
  ringfencedOffsetEmergencyCashAtFireReal: number
  mortgageExcessOffsetAtFireReal: number
  mortgageOffsetBalanceAtFireReal: number
  capitalSurplusAtFireReal: number | null

  additionalWorkAfterFireMonths: number
  targetAge: number
  targetEndingBalanceReal: number
  projectedEndingBalanceAtFireReal: number | null
  additionalProjectedLegacyFromAdditionalWorkReal: number | null

  concessionalCapHeadroomRealByPerson: Record<string, number>

  superAccessByPerson: Record<
    string,
    {
      accessDate: ISODate
      projectedBalanceAtAccessReal: number
    }
  >

  balancesAtFire?: {
    nonSuperReal: number
    ringfencedOffsetEmergencyCashReal: number
    mortgageExcessOffsetReal: number
    mortgageOffsetBalanceReal: number
    superRealByPerson: Record<string, number>
    debtReal: number
  }

  mortgagesAtFire?: Array<{
    id: string
    treatment: 'continue_repayments' | 'pay_off'
    projectedBalanceReal: number
    mortgageOffsetBalanceReal: number
    ringfencedOffsetEmergencyCashReal: number
    offsetAvailableForPayoffReal: number
    remainingPayoffFromAccessibleAssetsReal: number
  }>

  validation: {
    pvDefinedFireDateValidated: boolean | null
    firstUnfundedMonth?: ISODate
    solverError?: string
  }

  ruleSetSummary: RuleSetSummary
  assumptionsSummary: AssumptionsSummary

  warnings: ModelWarning[]
  projection: ProjectionMonth[]
}
