import { describe, expect, it } from 'vitest'

import { superRules2026_27 } from '../../src/rules/super/2026-27'
import { calculateDivision293 } from '../../src/super/calculateDivision293'

describe.each([
  { combinedAmount: 249_999, applies: false, tax: 0 },
  { combinedAmount: 250_000, applies: false, tax: 0 },
  { combinedAmount: 250_001, applies: true, tax: 0.15 },
])(
  'Division 293 combined threshold: $combinedAmount',
  ({ combinedAmount, applies, tax }) => {
    it('uses the strict greater-than threshold', () => {
      const grossConcessional = 30_000
      const result = calculateDivision293(
        {
          taxableEmploymentIncome: combinedAmount - grossConcessional,
          grossConcessional,
        },
        superRules2026_27,
      )

      expect(result.division293Applies).toBe(applies)
      expect(result.division293Tax).toBe(tax)
    })
  },
)
