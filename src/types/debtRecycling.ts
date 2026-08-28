import type { ISODate, ModelAssumptions, MortgageInput } from './inputs'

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

export type InvestmentRealisationStrategy =
  | 'buy_and_hold'
  | 'annual_sell_rebuy'

export type FixedRecyclingTrancheNominal =
  | 25_000
  | 50_000
  | 100_000
  | 200_000

export type RecyclingTrancheStrategy =
  | { type: 'fixed'; trancheNominal: FixedRecyclingTrancheNominal }
  | { type: 'ladder' }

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
  realisationStrategy: InvestmentRealisationStrategy
  assumptions: Pick<
    ModelAssumptions,
    | 'nonSuperNominalReturnAfterFeesBeforeTax'
    | 'incomeReturnShare'
    | 'frankingCreditRate'
    | 'inflation'
  >
}

export type DebtRecyclingBaselineStrategy = 'offset' | 'direct_invest'

export interface DebtRecyclingScenarioResult {
  strategy: DebtRecyclingBaselineStrategy
  comparisonDate: ISODate
  mortgagePayoffDate: ISODate
  monthsSimulated: number
  cashOffsetNominal: number
  investmentMarketValueNominal: number
  aggregateInvestmentCostBaseNominal: number
  terminalEmbeddedCgtTaxNominal: number
  cumulativeRealisedGainNominal: number
  cumulativeRealisedCgtTaxNominal: number
  mortgageDebtNominal: number
  afterTaxStrategyWealthNominal: number
  afterTaxStrategyWealthReal: number
  totalExternalExcessCashNominal: number
  totalInvestmentContributionsNominal: number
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
  targetTrancheNominal: number
  recycledAmountNominal: number
  privateDebtBeforeNominal: number
  privateDebtAfterNominal: number
  deductibleDebtBeforeNominal: number
  deductibleDebtAfterNominal: number
  recyclingPoolBeforeNominal: number
  recyclingPoolAfterNominal: number
}

export interface StandaloneDebtRecyclingResult {
  strategy: 'debt_recycle'
  comparisonDate: ISODate
  mortgagePayoffDate: ISODate
  monthsSimulated: number
  cashOffsetNominal: number
  commonStartingOffsetNominal: number
  remainingRecyclingPoolNominal: number
  investmentMarketValueNominal: number
  aggregateInvestmentCostBaseNominal: number
  terminalEmbeddedCgtTaxNominal: number
  cumulativeRealisedGainNominal: number
  cumulativeRealisedCgtTaxNominal: number
  grossMortgageDebtNominal: number
  privateDebtNominal: number
  deductibleDebtNominal: number
  cumulativeGrossMortgageInterestNominal: number
  cumulativeDeductibleInterestNominal: number
  cumulativeDeductibleInterestTaxBenefitNominal: number
  totalRecycledNominal: number
  recyclingEventCount: number
  firstRecyclingDate?: ISODate
  lastRecyclingDate?: ISODate
  /** Mean calendar-month gap between consecutive events; null below 2 events. */
  averageMonthsBetweenRecyclingEvents: number | null
  recyclingEvents: RecyclingEventDiagnostic[]
  ownership: InvestmentOwnership
  realisationStrategy: InvestmentRealisationStrategy
  trancheStrategy: RecyclingTrancheStrategy
  mortgageDebtNominal: number
  afterTaxStrategyWealthNominal: number
  afterTaxStrategyWealthReal: number
  totalExternalExcessCashNominal: number
  totalInvestmentContributionsNominal: number
}

export interface DebtRecyclingTransition {
  debtState: MortgageDebtState
  recyclingAmount: number
  investmentAmount: number
}

export interface OffsetScenarioCase {
  id: string
  ownership: InvestmentOwnership
  realisationStrategy: InvestmentRealisationStrategy
  result: DebtRecyclingScenarioResult
  isTiedHighestOutcome: boolean
}

export interface DirectInvestScenarioCase {
  id: string
  ownership: InvestmentOwnership
  realisationStrategy: InvestmentRealisationStrategy
  result: DebtRecyclingScenarioResult
  matchedOffsetCaseId: string
  afterTaxWealthDifferenceVsOffsetReal: number
  isTiedHighestOutcome: boolean
}

export interface DebtRecycleScenarioCase {
  id: string
  ownership: InvestmentOwnership
  realisationStrategy: InvestmentRealisationStrategy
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
  ownership: InvestmentOwnership
  realisationStrategy: InvestmentRealisationStrategy
  trancheStrategy?: RecyclingTrancheStrategy
  afterTaxStrategyWealthReal: number
  differenceFromHighestOutcomeReal: number
  isTiedHighestOutcome: boolean
  recyclingEventCount?: number
  totalRecycledNominal?: number
  firstRecyclingDate?: ISODate
  lastRecyclingDate?: ISODate
  averageMonthsBetweenRecyclingEvents?: number | null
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
  comparisonDate: ISODate
  selected: DebtRecyclingComparisonResult
  offset: {
    cases: OffsetScenarioCase[]
    highestOutcomeCases: OffsetScenarioCase[]
  }
  directInvest: {
    cases: DirectInvestScenarioCase[]
    highestOutcomeCases: DirectInvestScenarioCase[]
    ownershipComparisons: ScenarioComparisonGroup[]
    realisationComparisons: ScenarioComparisonGroup[]
  }
  debtRecycle: {
    cases: DebtRecycleScenarioCase[]
    highestOutcomeCases: DebtRecycleScenarioCase[]
    ownershipComparisons: ScenarioComparisonGroup[]
    realisationComparisons: ScenarioComparisonGroup[]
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
      ownership: InvestmentOwnership
      realisationStrategy: InvestmentRealisationStrategy
    }
  | {
      family: 'debt_recycle'
      ownership: InvestmentOwnership
      realisationStrategy: InvestmentRealisationStrategy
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
