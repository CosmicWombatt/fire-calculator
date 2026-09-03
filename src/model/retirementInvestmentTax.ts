/**
 * Financially neutral retirement-tax calculation boundary. The legacy shadow
 * adapter remains available for Milestone 2 callers, while active simulations
 * consume this mode-independent name.
 */
export {
  evaluateRetirementOpeningGainTax,
  settleRetirementInvestmentTaxShadowMonth as settleRetirementInvestmentTaxMonth,
} from './retirementInvestmentTaxShadow'

export type {
  RetirementInvestmentTaxPersonDiagnostic,
  RetirementInvestmentTaxPersonState,
  RetirementInvestmentTaxShadowMonth as RetirementInvestmentTaxMonth,
  RetirementInvestmentTaxState,
} from './retirementInvestmentTaxShadow'
