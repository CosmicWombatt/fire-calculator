import { compareISODates } from '../model/dates'
import type { ISODate } from '../types/inputs'
import type {
  RuleResolutionSummary,
  RuleValueSummary,
  RuleVersionUsed,
  StoredRuleValue,
} from '../types/result'
import { ProjectionRuleGapError } from './ruleGapError'
import { explicitRuleValueProvenance, type RuleResolution, type VersionedRuleValue } from './repository'

type RuleMembers<T> = { [Name in keyof T]: VersionedRuleValue<StoredRuleValue> }

export interface RuleSummaryMonth {
  month: ISODate
  resolveAt: ISODate
}

export function summariseResolution<T>(resolution: RuleResolution<RuleMembers<T>>): RuleResolutionSummary {
  if (resolution.status === 'missing') return resolution

  const values: Record<string, RuleValueSummary> = {}
  for (const [name, member] of Object.entries<VersionedRuleValue<StoredRuleValue>>(resolution.value)) {
    let provenance = resolution.values[name]
    if (provenance === undefined) {
      // The unprojected repository keeps the stored value after its horizon.
      provenance = explicitRuleValueProvenance(member)
      if (provenance.explicitHorizonEnd !== undefined && resolution.requestedDate > provenance.explicitHorizonEnd) {
        provenance.status = 'held'
        provenance.appliedFuturePolicy = 'hold_nominal'
        provenance.unsupported = member.futurePolicy === 'statutory_indexation'
      }
    }
    values[name] = {
      ...provenance,
      value: member.value,
      ...(provenance.status === 'explicit' ? {} : { projectedFromEffectiveFrom: resolution.metadata.effectiveFrom }),
    }
  }

  return {
    status: resolution.status,
    requestedDate: resolution.requestedDate,
    metadata: resolution.metadata,
    configuredFuturePolicy: resolution.configuredFuturePolicy,
    appliedFuturePolicy: resolution.appliedFuturePolicy,
    explicitKnownHorizonEnd: resolution.explicitKnownHorizonEnd,
    projectedBeyondKnownHorizon: resolution.projectedBeyondKnownHorizon,
    unsupportedStatutoryIndexation: resolution.unsupportedStatutoryIndexation,
    values,
  }
}

export function buildVersionsUsed<T>(
  months: readonly RuleSummaryMonth[],
  resolve: (date: ISODate) => RuleResolution<RuleMembers<T>>,
): RuleVersionUsed[] {
  const versions = new Map<ISODate, RuleVersionUsed>()
  for (const { month, resolveAt } of months) {
    const resolution = resolve(resolveAt)
    if (resolution.status === 'missing') throw new ProjectionRuleGapError(resolution.ruleKind, resolveAt)

    const { metadata } = resolution
    const previous = versions.get(metadata.effectiveFrom)
    if (previous !== undefined) {
      if (previous.effectiveTo !== metadata.effectiveTo || previous.sourceName !== metadata.sourceName ||
          previous.sourceUrl !== metadata.sourceUrl || previous.retrievedAt !== metadata.retrievedAt) {
        throw new Error(`Ambiguous ${resolution.ruleKind} rule version effective ${metadata.effectiveFrom}`)
      }
      previous.lastMonth = month
    } else {
      const stored = resolution.storedValue ?? resolution.value
      versions.set(metadata.effectiveFrom, {
        ...metadata,
        firstMonth: month,
        lastMonth: month,
        values: Object.fromEntries(
          Object.entries<VersionedRuleValue<StoredRuleValue>>(stored).map(([name, rule]) => [name, rule.value]),
        ),
      })
    }
  }

  return [...versions.values()].sort((left, right) => compareISODates(left.effectiveFrom, right.effectiveFrom))
}
