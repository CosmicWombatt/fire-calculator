export type ModelWarningCode =
  | 'CONCESSIONAL_CAP_EXCEEDED'
  | 'DIV293_APPLIES'
  | 'DIV296_NOT_MODELLED'
  | 'MLS_NOT_MODELLED'
  | 'HELP_NOT_MODELLED'
  | 'AGE_PENSION_TAX_APPROXIMATED'
  | 'AGE_PENSION_RATE_INDEXATION_APPROXIMATED'
  | 'AGE_PENSION_RESIDENCE_ASSUMED'
  | 'TRANSFER_BALANCE_HISTORY_REQUIRED'
  | 'RULES_PROJECTED_BEYOND_KNOWN_HORIZON'
  | 'NEGATIVE_INVESTABLE_SURPLUS'
  | 'INSUFFICIENT_PRE_SUPER_LIQUIDITY'
  | 'PV_SIMULATION_MISMATCH'
  | 'SOLVER_FAILED_TO_BRACKET'
  | 'UNSUPPORTED_RULE_INDEXATION'
  | 'MORTGAGE_NEGATIVE_AMORTISATION'
  | 'CGT_MINIMUM_RATE_EXEMPTION_NOT_MODELLED'

export interface ModelWarning {
  code: ModelWarningCode
  message: string
  concessionalCapBreach?: {
    personId: string
    firstBreachTransactionDate: string
    financialYear: string
    generalConcessionalCap: number
    employerContribution: number
    voluntaryConcessionalContribution: number
    totalConcessionalContributions: number
    capExcess: number
  }
}
