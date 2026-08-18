import type { ISODate } from './inputs'
import type { ModelWarning } from './warnings'

export interface ProjectionMonth {
  date: ISODate
  people: PersonProjection[]

  // Returned projection values are in as-of-date real dollars.
  nonSuperBalanceReal: number
  ringfencedOffsetEmergencyCashReal: number
  debtBalanceReal: number
  householdEmploymentIncomeReal: number
  householdTaxReal: number
  expensesReal: number
  debtRepaymentsReal: number
  agePensionReal: number
  // Already-modelled cash supplied by invested assets in this month.
  // Zero while working; excludes any opening lump-sum mortgage payoff.
  portfolioFundingRequiredReal?: number
  accessibleInvestableAssetsReal: number
  totalInvestableAssetsReal: number

  hasRetired: boolean
  retirementFeasibleFromHere?: boolean
  warnings: ModelWarning[]
}

export interface PersonProjection {
  id: string
  exactAge: number
  superAccumulationBalanceReal: number
  superRetirementBalanceReal: number
  canAccessSuper: boolean
  grossConcessionalContributionsReal: number
  additionalConcessionalContributionHeadroomReal: number
  contributionsTaxReal: number
  division293TaxReal: number
}
