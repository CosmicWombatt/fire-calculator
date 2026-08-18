import type { SuperRuleSet } from '../rules/repository'

export interface Division293Inputs {
  taxableEmploymentIncome: number
  grossConcessional: number
}

export interface Division293Result {
  division293Income: number
  lowTaxContributions: number
  combinedIncomeAndContributions: number
  division293Threshold: number
  amountAboveThreshold: number
  contributionsSubjectToDivision293: number
  division293Applies: boolean
  division293Tax: number
}

function requireNonNegativeFinite(value: number, name: string): void {
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError(`${name} must be finite and non-negative`)
  }
}

export function calculateDivision293(
  inputs: Division293Inputs,
  rules: SuperRuleSet,
): Division293Result {
  requireNonNegativeFinite(
    inputs.taxableEmploymentIncome,
    'taxableEmploymentIncome',
  )
  requireNonNegativeFinite(inputs.grossConcessional, 'grossConcessional')
  requireNonNegativeFinite(
    rules.division293Threshold.value,
    'division293Threshold',
  )
  requireNonNegativeFinite(
    rules.division293TaxRate.value,
    'division293TaxRate',
  )

  if (rules.division293TaxRate.value > 1) {
    throw new RangeError('division293TaxRate must not exceed 1')
  }

  const division293Income = inputs.taxableEmploymentIncome
  const lowTaxContributions = inputs.grossConcessional
  const combinedIncomeAndContributions =
    division293Income + lowTaxContributions
  const division293Threshold = rules.division293Threshold.value
  const division293Applies =
    combinedIncomeAndContributions > division293Threshold
  const amountAboveThreshold = Math.max(
    0,
    combinedIncomeAndContributions - division293Threshold,
  )
  const contributionsSubjectToDivision293 = division293Applies
    ? Math.min(lowTaxContributions, amountAboveThreshold)
    : 0
  const division293Tax =
    contributionsSubjectToDivision293 * rules.division293TaxRate.value

  for (const [name, value] of Object.entries({
    division293Income,
    lowTaxContributions,
    combinedIncomeAndContributions,
    division293Threshold,
    amountAboveThreshold,
    contributionsSubjectToDivision293,
    division293Tax,
  })) {
    requireNonNegativeFinite(value, name)
  }

  return {
    division293Income,
    lowTaxContributions,
    combinedIncomeAndContributions,
    division293Threshold,
    amountAboveThreshold,
    contributionsSubjectToDivision293,
    division293Applies,
    division293Tax,
  }
}
