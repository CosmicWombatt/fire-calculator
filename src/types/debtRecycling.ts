import type { ISODate, ModelAssumptions, MortgageInput } from './inputs'
import type { RuleCurrency, RuleSetSummary } from './result'

export interface MortgageDebtState {
  privateDebt: number
  deductibleDebt: number
  offset: number
}

export interface AggregateInvestmentState {
  marketValueNominal: number
  aggregateCostBaseNominal: number
}

export type InvestmentOwnership =
  | { type: 'person'; personId: string }
  | { type: 'joint50'; personAId: string; personBId: string }

export type FixedRecyclingTrancheNominal =
  | 25_000
  | 50_000
  | 100_000
  | 200_000

export type RecyclingTrancheStrategy =
  | { type: 'fixed'; trancheNominal: FixedRecyclingTrancheNominal }
  | { type: 'ladder' }

export interface PlannedLoanSplit {
  splitId: string
  openingNominal: number
  standardRungNominal?: number
  isFinalResidual: boolean
}

export interface StandalonePersonTaxInput {
  personId: string
  /** V1 standalone simplification: treated as baseline net labour income. */
  taxableNonInvestmentIncome: number
}

export interface DebtRecyclingComparisonInput {
  asOfDate: ISODate
  relationshipStatus: 'single' | 'couple'
  mortgage: MortgageInput
  monthlyExcessCash: number
  people: StandalonePersonTaxInput[]
  ownership: InvestmentOwnership
  debtRecyclingOwnership: InvestmentOwnership
  recyclingTrancheStrategy: RecyclingTrancheStrategy
  assumptions: Pick<
    ModelAssumptions,
    | 'nonSuperNominalReturnAfterFeesBeforeTax'
    | 'incomeReturnShare'
    | 'frankingCreditRate'
    | 'inflation'
  >
}

export type DebtRecyclingBaselineStrategy = 'offset' | 'direct_invest'

/** Each identity flow is signed by its effect on wealth (§21.3). */
export interface DebtRecyclingYearFlows {
  cashPutIn: number
  investmentReturnBeforeTax: number
  investmentIncomeTax: number
  deductibleInterestTaxBenefit: number
  interestCharged: number
  realisedCgt: number
  changeInEmbeddedCgt: number
  // Context only, not in the identity.
  investmentPurchases: number
  deductibleInterest: number
  frankingCredits: number
}

/** One row per 12-month period, per strategy series. */
export interface DebtRecyclingYearRow {
  periodStart: ISODate
  /** The anniversary, the first day after the period. */
  periodEnd: ISODate
  basis: 'today' | 'future'
  openingAfterTaxWealth: number
  flows: DebtRecyclingYearFlows
  /** Zero in future dollars. */
  inflationAdjustment: number
  closing: {
    /** The recycling pool for Debt recycle. */
    cashOffset: number
    investmentMarketValue: number
    embeddedCgt: number
    /** All mortgage debt for the two baselines. */
    privateDebt: number
    /** Zero for the two baselines. */
    deductibleDebt: number
    afterTaxWealth: number
  }
  todayDollarFactorAtPeriodEnd: number
}

export interface DebtRecyclingWealthSnapshot {
  date: ISODate
  afterTaxWealthNominal: number
  afterTaxWealthReal: number
  /** Component diagnostics used to reconcile baseline strategy checkpoints. */
  cashOffsetNominal?: number
  investmentMarketValueNominal?: number
  aggregateInvestmentCostBaseNominal?: number
  embeddedCgtTaxNominal?: number
  mortgageDebtNominal?: number
  /** Debt diagnostics are populated only for debt-recycling strategies. */
  privateDebtNominal?: number
  deductibleDebtNominal?: number
  recyclingPoolNominal?: number
  activeLadderRungNominal?: number
  activeLadderHoldingCount?: number
  ladderCycleNumber?: number
  nextLadderTargetNominal?: number
  /** Yearly flows and real closing components at the period-end anniversary. */
  flowsNominal?: DebtRecyclingYearFlows
  flowsReal?: DebtRecyclingYearFlows
  cashOffsetReal?: number
  investmentMarketValueReal?: number
  embeddedCgtTaxReal?: number
  privateDebtReal?: number
  deductibleDebtReal?: number
  todayDollarFactorAtPeriodEnd?: number
}

export interface DebtRecyclingStrategyWealthSeries {
  strategyId: string
  label: string
  snapshots: DebtRecyclingWealthSnapshot[]
}

export interface DebtRecyclingScenarioResult {
  strategy: DebtRecyclingBaselineStrategy
  comparisonDate: ISODate
  mortgagePayoffDate: ISODate
  monthsSimulated: number
  cashOffsetNominal: number
  cashOffsetReal: number
  investmentMarketValueNominal: number
  investmentMarketValueReal: number
  aggregateInvestmentCostBaseNominal: number
  aggregateInvestmentCostBaseReal: number
  terminalEmbeddedCgtTaxNominal: number
  terminalEmbeddedCgtTaxReal: number
  cumulativeRealisedGainNominal: number
  cumulativeRealisedCgtTaxNominal: number
  cumulativeInvestmentCashIncomeNominal: number
  cumulativeInvestmentFrankingCreditsNominal: number
  cumulativeInvestmentIncomeTaxNominal: number
  cumulativeInvestmentCapitalGrowthNominal: number
  mortgageDebtNominal: number
  mortgageDebtReal: number
  afterTaxStrategyWealthNominal: number
  afterTaxStrategyWealthReal: number
  totalExternalExcessCashNominal: number
  totalInvestmentContributionsNominal: number
  wealthSnapshots: DebtRecyclingWealthSnapshot[]
}

