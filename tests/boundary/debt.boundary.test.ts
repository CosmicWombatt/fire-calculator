import { describe, expect, it } from 'vitest'

import { calculateMortgageMonth } from '../../src/model/debt'
import type { MortgageInput } from '../../src/types/inputs'

function mortgageWithRepayment(repayment: number): MortgageInput {
  return {
    id: 'mortgage-boundary',
    name: 'Boundary loan',
    type: 'mortgage',
    currentPrincipalBalance: 10_000,
    scheduledMonthlyRepaymentExcludingFees: repayment,
    annualInterestRate: 0.12,
    annualFees: 0,
    repaymentType: 'principalAndInterest',
    currentOffsetBalance: 0,
    minimumRingfencedOffsetBalance: 0,
    prioritiseOffsetDuringAccumulation: false,
    mortgageAtRetirement: 'continue_repayments',
  }
}

describe('negative-amortisation boundary', () => {
  // Monthly interest is 10,000 * (12% / 12) = 100.
  it('accepts a repayment exactly equal to interest', () => {
    const result = calculateMortgageMonth(mortgageWithRepayment(100))

    expect(result.interest).toBe(100)
    expect(result.principalPaid).toBe(0)
    expect(result.closingPrincipalBalance).toBe(10_000)
  })

  it('rejects a repayment one dollar below interest', () => {
    expect(() => calculateMortgageMonth(mortgageWithRepayment(99))).toThrow(
      RangeError,
    )
  })

  it('accepts a repayment one dollar above interest', () => {
    const result = calculateMortgageMonth(mortgageWithRepayment(101))

    expect(result.interest).toBe(100)
    expect(result.principalPaid).toBe(1)
    expect(result.closingPrincipalBalance).toBe(9_999)
  })
})
