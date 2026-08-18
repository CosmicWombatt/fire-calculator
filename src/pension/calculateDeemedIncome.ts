import type { PensionRuleSet } from '../rules/repository'
import type { HouseholdInputs } from '../types/inputs'

export type PensionRelationshipStatus = HouseholdInputs['relationshipStatus']

export interface DeemedIncomeResult {
  financialAssetsNominal: number
  relationshipStatus: PensionRelationshipStatus
  lowerRateThresholdNominal: number
  assetsDeemedAtLowerRateNominal: number
  assetsDeemedAtUpperRateNominal: number
  lowerRateAnnualDeemedIncomeNominal: number
  upperRateAnnualDeemedIncomeNominal: number
  annualDeemedIncomeNominal: number
}

export function calculateDeemedIncome(
  financialAssetsNominal: number,
  relationshipStatus: PensionRelationshipStatus,
  pensionRules: PensionRuleSet,
): DeemedIncomeResult {
  assertNonNegativeFinite(financialAssetsNominal, 'financialAssetsNominal')

  const lowerRateThresholdNominal =
    relationshipStatus === 'single'
      ? pensionRules.deemingThresholds.value.single
      : pensionRules.deemingThresholds.value.coupleCombined
  const lowerRate = pensionRules.lowerDeemingRate.value
  const upperRate = pensionRules.upperDeemingRate.value

  assertNonNegativeFinite(
    lowerRateThresholdNominal,
    'lowerRateThresholdNominal',
  )
  assertNonNegativeFinite(lowerRate, 'lowerDeemingRate')
  assertNonNegativeFinite(upperRate, 'upperDeemingRate')

  const assetsDeemedAtLowerRateNominal = Math.min(
    financialAssetsNominal,
    lowerRateThresholdNominal,
  )
  const assetsDeemedAtUpperRateNominal = Math.max(
    0,
    financialAssetsNominal - lowerRateThresholdNominal,
  )
  const lowerRateAnnualDeemedIncomeNominal =
    assetsDeemedAtLowerRateNominal * lowerRate
  const upperRateAnnualDeemedIncomeNominal =
    assetsDeemedAtUpperRateNominal * upperRate
  const annualDeemedIncomeNominal =
    lowerRateAnnualDeemedIncomeNominal +
    upperRateAnnualDeemedIncomeNominal

  assertNonNegativeFinite(
    annualDeemedIncomeNominal,
    'annualDeemedIncomeNominal',
  )

  return {
    financialAssetsNominal,
    relationshipStatus,
    lowerRateThresholdNominal,
    assetsDeemedAtLowerRateNominal,
    assetsDeemedAtUpperRateNominal,
    lowerRateAnnualDeemedIncomeNominal,
    upperRateAnnualDeemedIncomeNominal,
    annualDeemedIncomeNominal,
  }
}

function assertNonNegativeFinite(value: number, name: string): void {
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError(`${name} must be a finite non-negative number`)
  }
}
