import type { ResidentIncomeTaxRuleSet } from '../repository'

export const residentIncomeTaxRules2026_27 = {
  residentRates: {
    value: [
      { threshold: 0, baseTax: 0, marginalRate: 0 },
      { threshold: 18_200, baseTax: 0, marginalRate: 0.15 },
      { threshold: 45_000, baseTax: 4_020, marginalRate: 0.3 },
      { threshold: 135_000, baseTax: 31_020, marginalRate: 0.37 },
      { threshold: 190_000, baseTax: 51_370, marginalRate: 0.45 },
    ],
    metadata: {
      sourceName: 'Australian Taxation Office — Australian resident tax rates',
      sourceUrl:
        'https://www.ato.gov.au/tax-rates-and-codes/tax-rates-australian-residents',
      effectiveFrom: '2026-07-01',
      effectiveTo: '2027-06-30',
      retrievedAt: '2026-08-18',
    },
    futurePolicy: 'legislated_schedule',
  },
  lowIncomeTaxOffset: null,
} as const satisfies ResidentIncomeTaxRuleSet
