import { createProjectedAustralianRuleRepository } from '../rules/continuation'
import { ProjectionRuleGapError } from '../rules/ruleGapError'
import type { ISODate, PersonInputs } from '../types/inputs'
import { calculateMaximumModelledExtraContribution } from './calculateContributions'

export interface MaximumModelledExtraContributionInput {
  asOfDate: ISODate
  inflation: number
  person: Pick<
    PersonInputs,
    | 'annualSalaryExcludingSuper'
    | 'annualBonus'
    | 'annualSalarySacrifice'
    | 'employerSuperRate'
    | 'bonusQualifiesForSuper'
  >
}

export function getMaximumModelledExtraContribution(
  input: MaximumModelledExtraContributionInput,
): number {
  const resolution = createProjectedAustralianRuleRepository(
    input.inflation,
  ).resolveSuper(input.asOfDate)
  if (resolution.status === 'missing') {
    throw new ProjectionRuleGapError('super', input.asOfDate)
  }
  return calculateMaximumModelledExtraContribution(input.person, resolution.value)
}

export function getMaxSuperContributionThisYear(
  input: MaximumModelledExtraContributionInput,
): number {
  return Math.min(
    getMaximumModelledExtraContribution(input),
    input.person.annualSalaryExcludingSuper + input.person.annualBonus,
  )
}
