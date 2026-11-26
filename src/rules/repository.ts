import type { FutureRulePolicy, ISODate } from '../types/inputs'
import { compareISODates } from '../model/dates'
import { superRules2026_27 } from './super/2026-27'
import { residentIncomeTaxRules2026_27 } from './tax/2026-27'
import { residentIncomeTaxRules2027_28 } from './tax/2027-28'
import { pensionRules2026_07 } from './pension/2026-07'
import { pensionRules2026_09, pensionRules2026_09Metadata } from './pension/2026-09'
import { medicareRules2026_27 } from './medicare/2026-27'

export interface RuleMetadata {
  sourceName: string
  sourceUrl: string
  effectiveFrom: ISODate
  effectiveTo?: ISODate
  retrievedAt: ISODate
}

export interface RuleIndexation {
  basis: 'cpi' | 'wage' | 'other'
  statutoryMethod: string
  effectiveTiming?: string
  roundingMethod?: string
  unroundedIndexedValue?: number
}

export interface VersionedRuleValue<T> {
  value: T
  metadata: RuleMetadata
  futurePolicy: FutureRulePolicy
  indexation?: RuleIndexation
}

export type ResidentIncomeTaxBracket = {
  threshold: number
  baseTax: number
  marginalRate: number
}

export interface ResidentIncomeTaxRuleSet {
  residentRates: VersionedRuleValue<readonly ResidentIncomeTaxBracket[]>
  minimumCapitalGainsTaxRate: VersionedRuleValue<number>
  lowIncomeTaxOffset: VersionedRuleValue<{
    maximum: number
    fullOffsetThreshold: number
    firstTaperEnd: number
    firstTaperRate: number
    secondTaperEnd: number
    secondTaperRate: number
  }>
  workingAustraliansTaxOffset: VersionedRuleValue<{
    maximum: number
    enabled: boolean
  }>
  standardWorkExpenseDeduction: VersionedRuleValue<{
    maximum: number
    enabled: boolean
  }>
}

export interface MedicareRuleSet {
  levyRate: VersionedRuleValue<number>
  phaseInRate: VersionedRuleValue<number>
  individualThreshold: VersionedRuleValue<number>
  individualPhaseInLimit: VersionedRuleValue<number>
  familyThreshold: VersionedRuleValue<number>
}

export interface SuperRuleSet {
  sgRate: VersionedRuleValue<number>
  generalConcessionalCap: VersionedRuleValue<number>
  maximumContributionBase: VersionedRuleValue<number>
  contributionsTaxRate: VersionedRuleValue<number>
  division293Threshold: VersionedRuleValue<number>
  division293TaxRate: VersionedRuleValue<number>
  generalTransferBalanceCap: VersionedRuleValue<number>
  division296LargeBalanceThreshold: VersionedRuleValue<number>
  accumulationEarningsTaxRate: VersionedRuleValue<number>
  accumulationCapitalGainsDragRate: VersionedRuleValue<number>
  preservationAgeCohorts: VersionedRuleValue<readonly {
    bornFrom: ISODate
    preservationAge: number
  }[]>
  unrestrictedAccessAge: VersionedRuleValue<number>
}

export type PensionDeemingThresholds = {
  single: number
  coupleCombined: number
}

export type PensionRelationshipAmounts = {
  single: number
  coupleCombined: number
}

export type PensionAssetThresholds = {
  homeowner: PensionRelationshipAmounts
  nonHomeowner: PensionRelationshipAmounts
}

export interface PensionRuleSet {
  agePensionAge: VersionedRuleValue<number>
  deemingThresholds: VersionedRuleValue<PensionDeemingThresholds>
  lowerDeemingRate: VersionedRuleValue<number>
  upperDeemingRate: VersionedRuleValue<number>
  incomeFreeAreasPerFortnight: VersionedRuleValue<PensionRelationshipAmounts>
  incomeTaperPerDollarByEligiblePerson: VersionedRuleValue<number>
  assetThresholds: VersionedRuleValue<PensionAssetThresholds>
  assetTaperPerFortnightPerThousandByEligiblePerson: VersionedRuleValue<number>
  maximumPensionPerFortnight: VersionedRuleValue<{
    single: number
    coupleEach: number
  }>
}