export interface DebtRecyclingComparisonResult {
  comparisonDate: ISODate
  baselineMortgagePayoffDate: ISODate
  offset: DebtRecyclingScenarioResult
  directInvest: DebtRecyclingScenarioResult
  debtRecycle: StandaloneDebtRecyclingResult
}

export interface RecyclingEventDiagnostic {
  date: ISODate
  eventType: 'recycle' | 'ladder_rollover'
  ladderCycleNumber?: number
  oldRungNominal?: number
  soldHoldingCount?: number
  soldRungsNominal?: number[]
  nextTargetNominal?: number
  holdingMonths?: number
  marketValueBeforeSaleNominal?: number
  costBaseBeforeSaleNominal?: number
  realisedCgtTaxNominal?: number
  afterTaxSaleProceedsNominal?: number
  recyclingPoolContributionNominal?: number
  linkedDeductiblePrincipalBeforeNominal?: number
  targetTrancheNominal: number
  recycledAmountNominal: number
  privateDebtBeforeNominal: number
  privateDebtAfterNominal: number
  deductibleDebtBeforeNominal: number
  deductibleDebtAfterNominal: number
  recyclingPoolBeforeNominal: number
  recyclingPoolAfterNominal: number
  grossDebtBeforeNominal?: number
  grossDebtAfterNominal?: number
  completedLadderCycle?: boolean
  nextLadderTargetNominal?: number
  activeInvestmentLoanSplitsBefore?: number
  activeInvestmentLoanSplitsAfter?: number
  plannedSplitId?: string
  activeStandardRungsAfterNominal?: number[]
}

export interface StandaloneStrategyTaxCheckpointPerson {
  grossedUpInvestmentIncomeNominal: number
  frankingCreditsNominal: number
  investmentIncomeTaxNominal: number
  deductibleInterestNominal: number
  deductibleInterestTaxBenefitNominal: number
  netOrdinaryStrategyTaxNominal: number
}

export interface StandaloneStrategyTaxCheckpoint {
  financialYearEnding: number
  throughMonth: ISODate
  debtRecycledInvestmentMarketValueNominal: number
  byPerson: Readonly<Record<string, StandaloneStrategyTaxCheckpointPerson>>
}

export interface StandaloneDebtRecyclingResult {
  strategy: 'debt_recycle'
  comparisonDate: ISODate
  mortgagePayoffDate: ISODate
  monthsSimulated: number
  cashOffsetNominal: number
  cashOffsetReal: number
  commonStartingOffsetNominal: number
  remainingRecyclingPoolNominal: number
  investmentMarketValueNominal: number
  investmentMarketValueReal: number
  aggregateInvestmentCostBaseNominal: number
  aggregateInvestmentCostBaseReal: number
  terminalEmbeddedCgtTaxNominal: number
  terminalEmbeddedCgtTaxReal: number
  cumulativeRealisedGainNominal: number
  cumulativeRealisedCgtTaxNominal: number
  cumulativeInvestmentCashIncomeNominal: number
  cumulativeInvestmentFrankingCreditsNominal: number
  cumulativeInvestmentIncomeTaxNominal: number
  cumulativeNetOrdinaryStrategyTaxNominal: number
  cumulativeInvestmentCapitalGrowthNominal: number
  strategyTaxCheckpoints: StandaloneStrategyTaxCheckpoint[]
  grossMortgageDebtNominal: number
  grossMortgageDebtReal: number
  privateDebtNominal: number
  privateDebtReal: number
  deductibleDebtNominal: number
  deductibleDebtReal: number
  cumulativeGrossMortgageInterestNominal: number
  cumulativeDeductibleInterestNominal: number
  cumulativeDeductibleInterestReal: number
  cumulativeDeductibleInterestTaxBenefitNominal: number
  cumulativeDeductibleInterestTaxBenefitReal: number
  totalRecycledNominal: number
  totalRecycledReal: number
  recyclingEventCount: number
  firstRecyclingDate?: ISODate
  lastRecyclingDate?: ISODate
  /** Mean calendar-month gap between consecutive events; null below 2 events. */
  averageMonthsBetweenRecyclingEvents: number | null
  recyclingEvents: RecyclingEventDiagnostic[]
  directOwnership: InvestmentOwnership
  debtRecyclingOwnership: InvestmentOwnership
  trancheStrategy: RecyclingTrancheStrategy
  ladderRolloverCount: number
  plannedLoanSplits: PlannedLoanSplit[]
  loanSplitsRequired: number
  /** @deprecated Internal active-deductible-split diagnostic; use loanSplitsRequired for lender complexity. */
  maximumInvestmentLoanSplits: number
  mortgageDebtNominal: number
  mortgageDebtReal: number
  afterTaxStrategyWealthNominal: number
  afterTaxStrategyWealthReal: number
  totalExternalExcessCashNominal: number
  totalInvestmentContributionsNominal: number
  wealthSnapshots: DebtRecyclingWealthSnapshot[]
}

