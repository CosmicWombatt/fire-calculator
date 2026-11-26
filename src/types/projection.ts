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

  // The month's cash need that no accessible asset could fund (§13.4, §17.1).
  unfundedCashFlowReal: number
  // Multiplier from this month's nominal dollars to as-of-date dollars (§4.4).
  todayDollarFactor: number
  // Per-account monthly ledger in nominal dollars (§17.1).
  ledger?: ProjectionLedgerMonth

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

  // Monthly employment figures while working (§4.5, §8). Zero once retired.
  grossEmploymentIncomeReal: number
  // Income tax after offsets, excluding the Medicare levy.
  incomeTaxReal: number
  medicareLevyReal: number
  netEmploymentIncomeReal: number
  // This person's share of the working deductible-interest tax benefit (§7.10).
  deductibleInterestTaxBenefitReal: number
  // Division 293 paid from household cash. division293TaxReal is the total.
  division293PaidFromCashReal: number
}

export type LedgerFlow =
  // Non-super (each person)
  | 'investmentReturn'        // return credited to the balance (§7.9, §13.1)
  | 'surplusInvested'         // working surplus invested, directly or recycled (§13.1, §13.4); retirement surplus (§15.1)
  | 'excessOffsetReleased'    // released excess offset (§12.2)
  | 'investmentTax'           // progressive investment tax refund (+) or the sale that pays it (−), and the opening-gain CGT on any sale (−) (§7.9.4A, §7.9.6, §6.2.3)
  | 'soldForSpending'         // (−) working shortfall sale (§13.4) and retirement withdrawals (§15.2), net of their CGT
  | 'soldForMortgagePayoff'   // (−) retirement-date payoff from assets (§12.3), net of its CGT
  | 'soldForReserve'          // (−) retirement cash reserve carve, net of its CGT (§6.2.3)
  // Super (each person, each phase)
  //   also uses 'investmentReturn', after its investment-tax drag
  | 'contributions'           // gross concessional contributions (§9)
  | 'contributionsTax'        // (−) standard contributions tax
  | 'division293'             // (−) Division 293 paid from super (§9.4)
  | 'withdrawnForSpending'    // (−) retirement withdrawals (§15.2)
  | 'withdrawnForMortgagePayoff' // (−) (§12.3)
  | 'withdrawnForTax'         // (−) fallback that pays progressive investment tax, the CGT on a sale, or the tax on the reserve sale (§7.9.6, §6.2.3)
  | 'phaseTransfer'           // accumulation (−) to retirement phase (+) (§11)
  // Excess offset (household)
  | 'surplusRetained'         // working surplus kept in offset (§13.4)
  | 'released'                // (−) released to non-super (§12.2)
  | 'usedForMortgagePayoff'   // (−) (§12.3)
  // Retirement cash reserve (household)
  | 'carved'                  // (+) (§6.2.3)
  // Mortgage debt (household, by character)
  | 'interest'                // (+) this character's interest (§12.1)
  | 'repayment'               // (−) this character's interest plus its principal paid, excluding fees
  | 'recycled'                // private (−), deductible (+) (§13.1)
  | 'reclassified'            // deductible (−), private (+) (§13.5)
  | 'paidOffFromOffset'       // (−) (§12.3)
  | 'paidOffFromAssets'       // (−) (§12.3)

export interface LedgerAccountMonth {
  openingNominal: number
  // Signed: positive increases the balance. A line that is exactly 0 this
  // month is omitted and counts as 0.
  flowsNominal: Partial<Record<LedgerFlow, number>>
  closingNominal: number
}

export interface ProjectionLedgerMonth {
  nonSuperByPerson: Record<string, LedgerAccountMonth>
  superAccumulationByPerson: Record<string, LedgerAccountMonth>
  superRetirementByPerson: Record<string, LedgerAccountMonth>
  emergencyFund: LedgerAccountMonth
  mortgageExcessOffset: LedgerAccountMonth
  retirementCashReserve: LedgerAccountMonth
  // With debt recycling disabled, all mortgage debt is private.
  privateDebt: LedgerAccountMonth
  deductibleDebt: LedgerAccountMonth
}
