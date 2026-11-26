import type { ISODate } from './inputs'
import type { ProjectionMonth } from './projection'
import type { ModelWarning } from './warnings'

// The specification names these summaries but does not yet define their fields.
export type RuleSetSummary = Record<string, unknown>
export type AssumptionsSummary = Record<string, unknown>

export type SequenceOfReturnsScenarioId =
  | 'expected'
  | 'early_downturn'
  | 'market_crash'
  | 'extended_downturn'

export interface SequenceOfReturnsScenarioResult {
  id: SequenceOfReturnsScenarioId
  passed: boolean
  failureReason: 'unfunded_month' | 'target_ending_balance' | null
  failureDate: ISODate | null
  failureAgeByPerson: Record<string, number> | null
  retirementCashUsedReal: number
  retirementCashRemainingReal: number
  retirementCashExhausted: boolean
  minimumInvestedAssetsReal: number
  projectedEndingAssetsReal: number
}

export interface SequenceOfReturnsResult {
  retirementCashReserveMonths: number
  targetRetirementCashReserveAtFireReal: number
  openingRetirementCashReserveAtFireReal: number
  retirementCashReserveShortfallAtFireReal: number
  scenarios: SequenceOfReturnsScenarioResult[]
}

export interface FireCapitalRequirement {
  // Analytical PV at FIRE of living expenses before first accessible super.
  preSuperLivingCapitalAtFireReal: number
  // Analytical PV/value at FIRE of mortgage obligations before first accessible super.
  preSuperMortgageCapitalAtFireReal: number
  // Analytical signed funding gap at first super access; this may be negative.
  postSuperFundingGapAtFirstAccessReal: number
  // Analytical PV at FIRE of the positive portion of the post-super funding gap.
  positivePostSuperGapCapitalAtFireReal: number
  // Sum of the analytical explanatory components.
  analyticalTotalRequiredAccessibleCapitalAtFireReal: number
  // Signed reconciliation to the authoritative full-simulation total.
  simulationAdjustmentReal: number
  // Authoritative simulation-solved accessible capital requirement.
  totalRequiredAccessibleCapitalAtFireReal: number
}

export interface FireResult {
  modelVersion: string
  asOfDate: ISODate
  projectionStartDate: ISODate
  projectionEndDate: ISODate

  financialIndependenceDate: ISODate | null
  strategyReadyDate: ISODate | null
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
  /** Cumulative real tax reduction from modelled deductible interest before FIRE. */
  estimatedDebtRecyclingTaxBenefitToFireReal?: number | null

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
      projectedBalanceAtAccessReal: number | null
    }
  >

  balancesAtFire?: {
    nonSuperReal: number
    nonSuperRealByPerson: Record<string, number>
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

  sequenceOfReturns: SequenceOfReturnsResult | null

  validation: {
    authoritativeRetirementSimulationValidated: boolean | null
    firstUnfundedMonth?: ISODate
    solverError?: string
  }

  ruleSetSummary: RuleSetSummary
  assumptionsSummary: AssumptionsSummary

  warnings: ModelWarning[]
  projection: ProjectionMonth[]
}
