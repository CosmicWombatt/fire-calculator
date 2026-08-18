import { describe, expect, it } from 'vitest'

import { residentIncomeTaxRules2026_27 } from '../../src/rules/tax/2026-27'
import { calculateResidentIncomeTax } from '../../src/tax/calculateIncomeTax'

describe.each([
  { taxableIncome: 18_199, expectedTax: 0 },
  { taxableIncome: 18_200, expectedTax: 0 },
  { taxableIncome: 18_201, expectedTax: 0.15 },
  { taxableIncome: 44_999, expectedTax: 4_019.85 },
  { taxableIncome: 45_000, expectedTax: 4_020 },
  { taxableIncome: 45_001, expectedTax: 4_020.3 },
  { taxableIncome: 134_999, expectedTax: 31_019.7 },
  { taxableIncome: 135_000, expectedTax: 31_020 },
  { taxableIncome: 135_001, expectedTax: 31_020.37 },
  { taxableIncome: 189_999, expectedTax: 51_369.63 },
  { taxableIncome: 190_000, expectedTax: 51_370 },
  { taxableIncome: 190_001, expectedTax: 51_370.45 },
])('2026–27 threshold: $taxableIncome', ({ taxableIncome, expectedTax }) => {
  it(`calculates $${expectedTax} gross income tax`, () => {
    const result = calculateResidentIncomeTax(
      taxableIncome,
      residentIncomeTaxRules2026_27,
    )

    expect(result.grossIncomeTax).toBeCloseTo(expectedTax, 10)
  })
})
