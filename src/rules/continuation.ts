import type { ISODate } from '../types/inputs'
import type { PensionRuleSet, ResidentIncomeTaxRuleSet, RuleRepository, RuleResolution, SuperRuleSet, VersionedRuleValue } from './repository'
import { australianRuleRepository } from './repository'
import { NATIONAL_REAL_WAGE_GROWTH, annualFactor, financialYearIndex, pensionAdjustmentCount, roundDownToIncrement, roundToIncrement } from './indexation'

function projectedValue<T>(rule: VersionedRuleValue<T>, value: T): VersionedRuleValue<T> {
  return { ...rule, value }
}

function projectResolution<T>(resolution: RuleResolution<T>, value: T, projected: boolean): RuleResolution<T> {
  if (resolution.status === 'missing' || !projected) return resolution
  return {
    ...resolution,
    value,
    appliedFuturePolicy: 'statutory_indexation',
    projectedBeyondKnownHorizon: true,
    unsupportedStatutoryIndexation: false,
  }
}

function projectSuper(resolution: RuleResolution<SuperRuleSet>, date: ISODate, inflation: number): RuleResolution<SuperRuleSet> {
  if (resolution.status === 'missing') return resolution
  const years = Math.max(0, financialYearIndex(date))
  if (years === 0) return resolution
  const wageFactor = annualFactor(inflation + NATIONAL_REAL_WAGE_GROWTH, years)
  const cpiFactor = annualFactor(inflation, years)
  const base = resolution.value
  const value: SuperRuleSet = {
    ...base,
    generalConcessionalCap: projectedValue(base.generalConcessionalCap, roundDownToIncrement(32_500 * wageFactor, 2_500)),
    maximumContributionBase: projectedValue(base.maximumContributionBase, roundToIncrement(270_830 * wageFactor, 10)),
    generalTransferBalanceCap: projectedValue(base.generalTransferBalanceCap, roundDownToIncrement(2_100_000 * cpiFactor, 100_000)),
    division296LargeBalanceThreshold: projectedValue(base.division296LargeBalanceThreshold, roundDownToIncrement(3_000_000 * cpiFactor, 150_000)),
  }
  return projectResolution(resolution, value, true)
}

function projectPension(resolution: RuleResolution<PensionRuleSet>, date: ISODate, inflation: number): RuleResolution<PensionRuleSet> {
  if (resolution.status === 'missing') return resolution
  const years = Math.max(0, financialYearIndex(date))
  const adjustments = pensionAdjustmentCount(date)
  if (years === 0 && adjustments === 0) return resolution
  const cpiFactor = annualFactor(inflation, years)
  const pensionFactor = annualFactor(inflation, adjustments / 2)
  const base = resolution.value
  const relationship = (values: { single: number; coupleCombined: number }, increment: number) => ({
    single: roundToIncrement(values.single * cpiFactor, increment),
    coupleCombined: roundToIncrement(values.coupleCombined * cpiFactor, increment),
  })
  const value: PensionRuleSet = {
    ...base,
    deemingThresholds: projectedValue(base.deemingThresholds, relationship(base.deemingThresholds.value, 100)),
    incomeFreeAreasPerFortnight: projectedValue(base.incomeFreeAreasPerFortnight, relationship(base.incomeFreeAreasPerFortnight.value, 2)),
    assetThresholds: projectedValue(base.assetThresholds, {
      homeowner: relationship(base.assetThresholds.value.homeowner, 500),
      nonHomeowner: relationship(base.assetThresholds.value.nonHomeowner, 500),
    }),
    maximumPensionPerFortnight: projectedValue(base.maximumPensionPerFortnight, {
      single: base.maximumPensionPerFortnight.value.single * pensionFactor,
      coupleEach: base.maximumPensionPerFortnight.value.coupleEach * pensionFactor,
    }),
  }
  return projectResolution(resolution, value, true)
}

/**
 * A projected repository belongs to one calculation and one immutable
 * inflation assumption. Exact requested dates are therefore complete cache
 * keys and preserve all effective-date and provenance semantics.
 */
function memoizeExactDate<T>(
  resolve: (date: ISODate) => RuleResolution<T>,
): (date: ISODate) => RuleResolution<T> {
  const resolutions = new Map<ISODate, RuleResolution<T>>()
  return (date) => {
    const cached = resolutions.get(date)
    if (cached !== undefined) return cached
    const resolution = resolve(date)
    resolutions.set(date, resolution)
    return resolution
  }
}

export function createProjectedAustralianRuleRepository(inflation: number): RuleRepository<ResidentIncomeTaxRuleSet, SuperRuleSet, PensionRuleSet> {
  const resolveTax = memoizeExactDate((date) => australianRuleRepository.resolveTax(date))
  const resolveMedicare = memoizeExactDate((date) => australianRuleRepository.resolveMedicare(date))
  const resolveSuper = memoizeExactDate((date) => projectSuper(australianRuleRepository.resolveSuper(date), date, inflation))
  const resolvePension = memoizeExactDate((date) => projectPension(australianRuleRepository.resolvePension(date), date, inflation))
  return {
    resolveTax,
    resolveMedicare,
    resolveSuper,
    resolvePension,
  }
}
