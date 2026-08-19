import type { SuperRuleSet } from '../repository'

const effectiveFrom = '2026-07-01'
const effectiveTo = '2027-06-30'
const retrievedAt = '2026-08-18'

export const superRules2026_27 = {
  sgRate: {
    value: 0.12,
    metadata: {
      sourceName: 'Australian Taxation Office — Super guarantee',
      sourceUrl:
        'https://www.ato.gov.au/tax-rates-and-codes/key-superannuation-rates-and-thresholds/super-guarantee',
      effectiveFrom,
      effectiveTo,
      retrievedAt,
    },
    futurePolicy: 'legislated_schedule',
  },
  generalConcessionalCap: {
    value: 32_500,
    metadata: {
      sourceName: 'Australian Taxation Office — Concessional contributions cap',
      sourceUrl:
        'https://www.ato.gov.au/individuals-and-families/super-for-individuals-and-families/super/growing-and-keeping-track-of-your-super/caps-limits-and-tax-on-super-contributions/concessional-contributions-cap',
      effectiveFrom,
      effectiveTo,
      retrievedAt,
    },
    futurePolicy: 'hold_nominal',
  },
  maximumContributionBase: {
    value: 270_830,
    metadata: {
      sourceName: 'Australian Taxation Office — Maximum contribution base',
      sourceUrl:
        'https://www.ato.gov.au/tax-rates-and-codes/key-superannuation-rates-and-thresholds/super-guarantee',
      effectiveFrom,
      effectiveTo,
      retrievedAt,
    },
    futurePolicy: 'hold_nominal',
  },
  contributionsTaxRate: {
    value: 0.15,
    metadata: {
      sourceName: 'Australian Taxation Office — Tax on super contributions',
      sourceUrl:
        'https://www.ato.gov.au/individuals-and-families/super-for-individuals-and-families/super/growing-and-keeping-track-of-your-super/caps-limits-and-tax-on-super-contributions/concessional-contributions-cap',
      effectiveFrom,
      effectiveTo,
      retrievedAt,
    },
    futurePolicy: 'hold_nominal',
  },
  division293Threshold: {
    value: 250_000,
    metadata: {
      sourceName: 'Australian Taxation Office — Division 293 tax',
      sourceUrl:
        'https://www.ato.gov.au/individuals-and-families/super-for-individuals-and-families/super/growing-and-keeping-track-of-your-super/caps-limits-and-tax-on-super-contributions/division-293-tax-on-concessional-contributions-by-high-income-earners',
      effectiveFrom,
      effectiveTo,
      retrievedAt,
    },
    futurePolicy: 'hold_nominal',
  },
  division293TaxRate: {
    value: 0.15,
    metadata: {
      sourceName: 'Australian Taxation Office — Division 293 tax rate',
      sourceUrl:
        'https://www.ato.gov.au/individuals-and-families/super-for-individuals-and-families/super/growing-and-keeping-track-of-your-super/caps-limits-and-tax-on-super-contributions/division-293-tax-on-concessional-contributions-by-high-income-earners',
      effectiveFrom,
      effectiveTo,
      retrievedAt,
    },
    futurePolicy: 'hold_nominal',
  },
  generalTransferBalanceCap: {
    value: 2_100_000,
    metadata: {
      sourceName: 'Australian Taxation Office — Transfer balance cap',
      sourceUrl:
        'https://www.ato.gov.au/tax-rates-and-codes/key-superannuation-rates-and-thresholds/transfer-balance-cap',
      effectiveFrom,
      effectiveTo,
      retrievedAt,
    },
    futurePolicy: 'hold_nominal',
  },
  division296LargeBalanceThreshold: {
    value: 3_000_000,
    metadata: {
      sourceName: 'Treasury Laws Amendment (Building a Stronger and Fairer Super System) Act 2026',
      sourceUrl: 'https://www.legislation.gov.au/C2026A00008/latest',
      effectiveFrom,
      effectiveTo,
      retrievedAt,
    },
    futurePolicy: 'statutory_indexation',
    indexation: {
      basis: 'cpi',
      statutoryMethod: 'CPI from December 2025 base quarter',
      effectiveTiming: '1 July annually',
      roundingMethod: 'round down to $150,000 increments',
    },
  },
} as const satisfies SuperRuleSet
