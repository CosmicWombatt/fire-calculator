import type { MedicareRuleSet, RuleMetadata, VersionedRuleValue } from '../repository'

const metadata: RuleMetadata = {
  sourceName: 'Treasury Laws Amendment (Delivering an Efficient and Trusted Tax System) Act 2026 — Schedule 5',
  sourceUrl: 'https://www.legislation.gov.au/C2026A00058/latest',
  effectiveFrom: '2026-07-01',
  effectiveTo: '2027-06-30',
  retrievedAt: '2026-08-18',
}

const value = <T>(amount: T): VersionedRuleValue<T> => ({
  value: amount,
  metadata,
  futurePolicy: 'hold_nominal',
})

export const medicareRules2026_27 = {
  levyRate: value(0.02),
  phaseInRate: {
    ...value(0.1),
    metadata: { ...metadata, retrievedAt: '2026-11-24' },
  },
  individualThreshold: value(28_011),
  individualPhaseInLimit: value(35_013),
  familyThreshold: value(47_238),
} satisfies MedicareRuleSet
