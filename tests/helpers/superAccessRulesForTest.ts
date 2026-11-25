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
