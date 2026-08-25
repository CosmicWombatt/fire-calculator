import { describe, expect, it } from 'vitest'
import {
  calculateHouseholdNonSuperEffectiveReturn,
  calculatePersonNonSuperEffectiveReturn,
  calculateSuperEffectiveReturns,
  decomposeInvestmentReturn,
} from '../../src/model/investmentTax'

describe('investment return tax approximation', () => {
  it.each([
    [1, 0.08, 0],
    [0, 0, 0.08],
    [0.25, 0.02, 0.06],
  ])('decomposes an income share of %s', (share, income, growth) => {
    expect(decomposeInvestmentReturn(0.08, share, 0)).toEqual({
      incomeReturnRate: income,
      capitalGrowthRate: growth,
      frankingCreditRateOnBalance: 0,
    })
  })

  it('adds franking outside the supplied return and preserves a refundable benefit', () => {
    const decomposition = decomposeInvestmentReturn(0.08, 1, 0.25)
    expect(decomposition.frankingCreditRateOnBalance).toBe(0.02)
    const result = calculatePersonNonSuperEffectiveReturn(
      decomposition,
      { incomeTaxRate: 0, medicareRate: 0 },
      0.025,
    )
    expect(result.incomeTaxDragRate).toBe(-0.02)
    expect(result.effectiveReturn).toBe(0.1)
  })

  it('weights different owner tax environments at 50/50, 100/0 and 0/100', () => {
    const decomposition = decomposeInvestmentReturn(0.08, 1, 0)
    const tax = { low: { incomeTaxRate: 0, medicareRate: 0 }, high: { incomeTaxRate: 0.45, medicareRate: 0.02 } }
    const effective = (low: number, high: number) => calculateHouseholdNonSuperEffectiveReturn(decomposition, tax, { low, high }, 0.025)
    expect(effective(1, 0)).toBe(0.08)
    expect(effective(0, 1)).toBeCloseTo(0.0424)
    expect(effective(0.5, 0.5)).toBeCloseTo((0.08 + 0.0424) / 2)
  })

  it.each([0.02, 0.025])('has zero CGT drag when growth %s is not above inflation', (growth) => {
    const result = calculatePersonNonSuperEffectiveReturn(
      decomposeInvestmentReturn(growth, 0, 0),
      { incomeTaxRate: 0.45, medicareRate: 0.02 },
      0.025,
    )
    expect(result.estimatedCgtDragRate).toBe(0)
  })

  it('uses the 30% income-tax floor with Medicare separate, and the actual higher rate', () => {
    const decomposition = decomposeInvestmentReturn(0.08, 0, 0)
    expect(calculatePersonNonSuperEffectiveReturn(decomposition, { incomeTaxRate: 0, medicareRate: 0.02 }, 0.02).estimatedCgtDragRate).toBeCloseTo(0.06 * 0.32)
    expect(calculatePersonNonSuperEffectiveReturn(decomposition, { incomeTaxRate: 0.45, medicareRate: 0.02 }, 0.02).estimatedCgtDragRate).toBeCloseTo(0.06 * 0.47)
  })

  it('derives accumulation and tax-free retirement-phase super returns', () => {
    const result = calculateSuperEffectiveReturns(decomposeInvestmentReturn(0.08, 0.25, 0.2))
    expect(result.incomeTaxDragRate).toBeCloseTo(0.15 * 0.024 - 0.004)
    expect(result.cgtDragRate).toBeCloseTo(0.006)
    expect(result.accumulation).toBeCloseTo(0.0804 - 0.006)
    expect(result.retirement).toBeCloseTo(0.084)
  })
})
