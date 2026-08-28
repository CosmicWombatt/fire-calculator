export interface MortgageDebtState {
  privateDebt: number
  deductibleDebt: number
  offset: number
}

export interface DebtRecyclingTransition {
  debtState: MortgageDebtState
  recyclingAmount: number
  investmentAmount: number
}
