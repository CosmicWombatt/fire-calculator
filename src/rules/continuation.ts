import { compareISODates } from '../model/dates'
import type { ISODate } from '../types/inputs'
import { NATIONAL_REAL_WAGE_GROWTH, annualFactor, julyAdjustmentCount, pensionAdjustmentCount, roundDownToIncrement, roundToIncrement } from './indexation'
import {
  australianRuleRepository,
  type MedicareRuleSet,
  type PensionRelationshipAmounts,
  type PensionRuleSet,
  type ResidentIncomeTaxRuleSet,
  type RuleIndexation,
  type RuleRepository,
  type RuleResolution,
  type RuleValueProvenance,
  type SuperRuleSet,
  type VersionedRuleValue,
} from './repository'

/**
 * MODEL §9.5: concessional cap × 100 ÷ SG rate (as a percentage), rounded
 * down to the nearest $10. Integer arithmetic on the cap and the SG rate in
 * millionths, so float error in the rate can never drop an exact multiple.
 */
export function deriveMaximumContributionBase(cap: number, sgRate: number): number {
  const sgRateMillionths = Math.round(sgRate * 1e6)
  const wholeDollars = Math.floor(Math.round(cap * 1e6) / sgRateMillionths)
  return Math.floor(wholeDollars / 10) * 10
}

type RuleMembers<T> = { [Name in keyof T]: VersionedRuleValue<T[Name]> }
type RuleAmounts<T> = { [Name in keyof T]: T[Name] extends VersionedRuleValue<infer Value> ? Value : never }
type ResolveMember<T> = <Name extends keyof T & string>(name: Name) => VersionedRuleValue<T[Name]>

interface IndexationMethod<Value, Family> {
  basis: Extract<RuleIndexation['basis'], 'cpi' | 'wage'>
  status?: 'indexed' | 'approximated'
  countAdjustments(after: ISODate, through: ISODate): number
  project(rule: VersionedRuleValue<Value>, proxyRate: number, adjustments: number, resolve: ResolveMember<Family>): Value
}

type IndexationRegistry<T> = { [Name in keyof T]?: IndexationMethod<T[Name], T> }

function annualIndexation<Family>(
  basis: IndexationMethod<number, Family>['basis'],
  increment: number,
): IndexationMethod<number, Family> {
  return {
    basis,
    countAdjustments: julyAdjustmentCount,
    project(rule, proxyRate, adjustments) {
      const base = rule.indexation?.unroundedIndexedValue ?? rule.value
      const indexed = base * annualFactor(proxyRate, adjustments)
      return Math.max(rule.value, roundDownToIncrement(indexed, increment))
    },
  }
}

type PensionAmounts = RuleAmounts<PensionRuleSet>

function indexPensionThresholds(amounts: PensionRelationshipAmounts, factor: number, increment: number): PensionRelationshipAmounts {
  if (factor === 1) return amounts
  return {
    single: Math.max(amounts.single, roundToIncrement(amounts.single * factor, increment)),
    coupleCombined: Math.max(amounts.coupleCombined, roundToIncrement(amounts.coupleCombined * factor, increment)),
  }
}

function pensionThresholdIndexation(increment: number): IndexationMethod<PensionRelationshipAmounts, PensionAmounts> {
  return {
    basis: 'cpi',
    countAdjustments: julyAdjustmentCount,
    project(rule, proxyRate, adjustments) {
      return indexPensionThresholds(rule.value, annualFactor(proxyRate, adjustments), increment)
    },
  }
}

export const indexationRegistry: {
  tax: IndexationRegistry<RuleAmounts<ResidentIncomeTaxRuleSet>>
  medicare: IndexationRegistry<RuleAmounts<MedicareRuleSet>>
  super: IndexationRegistry<RuleAmounts<SuperRuleSet>>
  pension: IndexationRegistry<PensionAmounts>
} = {
  tax: {},
  medicare: {},
  super: {
    generalConcessionalCap: annualIndexation('wage', 2_500),
    generalTransferBalanceCap: annualIndexation('cpi', 100_000),
    division296LargeBalanceThreshold: annualIndexation('cpi', 150_000),
    maximumContributionBase: {
      basis: 'wage',
      countAdjustments: julyAdjustmentCount,
      project(_rule, _proxyRate, _adjustments, resolve) {
        const cap = resolve('generalConcessionalCap').value
        const sgRate = resolve('sgRate').value
        return deriveMaximumContributionBase(cap, sgRate)
      },
    },
  },
  pension: {
    // Social Security Act 1991 s1191 items 35-36 ($200), 14 ($52 a year = $2 a fortnight), 18-20 ($250).
    deemingThresholds: pensionThresholdIndexation(200),
    incomeFreeAreasPerFortnight: pensionThresholdIndexation(2),
    assetThresholds: {
      basis: 'cpi',
      countAdjustments: julyAdjustmentCount,
      project(rule, proxyRate, adjustments) {
        const factor = annualFactor(proxyRate, adjustments)
        const increment = 250
        return {
          homeowner: indexPensionThresholds(rule.value.homeowner, factor, increment),
          nonHomeowner: indexPensionThresholds(rule.value.nonHomeowner, factor, increment),
        }
      },
    },
    maximumPensionPerFortnight: {
      basis: 'cpi',
      status: 'approximated',
      countAdjustments: pensionAdjustmentCount,
      project(rule, proxyRate, adjustments) {
        const factor = annualFactor(proxyRate, adjustments / 2)
        return { single: rule.value.single * factor, coupleEach: rule.value.coupleEach * factor }
      },
    },
  },
}

