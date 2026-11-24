import { describe, expect, it } from 'vitest'
import {
  calculateFutureCgtTaxRate,
  calculateHouseholdNonSuperEffectiveReturn,
  calculateMarginalInvestmentTaxRate,
  calculatePersonNonSuperEffectiveReturn,
  calculateSuperEffectiveReturns,
  decomposeInvestmentReturn,
  decomposeMonthlyInvestmentReturn,
} from '../../src/model/investmentTax'
import { medicareRules2026_27 } from '../../src/rules/medicare/2026-27'
import { superRules2026_27 } from '../../src/rules/super/2026-27'
import { residentIncomeTaxRules2026_27 } from '../../src/rules/tax/2026-27'

const minimumCapitalGainsTaxRate = residentIncomeTaxRules2026_27.minimumCapitalGainsTaxRate.value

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

  it('decomposes a positive annual return and adds franking on the income', () => {
    const result = decomposeInvestmentReturn(0.08, 0.35, 0.17)
    expect(result.incomeReturnRate).toBeCloseTo(0.028, 15)
    expect(result.capitalGrowthRate).toBeCloseTo(0.052, 15)
    expect(result.frankingCreditRateOnBalance).toBeCloseTo(0.00476, 15)
  })

  it('assigns a negative annual return entirely to capital', () => {
    expect(decomposeInvestmentReturn(-0.10, 0.35, 0.17)).toEqual({
      incomeReturnRate: 0,
      capitalGrowthRate: -0.10,
      frankingCreditRateOnBalance: 0,
    })
  })

  it('assigns a negative monthly return entirely to capital', () => {
    const result = decomposeMonthlyInvestmentReturn(-0.10, 0.35, 0.17)
    expect(result.incomeReturnRate).toBe(0)
    expect(result.capitalGrowthRate).toBe(0.9 ** (1 / 12) - 1)
    expect(result.frankingCreditRateOnBalance).toBe(0)
  })

  it('splits a positive effective monthly return without changing the total', () => {
    const result = decomposeMonthlyInvestmentReturn(0.08, 0.35, 0.17)
    const monthlyReturn = 1.08 ** (1 / 12) - 1
    expect(result.incomeReturnRate).toBeCloseTo(monthlyReturn * 0.35, 15)
    expect(result.incomeReturnRate + result.capitalGrowthRate).toBeCloseTo(monthlyReturn, 15)
    expect(result.frankingCreditRateOnBalance).toBeCloseTo(monthlyReturn * 0.35 * 0.17, 15)
  })

  it('matches the former annual-component scaling for a positive return', () => {
    const annualReturn = 0.07
    const incomeShare = 0.3
    const frankingRate = 0.5
    const monthlyReturn = (1 + annualReturn) ** (1 / 12) - 1
    const scaledRate = (annualComponent: number) => monthlyReturn * (annualComponent / annualReturn)
    const annualIncome = annualReturn * incomeShare
    const result = decomposeMonthlyInvestmentReturn(annualReturn, incomeShare, frankingRate)

    expect(result.incomeReturnRate).toBeCloseTo(scaledRate(annualIncome), 15)
    expect(result.capitalGrowthRate).toBeCloseTo(scaledRate(annualReturn * (1 - incomeShare)), 15)
    expect(result.frankingCreditRateOnBalance).toBeCloseTo(scaledRate(annualIncome * frankingRate), 15)
  })

  it('adds franking outside the supplied return and preserves a refundable benefit', () => {
    const decomposition = decomposeInvestmentReturn(0.08, 1, 0.25)
    expect(decomposition.frankingCreditRateOnBalance).toBe(0.02)
    const result = calculatePersonNonSuperEffectiveReturn(
      decomposition,
      { incomeTaxRate: 0, medicareRate: 0, minimumCapitalGainsTaxRate },
      0.025,
    )
    expect(result.incomeTaxDragRate).toBe(-0.02)
    expect(result.effectiveReturn).toBe(0.1)
  })

  it('weights different owner tax environments at 50/50, 100/0 and 0/100', () => {
    const decomposition = decomposeInvestmentReturn(0.08, 1, 0)
    const tax = { low: { incomeTaxRate: 0, medicareRate: 0, minimumCapitalGainsTaxRate }, high: { incomeTaxRate: 0.45, medicareRate: 0.02, minimumCapitalGainsTaxRate } }
    const effective = (low: number, high: number) => calculateHouseholdNonSuperEffectiveReturn(decomposition, tax, { low, high }, 0.025)
    expect(effective(1, 0)).toBe(0.08)
    expect(effective(0, 1)).toBeCloseTo(0.0424)
    expect(effective(0.5, 0.5)).toBeCloseTo((0.08 + 0.0424) / 2)
  })

  it.each([0.02, 0.025])('has zero CGT drag when growth %s is not above inflation', (growth) => {
    const result = calculatePersonNonSuperEffectiveReturn(
      decomposeInvestmentReturn(growth, 0, 0),
      { incomeTaxRate: 0.45, medicareRate: 0.02, minimumCapitalGainsTaxRate },
      0.025,
    )
    expect(result.estimatedCgtDragRate).toBe(0)
  })

  it('applies no non-super income-tax or CGT drag to a negative return', () => {
    const result = calculatePersonNonSuperEffectiveReturn(
      decomposeInvestmentReturn(-0.10, 0.35, 0.17),
      { incomeTaxRate: 0.45, medicareRate: 0.02, minimumCapitalGainsTaxRate },
      0.025,
    )
    expect(result).toEqual({
      effectiveReturn: -0.10,
      incomeTaxDragRate: 0,
      estimatedCgtDragRate: 0,
    })
  })

  it('uses the 30% income-tax floor with Medicare separate, and the actual higher rate', () => {
    const decomposition = decomposeInvestmentReturn(0.08, 0, 0)
    expect(calculatePersonNonSuperEffectiveReturn(decomposition, { incomeTaxRate: 0, medicareRate: 0.02, minimumCapitalGainsTaxRate }, 0.02).estimatedCgtDragRate).toBeCloseTo(0.06 * 0.32)
    expect(calculatePersonNonSuperEffectiveReturn(decomposition, { incomeTaxRate: 0.45, medicareRate: 0.02, minimumCapitalGainsTaxRate }, 0.02).estimatedCgtDragRate).toBeCloseTo(0.06 * 0.47)
  })

  it('derives accumulation and tax-free retirement-phase super returns', () => {
    const result = calculateSuperEffectiveReturns(decomposeInvestmentReturn(0.08, 0.25, 0.2), superRules2026_27)
    expect(result.incomeTaxDragRate).toBeCloseTo(0.15 * 0.024 - 0.004)
    expect(result.cgtDragRate).toBeCloseTo(0.006)
    expect(result.accumulation).toBeCloseTo(0.0804 - 0.006)
    expect(result.retirement).toBeCloseTo(0.084)
  })

  it('uses the minimum CGT rate from the supplied tax rules', () => {
    const taxRules = {
      ...residentIncomeTaxRules2026_27,
      minimumCapitalGainsTaxRate: { ...residentIncomeTaxRules2026_27.minimumCapitalGainsTaxRate, value: 0.35 },
    }
    const tax = calculateMarginalInvestmentTaxRate(100_000, 100_000, 'single', taxRules, medicareRules2026_27)

    expect(tax.incomeTaxRate).toBe(0.30)
    expect(calculateFutureCgtTaxRate(tax)).toBeCloseTo(0.35 + 0.02, 12)
  })

  it('uses both investment tax rates from the supplied super rules', () => {
    const superRules = {
      ...superRules2026_27,
      accumulationEarningsTaxRate: { ...superRules2026_27.accumulationEarningsTaxRate, value: 0.10 },
      accumulationCapitalGainsDragRate: { ...superRules2026_27.accumulationCapitalGainsDragRate, value: 0.05 },
    }
    const result = calculateSuperEffectiveReturns(decomposeInvestmentReturn(0.08, 0.35, 0.17), superRules)

    expect(result.accumulation).toBeCloseTo(0.078884, 15)
  })

  it('taxes positive super income and capital growth in accumulation and adds franking in retirement', () => {
    const result = calculateSuperEffectiveReturns(decomposeInvestmentReturn(0.08, 0.35, 0.17), superRules2026_27)
    expect(result.incomeTaxDragRate).toBeCloseTo(0.000154, 15)
    expect(result.cgtDragRate).toBeCloseTo(0.0052, 15)
    expect(result.accumulation).toBeCloseTo(0.074646, 15)
    expect(result.retirement).toBeCloseTo(0.08476, 15)
  })

  it('applies no super income-tax or CGT drag and adds no franking on a negative return', () => {
    expect(calculateSuperEffectiveReturns(decomposeInvestmentReturn(-0.10, 0.35, 0.17), superRules2026_27)).toEqual({
      accumulation: -0.10,
      retirement: -0.10,
      incomeTaxDragRate: 0,
      cgtDragRate: 0,
    })
  })
})
