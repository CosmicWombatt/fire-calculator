import type { ISODate } from './inputs'
import type { ModelWarning } from './warnings'

export interface ProjectionMonth {
  date: ISODate
  people: PersonProjection[]

  // Returned projection values are in as-of-date real dollars.
  nonSuperBalanceReal: number
  nonSuperBalanceRealByPerson: Record<string, number>
  ringfencedOffsetEmergencyCashReal: number
  debtBalanceReal: number
  householdEmploymentIncomeReal: number
  householdTaxReal: number
  nonSuperOrdinaryInvestmentTaxReal: number
  nonSuperInvestmentTaxDragReal: number
  superInvestmentTaxDragReal: number
  estimatedFutureCgtDragReal: number
  expensesReal: number
  debtRepaymentsReal: number
  agePensionReal: number
  householdSpendingReal: number
  retirementPortfolioWithdrawalsReal: number
  mortgageExcessOffsetReal: number
  retirementCashReserveReal: number
  cashReservesReal: number
  accessibleInvestableAssetsReal: number
  totalInvestableAssetsReal: number

  hasRetired: boolean
  retirementFeasibleFromHere?: boolean
  warnings: ModelWarning[]
}

export interface PersonProjection {
  id: string
  exactAge: number
  nonSuperBalanceReal?: number
  retirementOrdinaryInvestmentTaxReal?: number
  superAccumulationBalanceReal: number
  superRetirementBalanceReal: number
  canAccessSuper: boolean
  grossConcessionalContributionsReal: number
  additionalConcessionalContributionHeadroomReal: number
  contributionsTaxReal: number
  division293TaxReal: number
}