export type RuleKind = 'tax' | 'medicare' | 'super' | 'pension'

export type MissingRuleCoverageReason =
  | 'no_versions'
  | 'before_known_horizon'
  | 'gap_in_coverage'

export interface RuleValueProvenance {
  status: 'explicit' | 'indexed' | 'held' | 'approximated'
  unsupported: boolean
  metadata: RuleMetadata
  configuredFuturePolicy: FutureRulePolicy
  appliedFuturePolicy: FutureRulePolicy | null
  explicitHorizonEnd: ISODate | undefined
  adjustmentsApplied: number
  proxy: 'cpi' | 'national_wage' | null
  roundingMethod: string | undefined
}

export function explicitRuleValueProvenance(rule: VersionedRuleValue<unknown>): RuleValueProvenance {
  return {
    status: 'explicit',
    unsupported: false,
    metadata: rule.metadata,
    configuredFuturePolicy: rule.futurePolicy,
    appliedFuturePolicy: null,
    explicitHorizonEnd: rule.metadata.effectiveTo,
    adjustmentsApplied: 0,
    proxy: null,
    roundingMethod: rule.indexation?.roundingMethod,
  }
}

export interface ResolvedRuleValue<T> {
  status: 'resolved'
  ruleKind: RuleKind
  requestedDate: ISODate
  value: T
  /** Original rule-file values when continuation changes the resolved values. */
  storedValue?: T
  metadata: RuleMetadata
  configuredFuturePolicy: FutureRulePolicy
  appliedFuturePolicy: FutureRulePolicy | null
  explicitKnownHorizonEnd?: ISODate
  projectedBeyondKnownHorizon: boolean
  unsupportedStatutoryIndexation: boolean
  values: Record<string, RuleValueProvenance>
}

export interface MissingRuleCoverage {
  status: 'missing'
  ruleKind: RuleKind
  requestedDate: ISODate
  reason: MissingRuleCoverageReason
}

export type RuleResolution<T> =
  | ResolvedRuleValue<T>
  | MissingRuleCoverage

function orderedVersions<T>(
  versions: readonly VersionedRuleValue<T>[],
): VersionedRuleValue<T>[] {
  return [...versions].sort((left, right) =>
    compareISODates(
      left.metadata.effectiveFrom,
      right.metadata.effectiveFrom,
    ),
  )
}

function appliesOnDate(metadata: RuleMetadata, date: ISODate): boolean {
  return (
    compareISODates(date, metadata.effectiveFrom) >= 0 &&
    (metadata.effectiveTo === undefined ||
      compareISODates(date, metadata.effectiveTo) <= 0)
  )
}

