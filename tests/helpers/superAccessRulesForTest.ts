import type { SuperRuleSet, VersionedRuleValue } from '../../src/rules/repository'
import { superRules2026_27 } from '../../src/rules/super/2026-27'
import { ruleRepositoryForTest } from './ruleRepositoryForTest'

const firstVersion: VersionedRuleValue<SuperRuleSet> = {
  value: superRules2026_27,
  metadata: superRules2026_27.sgRate.metadata,
  futurePolicy: 'hold_nominal',
}

const secondVersionDates = {
  effectiveFrom: '2027-07-01',
  effectiveTo: '2028-06-30',
} as const

export const raisedSuperAccessRules = ruleRepositoryForTest({
  super: [
    firstVersion,
    {
      ...firstVersion,
      metadata: { ...firstVersion.metadata, ...secondVersionDates },
      value: {
        ...superRules2026_27,
        preservationAgeCohorts: {
          ...superRules2026_27.preservationAgeCohorts,
          metadata: { ...superRules2026_27.preservationAgeCohorts.metadata, ...secondVersionDates },
          value: superRules2026_27.preservationAgeCohorts.value.map((cohort) =>
            cohort.bornFrom === '1964-07-01' ? { ...cohort, preservationAge: 62 } : cohort,
          ),
        },
        unrestrictedAccessAge: {
          ...superRules2026_27.unrestrictedAccessAge,
          metadata: { ...superRules2026_27.unrestrictedAccessAge.metadata, ...secondVersionDates },
          value: 67,
        },
      },
    },
  ],
})

export const loweredSuperAccessRules = ruleRepositoryForTest({
  super: [
    firstVersion,
    {
      ...firstVersion,
      metadata: { ...firstVersion.metadata, ...secondVersionDates },
      value: {
        ...superRules2026_27,
        unrestrictedAccessAge: {
          ...superRules2026_27.unrestrictedAccessAge,
          metadata: { ...superRules2026_27.unrestrictedAccessAge.metadata, ...secondVersionDates },
          value: 63,
        },
      },
    },
  ],
})

const thirdVersionDates = {
  effectiveFrom: '2028-07-01',
  effectiveTo: '2029-06-30',
} as const

/**
 * V2 changes no access age and leaves its other members dated to V1, so a
 * projected repository reports the family as beyond its horizon in V2.
 * V3 raises the unrestricted-access age to 67.
 */
export const laterRaiseSuperAccessRules = ruleRepositoryForTest({
  super: [
    firstVersion,
    {
      ...firstVersion,
      metadata: { ...firstVersion.metadata, effectiveFrom: '2027-07-01', effectiveTo: '2028-06-30' },
      value: {
        ...superRules2026_27,
        unrestrictedAccessAge: {
          ...superRules2026_27.unrestrictedAccessAge,
          metadata: { ...superRules2026_27.unrestrictedAccessAge.metadata, effectiveFrom: '2027-07-01', effectiveTo: '2028-06-30' },
        },
        preservationAgeCohorts: {
          ...superRules2026_27.preservationAgeCohorts,
          metadata: { ...superRules2026_27.preservationAgeCohorts.metadata, effectiveFrom: '2027-07-01', effectiveTo: '2028-06-30' },
        },
      },
    },
    {
      ...firstVersion,
      metadata: { ...firstVersion.metadata, ...thirdVersionDates },
      value: {
        ...superRules2026_27,
        unrestrictedAccessAge: {
          ...superRules2026_27.unrestrictedAccessAge,
          metadata: { ...superRules2026_27.unrestrictedAccessAge.metadata, ...thirdVersionDates },
          value: 67,
        },
        preservationAgeCohorts: {
          ...superRules2026_27.preservationAgeCohorts,
          metadata: { ...superRules2026_27.preservationAgeCohorts.metadata, ...thirdVersionDates },
        },
      },
    },
  ],
})