export interface DebtRecyclingTransition {
  debtState: MortgageDebtState
  recyclingAmount: number
  investmentAmount: number
}

export interface OffsetScenarioCase {
  id: string
  directOwnership: InvestmentOwnership
  result: DebtRecyclingScenarioResult
  isTiedHighestOutcome: boolean
}

export interface DirectInvestScenarioCase {
  id: string
  directOwnership: InvestmentOwnership
  result: DebtRecyclingScenarioResult
  matchedOffsetCaseId: string
  afterTaxWealthDifferenceVsOffsetReal: number
  isTiedHighestOutcome: boolean
}

export interface DebtRecycleScenarioCase {
  id: string
  directOwnership: InvestmentOwnership
  debtRecyclingOwnership: InvestmentOwnership
  trancheStrategy: RecyclingTrancheStrategy
  result: StandaloneDebtRecyclingResult
  matchedOffsetCaseId: string
  matchedDirectInvestCaseId: string
  afterTaxWealthDifferenceVsOffsetReal: number
  afterTaxWealthDifferenceVsMatchedDirectInvestReal: number
  isTiedHighestOutcome: boolean
}

export interface ScenarioComparisonEntry {
  scenarioId: string
  directOwnership: InvestmentOwnership
  debtRecyclingOwnership?: InvestmentOwnership
  trancheStrategy?: RecyclingTrancheStrategy
  afterTaxStrategyWealthReal: number
  differenceFromHighestOutcomeReal: number
  isTiedHighestOutcome: boolean
  recyclingEventCount?: number
  totalRecycledNominal?: number
  firstRecyclingDate?: ISODate
  lastRecyclingDate?: ISODate
  averageMonthsBetweenRecyclingEvents?: number | null
  loanSplitsRequired?: number
  /** @deprecated Internal active-deductible-split diagnostic; use loanSplitsRequired. */
  maximumInvestmentLoanSplits?: number
}

export interface ScenarioComparisonGroup {
  id: string
  entries: ScenarioComparisonEntry[]
}

export type StandaloneStrategyFamily =
  | 'offset'
  | 'direct_invest'
  | 'debt_recycle'

export interface HighestFamilyOutcome {
  family: StandaloneStrategyFamily
  scenarioId: string
  afterTaxStrategyWealthReal: number
  isTiedHighestOverall: boolean
}

export interface DebtRecyclingScenarioMatrixResult {
  modelVersion: string
  asOfDate: ISODate
  ruleSetSummary: RuleSetSummary<'tax' | 'medicare'>
  ruleCurrency: RuleCurrency
  comparisonDate: ISODate
  selected: DebtRecyclingComparisonResult
  selectedWealthSeries: DebtRecyclingStrategyWealthSeries[]
  offset: {
    cases: OffsetScenarioCase[]
    highestOutcomeCases: OffsetScenarioCase[]
  }
  directInvest: {
    cases: DirectInvestScenarioCase[]
    highestOutcomeCases: DirectInvestScenarioCase[]
    ownershipComparisons: ScenarioComparisonGroup[]
  }
  debtRecycle: {
    cases: DebtRecycleScenarioCase[]
    highestOutcomeCases: DebtRecycleScenarioCase[]
    directOwnershipComparisons: ScenarioComparisonGroup[]
    debtRecyclingOwnershipComparisons: ScenarioComparisonGroup[]
    trancheComparisons: ScenarioComparisonGroup[]
    highestOutcomeDifferenceVsBestDirectInvestReal: number
  }
  overall: {
    familyHighestOutcomes: HighestFamilyOutcome[]
    highestProjectedOutcomes: HighestFamilyOutcome[]
    bestDirectInvestDifferenceVsBestOffsetReal: number
    bestDebtRecycleDifferenceVsBestOffsetReal: number
    bestDebtRecycleDifferenceVsBestDirectInvestReal: number
  }
}

export type BreakevenStrategy =
  | {
      family: 'direct_invest'
      directOwnership: InvestmentOwnership
    }
  | {
      family: 'debt_recycle'
      directOwnership: InvestmentOwnership
      debtRecyclingOwnership: InvestmentOwnership
      trancheStrategy: RecyclingTrancheStrategy
    }

export type BreakevenReturnResult =
  | {
      status: 'found'
      breakevenAnnualNominalReturn: number
      iterations: number
      lowerBound: number
      upperBound: number
      wealthDifferenceAtSolutionReal: number
      comparisonDate: ISODate
    }
  | {
      status: 'no_crossing' | 'non_monotonic'
      lowerBound: number
      upperBound: number
      lowerWealthDifferenceReal: number
      upperWealthDifferenceReal: number
      comparisonDate: ISODate
    }