export function resolveVersionedValue<T>(
  ruleKind: RuleKind,
  versions: readonly VersionedRuleValue<T>[],
  transactionDate: ISODate,
): RuleResolution<T> {
  // Validates the transaction date even when no versions are registered.
  compareISODates(transactionDate, transactionDate)

  const ordered = orderedVersions(versions)

  if (ordered.length === 0) {
    return {
      status: 'missing',
      ruleKind,
      requestedDate: transactionDate,
      reason: 'no_versions',
    }
  }

  const explicitVersion = ordered.find((version) =>
    appliesOnDate(version.metadata, transactionDate),
  )

  if (explicitVersion !== undefined) {
    return {
      status: 'resolved',
      ruleKind,
      requestedDate: transactionDate,
      value: explicitVersion.value,
      metadata: explicitVersion.metadata,
      configuredFuturePolicy: explicitVersion.futurePolicy,
      appliedFuturePolicy: null,
      explicitKnownHorizonEnd: explicitVersion.metadata.effectiveTo,
      projectedBeyondKnownHorizon: false,
      unsupportedStatutoryIndexation: false,
      values: {},
    }
  }

  const firstVersion = ordered[0]!
  if (
    compareISODates(transactionDate, firstVersion.metadata.effectiveFrom) < 0
  ) {
    return {
      status: 'missing',
      ruleKind,
      requestedDate: transactionDate,
      reason: 'before_known_horizon',
    }
  }

  const lastVersion = ordered.at(-1)!
  const lastExplicitDate = lastVersion.metadata.effectiveTo

  if (
    lastExplicitDate !== undefined &&
    compareISODates(transactionDate, lastExplicitDate) > 0
  ) {
    return {
      status: 'resolved',
      ruleKind,
      requestedDate: transactionDate,
      value: lastVersion.value,
      metadata: lastVersion.metadata,
      configuredFuturePolicy: lastVersion.futurePolicy,
      appliedFuturePolicy: 'hold_nominal',
      explicitKnownHorizonEnd: lastExplicitDate,
      projectedBeyondKnownHorizon: true,
      unsupportedStatutoryIndexation:
        lastVersion.futurePolicy === 'statutory_indexation',
      values: {},
    }
  }

  return {
    status: 'missing',
    ruleKind,
    requestedDate: transactionDate,
    reason: 'gap_in_coverage',
  }
}

export interface RuleRepository<TTax, TSuper, TPension> {
  resolveTax(transactionDate: ISODate): RuleResolution<TTax>
  resolveMedicare(transactionDate: ISODate): RuleResolution<MedicareRuleSet>
  resolveSuper(transactionDate: ISODate): RuleResolution<TSuper>
  resolvePension(transactionDate: ISODate): RuleResolution<TPension>
}

export interface RuleRepositoryVersions<TTax, TSuper, TPension> {
  tax: readonly VersionedRuleValue<TTax>[]
  medicare?: readonly VersionedRuleValue<MedicareRuleSet>[]
  super: readonly VersionedRuleValue<TSuper>[]
  pension: readonly VersionedRuleValue<TPension>[]
}

export function createRuleRepository<TTax, TSuper, TPension>(
  versions: RuleRepositoryVersions<TTax, TSuper, TPension>,
): RuleRepository<TTax, TSuper, TPension> {
  return {
    resolveTax: (transactionDate) =>
      resolveVersionedValue('tax', versions.tax, transactionDate),
    resolveMedicare: (transactionDate) =>
      resolveVersionedValue('medicare', versions.medicare ?? [], transactionDate),
    resolveSuper: (transactionDate) =>
      resolveVersionedValue('super', versions.super, transactionDate),
    resolvePension: (transactionDate) =>
      resolveVersionedValue('pension', versions.pension, transactionDate),
  }
}

export const australianRuleRepository: RuleRepository<
  ResidentIncomeTaxRuleSet,
  SuperRuleSet,
  PensionRuleSet
> = createRuleRepository<ResidentIncomeTaxRuleSet, SuperRuleSet, PensionRuleSet>({
  tax: [
    {
      value: residentIncomeTaxRules2026_27,
      metadata: residentIncomeTaxRules2026_27.residentRates.metadata,
      futurePolicy: 'hold_nominal',
    },
    {
      value: residentIncomeTaxRules2027_28,
      metadata: residentIncomeTaxRules2027_28.residentRates.metadata,
      futurePolicy: 'hold_nominal',
    },
  ],
  medicare: [{
    value: medicareRules2026_27,
    metadata: medicareRules2026_27.levyRate.metadata,
    futurePolicy: 'hold_nominal',
  }],
  super: [
    {
      value: superRules2026_27,
      metadata: superRules2026_27.sgRate.metadata,
      futurePolicy: 'hold_nominal',
    },
  ],
  pension: [
    {
      value: pensionRules2026_07,
      metadata: pensionRules2026_07.deemingThresholds.metadata,
      futurePolicy: 'hold_nominal',
    },
    {
      value: pensionRules2026_09,
      metadata: pensionRules2026_09Metadata,
      futurePolicy: 'hold_nominal',
    },
  ],
})
