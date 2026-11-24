import type { ResidentIncomeTaxRuleSet } from '../repository'
import { residentIncomeTaxRules2026_27 } from './2026-27'

const metadata = {
  sourceName: 'Income Tax Rates Amendment (Tax Reform No. 1) Act 2026',
  sourceUrl: 'https://www.legislation.gov.au/C2026A00050/latest',
  effectiveFrom: '2027-07-01',
  effectiveTo: '2028-06-30',
  retrievedAt: '2026-08-18',
} as const

export const residentIncomeTaxRules2027_28 = {
  residentRates: {
    value: [
      { threshold: 0, baseTax: 0, marginalRate: 0 },
      { threshold: 18_200, baseTax: 0, marginalRate: 0.14 },
      { threshold: 45_000, baseTax: 3_752, marginalRate: 0.3 },
      { threshold: 135_000, baseTax: 30_752, marginalRate: 0.37 },
      { threshold: 190_000, baseTax: 51_102, marginalRate: 0.45 },
    ],
    metadata,
    futurePolicy: 'hold_nominal',
  },
  minimumCapitalGainsTaxRate: residentIncomeTaxRules2026_27.minimumCapitalGainsTaxRate,
  lowIncomeTaxOffset: {
    ...residentIncomeTaxRules2026_27.lowIncomeTaxOffset,
    metadata,
  },
  workingAustraliansTaxOffset: {
    value: { maximum: 250, enabled: true },
    metadata,
    futurePolicy: 'hold_nominal',
  },
  standardWorkExpenseDeduction: {
    value: { maximum: 1_000, enabled: true },
    metadata,
    futurePolicy: 'hold_nominal',
  },
} as const satisfies ResidentIncomeTaxRuleSet
