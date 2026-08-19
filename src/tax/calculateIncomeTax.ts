import type { ResidentIncomeTaxBracket, ResidentIncomeTaxRuleSet } from '../rules/repository'

export interface TaxBreakdown {
  taxableIncome: number
  effectiveAnnualTaxDeductions: number
  grossIncomeTax: number
  lowIncomeTaxOffset: number
  workingAustraliansTaxOffset: number
  incomeTaxAfterOffsets: number
  medicareLevy: number
  totalTax: number
}

function findBracket(income: number, brackets: readonly ResidentIncomeTaxBracket[]): ResidentIncomeTaxBracket {
  let result: ResidentIncomeTaxBracket | undefined
  for (const bracket of brackets) if (bracket.threshold <= income) result = bracket
  if (result === undefined) throw new RangeError('resident tax rules do not cover taxable income')
  return result
}

export function calculateGrossResidentIncomeTax(income: number, rules: ResidentIncomeTaxRuleSet): number {
  const value = Math.max(0, income)
  const bracket = findBracket(value, rules.residentRates.value)
  return Math.max(0, bracket.baseTax + (value - bracket.threshold) * bracket.marginalRate)
}

export function calculateLowIncomeTaxOffset(income: number, rules: ResidentIncomeTaxRuleSet): number {
  const value = Math.max(0, income)
  const rule = rules.lowIncomeTaxOffset.value
  if (value <= rule.fullOffsetThreshold) return rule.maximum
  if (value <= rule.firstTaperEnd) return Math.max(0, rule.maximum - (value - rule.fullOffsetThreshold) * rule.firstTaperRate)
  if (value <= rule.secondTaperEnd) {
    const atSecondBand = rule.maximum - (rule.firstTaperEnd - rule.fullOffsetThreshold) * rule.firstTaperRate
    return Math.max(0, atSecondBand - (value - rule.firstTaperEnd) * rule.secondTaperRate)
  }
  return 0
}

export function calculateWorkingAustraliansTaxOffset(netLabourIncome: number, rules: ResidentIncomeTaxRuleSet): number {
  const rule = rules.workingAustraliansTaxOffset.value
  return rule.enabled
    ? Math.min(rule.maximum, calculateGrossResidentIncomeTax(Math.max(0, netLabourIncome), rules))
    : 0
}

export function calculateResidentIncomeTax(
  taxableIncome: number,
  taxRules: ResidentIncomeTaxRuleSet,
  options: { netLabourIncome?: number; effectiveAnnualTaxDeductions?: number; medicareLevy?: number } = {},
): TaxBreakdown {
  if (!Number.isFinite(taxableIncome)) throw new RangeError('taxableIncome must be finite')
  const income = Math.max(0, taxableIncome)
  const grossIncomeTax = calculateGrossResidentIncomeTax(income, taxRules)
  const lowIncomeTaxOffset = Math.min(grossIncomeTax, calculateLowIncomeTaxOffset(income, taxRules))
  const workingAustraliansTaxOffset = Math.min(
    grossIncomeTax - lowIncomeTaxOffset,
    calculateWorkingAustraliansTaxOffset(options.netLabourIncome ?? income, taxRules),
  )
  const incomeTaxAfterOffsets = Math.max(0, grossIncomeTax - lowIncomeTaxOffset - workingAustraliansTaxOffset)
  const medicareLevy = options.medicareLevy ?? 0
  return {
    taxableIncome: income,
    effectiveAnnualTaxDeductions: options.effectiveAnnualTaxDeductions ?? 0,
    grossIncomeTax,
    lowIncomeTaxOffset,
    workingAustraliansTaxOffset,
    incomeTaxAfterOffsets,
    medicareLevy,
    totalTax: incomeTaxAfterOffsets + medicareLevy,
  }
}
