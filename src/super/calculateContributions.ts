import type { SuperRuleSet } from '../rules/repository'

export interface SuperContributionInputs {
  annualSalaryExcludingSuper: number
  annualBonus: number
  annualSalarySacrifice: number
  employerSuperRate?: number
  bonusQualifiesForSuper: boolean
}

export interface SuperContributionResult {
  qualifyingEarnings: number
  employerSuperRate: number
  employerContribution: number
  grossConcessional: number
  standardContributionsTax: number
  netConcessional: number
  additionalConcessionalContributionHeadroom: number
  capExcess: number
}

function requireNonNegativeFinite(value: number, name: string): void {
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError(`${name} must be finite and non-negative`)
  }
}

function validateInputs(inputs: SuperContributionInputs): void {
  requireNonNegativeFinite(
    inputs.annualSalaryExcludingSuper,
    'annualSalaryExcludingSuper',
  )
  requireNonNegativeFinite(inputs.annualBonus, 'annualBonus')
  requireNonNegativeFinite(
    inputs.annualSalarySacrifice,
    'annualSalarySacrifice',
  )

  if (inputs.employerSuperRate !== undefined) {
    requireNonNegativeFinite(inputs.employerSuperRate, 'employerSuperRate')
  }
}

function validateRules(rules: SuperRuleSet): void {
  for (const [name, rule] of Object.entries({
    sgRate: rules.sgRate,
    generalConcessionalCap: rules.generalConcessionalCap,
    maximumContributionBase: rules.maximumContributionBase,
    contributionsTaxRate: rules.contributionsTaxRate,
  })) {
    requireNonNegativeFinite(rule.value, name)
  }

  if (rules.contributionsTaxRate.value > 1) {
    throw new RangeError('contributionsTaxRate must not exceed 1')
  }
}

export function calculateContributions(
  inputs: SuperContributionInputs,
  rules: SuperRuleSet,
): SuperContributionResult {
  validateInputs(inputs)
  validateRules(rules)

  const qualifyingBonus = inputs.bonusQualifiesForSuper
    ? inputs.annualBonus
    : 0
  const qualifyingEarnings =
    inputs.annualSalaryExcludingSuper + qualifyingBonus
  const sgEarnings = Math.min(
    qualifyingEarnings,
    rules.maximumContributionBase.value,
  )
  const employerSuperRate = inputs.employerSuperRate ?? rules.sgRate.value
  const employerContribution = sgEarnings * employerSuperRate
  const grossConcessional =
    employerContribution + inputs.annualSalarySacrifice
  const standardContributionsTax =
    grossConcessional * rules.contributionsTaxRate.value
  const netConcessional = grossConcessional - standardContributionsTax
  const additionalConcessionalContributionHeadroom = Math.max(
    0,
    rules.generalConcessionalCap.value - grossConcessional,
  )
  const capExcess = Math.max(
    0,
    grossConcessional - rules.generalConcessionalCap.value,
  )

  const result = {
    qualifyingEarnings,
    employerSuperRate,
    employerContribution,
    grossConcessional,
    standardContributionsTax,
    netConcessional,
    additionalConcessionalContributionHeadroom,
    capExcess,
  }

  for (const [name, value] of Object.entries(result)) {
    requireNonNegativeFinite(value, name)
  }

  return result
}

export function calculateMaximumModelledExtraContribution(
  inputs: SuperContributionInputs,
  rules: SuperRuleSet,
): number {
  const withoutVoluntaryContributions = calculateContributions(
    { ...inputs, annualSalarySacrifice: 0 },
    rules,
  )
  return Math.max(
    0,
    rules.generalConcessionalCap.value -
      withoutVoluntaryContributions.employerContribution,
  )
}

export function calculateMaxSuperSalarySacrifice(
  inputs: SuperContributionInputs,
  rules: SuperRuleSet,
): number {
  return Math.min(
    calculateMaximumModelledExtraContribution(inputs, rules),
    inputs.annualSalaryExcludingSuper + inputs.annualBonus,
  )
}
