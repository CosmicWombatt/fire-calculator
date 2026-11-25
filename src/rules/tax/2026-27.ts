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
  // MODEL §27 applies this rate to all projected growth from the model start.
  minimumCapitalGainsTaxRate: {
    value: 0.3,
    metadata: {
      sourceName: 'Treasury Laws Amendment (Tax Reform No. 1) Act 2026 — Schedule 1 Part 2 (minimum tax on capital gains)',
      sourceUrl: 'https://www.legislation.gov.au/C2026A00049/latest',
      effectiveFrom: '2027-07-01',
      retrievedAt: '2026-11-24',
    },
    futurePolicy: 'hold_nominal',
  },
  lowIncomeTaxOffset: {
    value: {
      maximum: 700,
      fullOffsetThreshold: 37_500,
      firstTaperEnd: 45_000,
      firstTaperRate: 0.05,
      secondTaperEnd: 66_667,
      secondTaperRate: 0.015,
    },
    metadata: {
      sourceName: 'Australian Taxation Office — Low income tax offset',
      sourceUrl: 'https://www.ato.gov.au/individuals-and-families/income-deductions-offsets-and-records/tax-offsets/low-income-tax-offset',
      effectiveFrom: '2026-07-01',
      effectiveTo: '2027-06-30',
      retrievedAt: '2026-08-18',
    },
    futurePolicy: 'hold_nominal',
  },
  workingAustraliansTaxOffset: {
    value: { maximum: 250, enabled: false },
    metadata: {
      sourceName: 'Treasury Laws Amendment (Tax Reform No. 1) Act 2026 — Schedule 3',
      sourceUrl: 'https://www.legislation.gov.au/C2026A00049/latest',
      effectiveFrom: '2026-07-01',
      effectiveTo: '2027-06-30',
      retrievedAt: '2026-08-18',
    },
    futurePolicy: 'legislated_schedule',
  },
  standardWorkExpenseDeduction: {
    value: { maximum: 1_000, enabled: true },
    metadata: {
      sourceName: 'Treasury Laws Amendment (Tax Reform No. 1) Act 2026 — Schedule 4',
      sourceUrl: 'https://www.legislation.gov.au/C2026A00049/latest',
      effectiveFrom: '2026-07-01',
      effectiveTo: '2027-06-30',
      retrievedAt: '2026-08-18',
    },
    futurePolicy: 'legislated_schedule',
  },
} as const satisfies ResidentIncomeTaxRuleSet
