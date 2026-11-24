import type { SuperRuleSet } from '../repository'

const effectiveFrom = '2026-07-01'
const effectiveTo = '2027-06-30'
const retrievedAt = '2026-08-18'

const accumulationTaxMetadata = {
  sourceName: 'Australian Taxation Office — How SMSFs are taxed (complying fund rate)',
  sourceUrl: 'https://www.ato.gov.au/individuals-and-families/super-for-individuals-and-families/self-managed-super-funds-smsf/smsf-administration-and-reporting/how-smsfs-are-taxed',
  effectiveFrom,
  effectiveTo,
  retrievedAt: '2026-11-24',
} as const

const superAccessMetadata = {
  sourceName: 'Australian Taxation Office — Super withdrawal options (preservation age)',
  sourceUrl: 'https://www.ato.gov.au/individuals-and-families/super-for-individuals-and-families/super/withdrawing-and-using-your-super/super-withdrawal-options',
  effectiveFrom,
  effectiveTo,
  retrievedAt: '2026-11-24',
} as const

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
    futurePolicy: 'statutory_indexation',
    indexation: {
      basis: 'wage',
      statutoryMethod: 'AWOTE indexation of the general concessional contributions cap',
      effectiveTiming: '1 July annually',
      roundingMethod: 'round down to $2,500 increments',
    },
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
    futurePolicy: 'statutory_indexation',
    indexation: {
      basis: 'wage',
      statutoryMethod: 'Annual indexed general concessional cap × 100 ÷ super guarantee percentage',
      effectiveTiming: '1 July annually',
      roundingMethod: 'round down to $10 increments',
    },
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
    futurePolicy: 'statutory_indexation',
    indexation: {
      basis: 'cpi',
      statutoryMethod: 'CPI indexation of the general transfer balance cap',
      effectiveTiming: '1 July annually',
      roundingMethod: 'round down to $100,000 increments',
    },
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
  accumulationEarningsTaxRate: {
    value: 0.15,
    metadata: accumulationTaxMetadata,
    futurePolicy: 'hold_nominal',
  },
  accumulationCapitalGainsDragRate: {
    // Apply the earnings tax rate to two-thirds of the gain after the discount.
    value: 0.1,
    metadata: accumulationTaxMetadata,
    futurePolicy: 'hold_nominal',
  },
  preservationAgeCohorts: {
    // Ordered newest to oldest so the first matching DOB determines the cohort.
    value: [
      { bornFrom: '1964-07-01', preservationAge: 60 },
      { bornFrom: '1963-07-01', preservationAge: 59 },
      { bornFrom: '1962-07-01', preservationAge: 58 },
      { bornFrom: '1961-07-01', preservationAge: 57 },
      { bornFrom: '1960-07-01', preservationAge: 56 },
      { bornFrom: '0001-01-01', preservationAge: 55 },
    ],
    metadata: superAccessMetadata,
    futurePolicy: 'hold_nominal',
  },
  unrestrictedAccessAge: {
    value: 65,
    metadata: superAccessMetadata,
    futurePolicy: 'hold_nominal',
  },
} as const satisfies SuperRuleSet