function projectedValue<T>(rule: VersionedRuleValue<T>, value: T): VersionedRuleValue<T> {
  return { ...rule, value }
}

function projectMembers<T>(
  resolution: RuleResolution<RuleMembers<T>>,
  registry: IndexationRegistry<T>,
  inflation: number,
): RuleResolution<RuleMembers<T>> {
  if (resolution.status === 'missing') return resolution
  const date = resolution.requestedDate
  const value = { ...resolution.value }
  const values: Record<string, RuleValueProvenance> = {}

  // Resolve dependencies on demand, so their projections are available even
  // when the base repository lists them after the rule that uses them.
  const resolve = <Name extends keyof T & string>(name: Name): VersionedRuleValue<T[Name]> => {
    if (Object.hasOwn(values, name)) return value[name]

    const member = value[name]
    const horizon = member.metadata.effectiveTo
    const provenance: RuleValueProvenance = {
      status: 'explicit',
      unsupported: false,
      metadata: member.metadata,
      configuredFuturePolicy: member.futurePolicy,
      appliedFuturePolicy: null,
      explicitHorizonEnd: horizon,
      adjustmentsApplied: 0,
      proxy: null,
      roundingMethod: member.indexation?.roundingMethod,
    }
    if (horizon !== undefined && compareISODates(date, horizon) > 0) {
      const method = registry[name]
      const statutory = member.futurePolicy === 'statutory_indexation'
      if (statutory && method !== undefined && member.indexation !== undefined) {
        const wage = method.basis === 'wage'
        const rate = Math.max(0, wage ? inflation + NATIONAL_REAL_WAGE_GROWTH : inflation)
        const adjustments = method.countAdjustments(horizon, date)
        value[name] = projectedValue(member, method.project(member, rate, adjustments, resolve))
        provenance.status = method.status ?? 'indexed'
        provenance.appliedFuturePolicy = 'statutory_indexation'
        provenance.adjustmentsApplied = adjustments
        provenance.proxy = wage ? 'national_wage' : 'cpi'
      } else {
        provenance.status = 'held'
        provenance.appliedFuturePolicy = 'hold_nominal'
        provenance.unsupported = statutory
      }
    }
    values[name] = provenance
    return value[name]
  }

  for (const name of Object.keys(value) as (keyof T & string)[]) resolve(name)

  const provenance = Object.values(values)
  const projectedBeyondKnownHorizon = provenance.some(({ status }) => status !== 'explicit')
  const usesIndexation = provenance.some(({ appliedFuturePolicy }) => appliedFuturePolicy === 'statutory_indexation')
  return {
    ...resolution,
    value: usesIndexation ? value : resolution.value,
    values,
    appliedFuturePolicy: usesIndexation ? 'statutory_indexation' : projectedBeyondKnownHorizon ? 'hold_nominal' : null,
    projectedBeyondKnownHorizon,
    unsupportedStatutoryIndexation: provenance.some(({ unsupported }) => unsupported),
  }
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

type AustralianRuleRepository = RuleRepository<ResidentIncomeTaxRuleSet, SuperRuleSet, PensionRuleSet>

export function createProjectedRuleRepository(base: AustralianRuleRepository, inflation: number): AustralianRuleRepository {
  return {
    resolveTax: memoizeExactDate((date) => projectMembers(base.resolveTax(date), indexationRegistry.tax, inflation)),
    resolveMedicare: memoizeExactDate((date) => projectMembers(base.resolveMedicare(date), indexationRegistry.medicare, inflation)),
    resolveSuper: memoizeExactDate((date) => projectMembers(base.resolveSuper(date), indexationRegistry.super, inflation)),
    resolvePension: memoizeExactDate((date) => projectMembers(base.resolvePension(date), indexationRegistry.pension, inflation)),
  }
}

export function createProjectedAustralianRuleRepository(inflation: number): AustralianRuleRepository {
  return createProjectedRuleRepository(australianRuleRepository, inflation)
}
