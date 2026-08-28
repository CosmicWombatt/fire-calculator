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
}

export interface DebtRecyclingTransition {
  debtState: MortgageDebtState
  recyclingAmount: number
  investmentAmount: number
}
