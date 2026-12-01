import type { MissingRuleCoverage, RuleMetadata, RuleValueProvenance } from '../rules/repository'
import type { FutureRulePolicy, ISODate } from './inputs'
import type { ProjectionMonth } from './projection'
import type { ModelWarning } from './warnings'

export type RuleFamily = 'tax' | 'medicare' | 'super' | 'pension'
export type StoredRuleValue =
  | number | string | boolean
  | readonly StoredRuleValue[]
  | { readonly [key: string]: StoredRuleValue }

export interface RuleValueSummary extends RuleValueProvenance {
  value: StoredRuleValue
  projectedFromEffectiveFrom?: ISODate
}

export type RuleResolutionSummary =
  | {
      status: 'resolved'
      requestedDate: ISODate
      metadata: RuleMetadata
      configuredFuturePolicy: FutureRulePolicy
      appliedFuturePolicy: FutureRulePolicy | null
      explicitKnownHorizonEnd?: ISODate
      projectedBeyondKnownHorizon: boolean
      unsupportedStatutoryIndexation: boolean
      values: Record<string, RuleValueSummary>
    }
  | MissingRuleCoverage

export interface RuleVersionUsed {
  effectiveFrom: ISODate
  effectiveTo?: ISODate
  sourceName: string
  sourceUrl: string
  retrievedAt: ISODate
  firstMonth: ISODate
  lastMonth: ISODate
  values: Record<string, StoredRuleValue>
}

export interface RuleSetSummary<F extends RuleFamily = RuleFamily> {
  asOf: Record<F, RuleResolutionSummary>
  projectionEnd: Record<F, RuleResolutionSummary>
  versionsUsed: Record<F, RuleVersionUsed[]>
  methodology?: {
    cpiProxy: number
    nationalRealWageGrowthProxy: number
    nationalNominalWageGrowthProxy: number
    deductions: string
    agePensionRate: string
  }
}
export type AssumptionsSummary = Record<string, unknown>

export type RuleCurrencyReason =
  | 'refresh_older_than_six_months'
  | 'known_change_date_passed'

export interface RuleCurrency {
  lastConfirmedRefresh: ISODate
  staleAfter: ISODate
  knownChangeDates: ISODate[]
  overdue: boolean
  overdueReasons: RuleCurrencyReason[]
}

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
  minimumAccessibleAssetsReal: number
  minimumAccessibleAssetsMonth: ISODate
  unfundedSpendingReal: number
  unfundedMonthCount: number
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
  ruleCurrency: RuleCurrency
  assumptionsSummary: AssumptionsSummary

  warnings: ModelWarning[]
  firstUnfundedMonthInProjection: ISODate | null
  projection: ProjectionMonth[]
}
