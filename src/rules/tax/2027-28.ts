import type { ResidentIncomeTaxRuleSet } from '../repository'
import { residentIncomeTaxRules2026_27 } from './2026-27'

const effectiveFrom = '2027-07-01'
const effectiveTo = '2028-06-30'
const retrievedAt = '2026-11-24'

// MODEL §7.3, §7.4, §28. The 14% rate in the second bracket is set by the
// Treasury Laws Amendment (More Cost of Living Relief) Act 2025; the minimum
// tax on capital gains comes from C2026A00049/C2026A00050 (2026-27 module).
const residentRatesMetadata = {
  sourceName: 'Treasury Laws Amendment (More Cost of Living Relief) Act 2025 (14% rate from 2027–28)',
  sourceUrl: 'https://www.legislation.gov.au/C2025A00028/latest',
  effectiveFrom,
  effectiveTo,
  retrievedAt,
} as const

const litoMetadata = {
  sourceName: 'Australian Taxation Office — Low income tax offset',
  sourceUrl: 'https://www.ato.gov.au/individuals-and-families/income-deductions-offsets-and-records/tax-offsets/low-income-tax-offset',
  effectiveFrom,
  effectiveTo,
  retrievedAt,
} as const

const watoMetadata = {
  sourceName: 'Treasury Laws Amendment (Tax Reform No. 1) Act 2026 — Schedule 3',
  sourceUrl: 'https://www.legislation.gov.au/C2026A00049/latest',
  effectiveFrom,
  effectiveTo,
  retrievedAt,
} as const

const standardDeductionMetadata = {
  sourceName: 'Treasury Laws Amendment (Tax Reform No. 1) Act 2026 — Schedule 4',
  sourceUrl: 'https://www.legislation.gov.au/C2026A00049/latest',
  effectiveFrom,
  effectiveTo,
  retrievedAt,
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
    metadata: residentRatesMetadata,
    futurePolicy: 'hold_nominal',
  },
  minimumCapitalGainsTaxRate: residentIncomeTaxRules2026_27.minimumCapitalGainsTaxRate,
  lowIncomeTaxOffset: {
    ...residentIncomeTaxRules2026_27.lowIncomeTaxOffset,
    metadata: litoMetadata,
  },
  workingAustraliansTaxOffset: {
    value: { maximum: 250, enabled: true },
    metadata: watoMetadata,
    futurePolicy: 'hold_nominal',
  },
  standardWorkExpenseDeduction: {
    value: { maximum: 1_000, enabled: true },
    metadata: standardDeductionMetadata,
    futurePolicy: 'hold_nominal',
  },
} as const satisfies ResidentIncomeTaxRuleSet
