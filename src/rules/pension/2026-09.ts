import type { PensionRuleSet, RuleMetadata } from '../repository'

export const pensionRules2026_09Metadata = {
  sourceName: 'Services Australia — How much Age Pension you can get (rates from 20 September 2026)',
  sourceUrl: 'https://www.servicesaustralia.gov.au/how-much-age-pension-you-can-get',
  effectiveFrom: '2026-09-20',
  effectiveTo: '2027-06-30',
  retrievedAt: '2026-11-24',
} as const satisfies RuleMetadata

const { effectiveFrom, effectiveTo, retrievedAt } = pensionRules2026_09Metadata
const annualMetadata = { effectiveFrom: '2026-07-01', effectiveTo, retrievedAt } as const

const servicesAustraliaDeemingMetadata = {
  ...annualMetadata,
  sourceName: 'Services Australia — Deeming',
  sourceUrl: 'https://www.servicesaustralia.gov.au/deeming',
} as const

const servicesAustraliaIncomeTestMetadata = {
  ...annualMetadata,
  sourceName: 'Services Australia — Income test for Age Pension',
  sourceUrl: 'https://www.servicesaustralia.gov.au/income-test-for-age-pension',
} as const

const servicesAustraliaAssetsTestMetadata = {
  ...annualMetadata,
  sourceName: 'Services Australia — Assets test for Age Pension',
  sourceUrl: 'https://www.servicesaustralia.gov.au/assets-test-for-age-pension',
} as const

const annualCpiIndexation = {
  basis: 'cpi',
  statutoryMethod: 'CPI indexation from the latest explicit threshold with no decrease',
  effectiveTiming: '1 July annually',
} as const

export const pensionRules2026_09 = {
  agePensionAge: {
    value: 67,
    metadata: {
      ...annualMetadata,
      sourceName: 'Services Australia — Who can get Age Pension',
      sourceUrl: 'https://www.servicesaustralia.gov.au/who-can-get-age-pension',
    },
    futurePolicy: 'hold_nominal',
  },
  deemingThresholds: {
    value: { single: 66_800, coupleCombined: 110_600 },
    metadata: servicesAustraliaDeemingMetadata,
    futurePolicy: 'statutory_indexation',
    indexation: { ...annualCpiIndexation, roundingMethod: 'round to nearest $200 (Social Security Act 1991 s1191 items 35-36, s1194)' },
  },
  lowerDeemingRate: {
    value: 0.0175,
    metadata: { ...servicesAustraliaDeemingMetadata, effectiveFrom },
    futurePolicy: 'hold_nominal',
  },
  upperDeemingRate: {
    value: 0.0375,
    metadata: { ...servicesAustraliaDeemingMetadata, effectiveFrom },
    futurePolicy: 'hold_nominal',
  },
  incomeFreeAreasPerFortnight: {
    value: { single: 226, coupleCombined: 396 },
    metadata: servicesAustraliaIncomeTestMetadata,
    futurePolicy: 'statutory_indexation',
    indexation: { ...annualCpiIndexation, roundingMethod: 'round to nearest $2 a fortnight ($52 a year; Social Security Act 1991 s1191 item 14, s1194)' },
  },
  incomeTaperPerDollarByEligiblePerson: {
    value: 0.25,
    metadata: servicesAustraliaIncomeTestMetadata,
    futurePolicy: 'hold_nominal',
  },
  assetThresholds: {
    value: {
      homeowner: { single: 333_000, coupleCombined: 499_000 },
      nonHomeowner: { single: 600_000, coupleCombined: 766_000 },
    },
    metadata: servicesAustraliaAssetsTestMetadata,
    futurePolicy: 'statutory_indexation',
    indexation: { ...annualCpiIndexation, roundingMethod: 'round to nearest $250 (Social Security Act 1991 s1191 items 18-20, s1194)' },
  },
  assetTaperPerFortnightPerThousandByEligiblePerson: {
    value: 1.5,
    metadata: servicesAustraliaAssetsTestMetadata,
    futurePolicy: 'hold_nominal',
  },
  maximumPensionPerFortnight: {
    value: { single: 1_237.70, coupleEach: 933.00 },
    metadata: { ...pensionRules2026_09Metadata, effectiveTo: '2027-03-19' },
    futurePolicy: 'statutory_indexation',
    indexation: {
      basis: 'cpi',
      statutoryMethod: 'MODEL §16.10 combined maximum rate approximation with no decrease',
      effectiveTiming: '20 March and 20 September annually',
      roundingMethod: 'unrounded',
    },
  },
} as const satisfies PensionRuleSet
