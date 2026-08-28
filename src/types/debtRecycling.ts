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
