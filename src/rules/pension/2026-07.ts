import type { PensionRuleSet } from '../repository'

const effectiveFrom = '2026-07-01'
const effectiveTo = '2026-09-19'
const retrievedAt = '2026-08-18'

const servicesAustraliaDeemingMetadata = {
  sourceName: 'Services Australia — Deeming',
  sourceUrl: 'https://www.servicesaustralia.gov.au/deeming',
  effectiveFrom,
  effectiveTo,
  retrievedAt,
} as const

const servicesAustraliaIncomeTestMetadata = {
  sourceName: 'Services Australia — Income test for Age Pension',
  sourceUrl: 'https://www.servicesaustralia.gov.au/income-test-for-age-pension',
  effectiveFrom,
  effectiveTo,
  retrievedAt,
} as const

const servicesAustraliaAssetsTestMetadata = {
  sourceName: 'Services Australia — Assets test for Age Pension',
  sourceUrl: 'https://www.servicesaustralia.gov.au/assets-test-for-age-pension',
  effectiveFrom,
  effectiveTo,
  retrievedAt,
} as const

export const pensionRules2026_07 = {
  agePensionAge: {
    value: 67,
    metadata: {
      sourceName: 'Services Australia — Who can get Age Pension',
      sourceUrl: 'https://www.servicesaustralia.gov.au/who-can-get-age-pension',
      effectiveFrom,
      effectiveTo,
      retrievedAt,
    },
    futurePolicy: 'hold_nominal',
  },
  deemingThresholds: {
    value: {
      single: 66_800,
      coupleCombined: 110_600,
    },
    metadata: servicesAustraliaDeemingMetadata,
    futurePolicy: 'hold_nominal',
  },
  lowerDeemingRate: {
    value: 0.0125,
    metadata: servicesAustraliaDeemingMetadata,
    futurePolicy: 'hold_nominal',
  },
  upperDeemingRate: {
    value: 0.0325,
    metadata: servicesAustraliaDeemingMetadata,
    futurePolicy: 'hold_nominal',
  },
  incomeFreeAreasPerFortnight: {
    value: {
      single: 226,
      coupleCombined: 396,
    },
    metadata: servicesAustraliaIncomeTestMetadata,
    futurePolicy: 'hold_nominal',
  },
  incomeTaperPerDollarByEligiblePerson: {
    value: 0.25,
    metadata: servicesAustraliaIncomeTestMetadata,
    futurePolicy: 'hold_nominal',
  },
  assetThresholds: {
    value: {
      homeowner: {
        single: 333_000,
        coupleCombined: 499_000,
      },
      nonHomeowner: {
        single: 600_000,
        coupleCombined: 766_000,
      },
    },
    metadata: servicesAustraliaAssetsTestMetadata,
    futurePolicy: 'hold_nominal',
  },
  assetTaperPerFortnightPerThousandByEligiblePerson: {
    value: 1.5,
    metadata: servicesAustraliaAssetsTestMetadata,
    futurePolicy: 'hold_nominal',
  },
  maximumPensionPerFortnight: {
    value: {
      single: 1_200.9,
      coupleEach: 905.2,
    },
    metadata: {
      sourceName: 'Services Australia — How much Age Pension you can get (rates from 20 March 2026)',
      sourceUrl: 'https://www.servicesaustralia.gov.au/how-much-age-pension-you-can-get',
      effectiveFrom: '2026-03-20',
      effectiveTo,
      retrievedAt,
    },
    futurePolicy: 'hold_nominal',
  },
} as const satisfies PensionRuleSet
