import type { PensionRuleSet } from '../rules/repository'
import type { HouseholdInputs } from '../types/inputs'
import {
  calculateAssessableAssets,
  type AssessableAssetsResult,
  type HouseholdPensionAssetState,
} from './calculateAssessableAssets'
import {
  calculateDeemedIncome,
  type DeemedIncomeResult,
} from './calculateDeemedIncome'

export interface AgePensionInput {
  relationshipStatus: HouseholdInputs['relationshipStatus']
  homeownership: HouseholdInputs['homeownership']
  assumeAgePensionResidenceEligible: boolean
  assets: HouseholdPensionAssetState
  assessableIncomePerFortnightExcludingDeemingNominal?: number
}

export interface AgePensionResult {
  residenceEligible: boolean
  agePensionAge: number
  eligiblePersonIds: readonly string[]
  eligiblePersonCount: number
  assessableAssets: AssessableAssetsResult
  deemedIncome: DeemedIncomeResult
  assessableIncomePerFortnightNominal: number
  incomeFreeAreaPerFortnightNominal: number
  incomeTestReductionPerFortnightNominal: number
  incomeTestPensionPerFortnightNominal: number
  assetThresholdNominal: number
  assetsTestReductionPerFortnightNominal: number
  assetsTestPensionPerFortnightNominal: number
  maximumPensionPerFortnightNominal: number
  pensionPayablePerFortnightNominal: number
  annualPensionPayableNominal: number
  taxTreatment: 'age_pension_tax_approximated'
}

export function calculateAgePension(
  input: AgePensionInput,
  pensionRules: PensionRuleSet,
): AgePensionResult {
  validateHousehold(input)

  const otherIncome =
    input.assessableIncomePerFortnightExcludingDeemingNominal ?? 0
  assertNonNegativeFinite(
    otherIncome,
    'assessableIncomePerFortnightExcludingDeemingNominal',
  )

  const assessableAssets = calculateAssessableAssets(
    input.assets,
    pensionRules,
  )
  const deemedIncome = calculateDeemedIncome(
    assessableAssets.totalAssessableAssetsNominal,
    input.relationshipStatus,
    pensionRules,
  )
  const eligiblePersonIds = input.assets.people
    .filter(({ exactAge }) => exactAge >= pensionRules.agePensionAge.value)
    .map(({ personId }) => personId)
  const eligiblePersonCount = eligiblePersonIds.length
  const maximumPensionPerFortnightNominal = getMaximumPension(
    input.relationshipStatus,
    eligiblePersonCount,
    pensionRules,
  )
  const incomeFreeAreaPerFortnightNominal = getRelationshipValue(
    input.relationshipStatus,
    pensionRules.incomeFreeAreasPerFortnight.value,
  )
  const assessableIncomePerFortnightNominal =
    deemedIncome.annualDeemedIncomeNominal / 26 + otherIncome
  const incomeExcess = Math.max(
    0,
    assessableIncomePerFortnightNominal - incomeFreeAreaPerFortnightNominal,
  )
  const incomeTaper =
    input.relationshipStatus === 'single'
      ? pensionRules.incomeTaperPerDollarByEligiblePerson.value * 2
      : pensionRules.incomeTaperPerDollarByEligiblePerson.value *
        eligiblePersonCount
  const incomeTestReductionPerFortnightNominal = incomeExcess * incomeTaper
  const incomeTestPensionPerFortnightNominal = clampPension(
    maximumPensionPerFortnightNominal -
      incomeTestReductionPerFortnightNominal,
    maximumPensionPerFortnightNominal,
  )

  const assetThresholdNominal = getAssetThreshold(input, pensionRules)
  const assetExcess = Math.max(
    0,
    assessableAssets.totalAssessableAssetsNominal - assetThresholdNominal,
  )
  const assetTaper =
    input.relationshipStatus === 'single'
      ? pensionRules.assetTaperPerFortnightPerThousandByEligiblePerson.value *
        2
      : pensionRules.assetTaperPerFortnightPerThousandByEligiblePerson.value *
        eligiblePersonCount
  const assetsTestReductionPerFortnightNominal =
    (assetExcess / 1_000) * assetTaper
  const assetsTestPensionPerFortnightNominal = clampPension(
    maximumPensionPerFortnightNominal -
      assetsTestReductionPerFortnightNominal,
    maximumPensionPerFortnightNominal,
  )

  const pensionPayablePerFortnightNominal =
    input.assumeAgePensionResidenceEligible && eligiblePersonCount > 0
      ? Math.min(
          incomeTestPensionPerFortnightNominal,
          assetsTestPensionPerFortnightNominal,
        )
      : 0

  return {
    residenceEligible: input.assumeAgePensionResidenceEligible,
    agePensionAge: pensionRules.agePensionAge.value,
    eligiblePersonIds,
    eligiblePersonCount,
    assessableAssets,
    deemedIncome,
    assessableIncomePerFortnightNominal,
    incomeFreeAreaPerFortnightNominal,
    incomeTestReductionPerFortnightNominal,
    incomeTestPensionPerFortnightNominal,
    assetThresholdNominal,
    assetsTestReductionPerFortnightNominal,
    assetsTestPensionPerFortnightNominal,
    maximumPensionPerFortnightNominal,
    pensionPayablePerFortnightNominal,
    annualPensionPayableNominal:
      pensionPayablePerFortnightNominal * 26,
    taxTreatment: 'age_pension_tax_approximated',
  }
}

function getMaximumPension(
  relationshipStatus: HouseholdInputs['relationshipStatus'],
  eligiblePersonCount: number,
  pensionRules: PensionRuleSet,
): number {
  if (eligiblePersonCount === 0) return 0
  return relationshipStatus === 'single'
    ? pensionRules.maximumPensionPerFortnight.value.single
    : pensionRules.maximumPensionPerFortnight.value.coupleEach *
        eligiblePersonCount
}

function getAssetThreshold(
  input: AgePensionInput,
  pensionRules: PensionRuleSet,
): number {
  const thresholds = pensionRules.assetThresholds.value[input.homeownership]
  return getRelationshipValue(input.relationshipStatus, thresholds)
}

function getRelationshipValue(
  relationshipStatus: HouseholdInputs['relationshipStatus'],
  values: { single: number; coupleCombined: number },
): number {
  return relationshipStatus === 'single'
    ? values.single
    : values.coupleCombined
}

function clampPension(amount: number, maximum: number): number {
  return Math.min(maximum, Math.max(0, amount))
}

function validateHousehold(input: AgePensionInput): void {
  const expectedPeople = input.relationshipStatus === 'single' ? 1 : 2
  if (input.assets.people.length !== expectedPeople) {
    throw new RangeError(
      `${input.relationshipStatus} assessment requires ${expectedPeople} people`,
    )
  }
}

function assertNonNegativeFinite(value: number, name: string): void {
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError(`${name} must be a finite non-negative number`)
  }
}
