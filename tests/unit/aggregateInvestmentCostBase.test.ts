import { describe, expect, it } from 'vitest'

import {
  applyInvestmentMonth,
  calculateEmbeddedCgtTax,
  contributeToInvestment,
  emptyAttributedInvestmentState,
  sellAndRebuyInvestment,
  totalInvestmentState,
} from '../../src/model/aggregateInvestmentCostBase'
import type { MarginalInvestmentTaxRate } from '../../src/model/investmentTax'
import { residentIncomeTaxRules2026_27 } from '../../src/rules/tax/2026-27'

const minimumCapitalGainsTaxRate = residentIncomeTaxRules2026_27.minimumCapitalGainsTaxRate.value

const noTax: MarginalInvestmentTaxRate = {
  incomeTaxRate: 0,
  medicareRate: 0,
  minimumCapitalGainsTaxRate,
}

describe('aggregate investment cost-base accounting', () => {
  it('adds a contribution to market value and cost base equally', () => {
    const state = contributeToInvestment(
      emptyAttributedInvestmentState({ type: 'person', personId: 'a' }),
      100,
      { type: 'person', personId: 'a' },
    )

    expect(state.a).toEqual({
      marketValueNominal: 100,
      aggregateCostBaseNominal: 100,
    })
  })

  it('attributes joint contributions exactly 50/50', () => {
    const ownership = {
      type: 'joint50' as const,
      personAId: 'a',
      personBId: 'b',
    }
    const state = contributeToInvestment(
      emptyAttributedInvestmentState(ownership),
      100,
      ownership,
    )

    expect(state.a).toEqual({
      marketValueNominal: 50,
      aggregateCostBaseNominal: 50,
    })
    expect(state.b).toEqual(state.a)
  })

  it('attributes 100% to either selected person', () => {
    const initial = {
      a: { marketValueNominal: 0, aggregateCostBaseNominal: 0 },
      b: { marketValueNominal: 0, aggregateCostBaseNominal: 0 },
    }

    expect(
      contributeToInvestment(initial, 80, {
        type: 'person',
        personId: 'a',
      }).a?.marketValueNominal,
    ).toBe(80)
    expect(
      contributeToInvestment(initial, 80, {
        type: 'person',
        personId: 'b',
      }).b?.marketValueNominal,
    ).toBe(80)
  })

  it('adds capital growth to market value without treating it as a contribution', () => {
    // An effective annual rate of 1.01^12 - 1 is exactly 1% per month.
    const annualReturn = 1.01 ** 12 - 1
    const result = applyInvestmentMonth(
      { a: { marketValueNominal: 100, aggregateCostBaseNominal: 100 } },
      {
        nonSuperNominalReturnAfterFeesBeforeTax: annualReturn,
        incomeReturnShare: 0,
        frankingCreditRate: 0,
        inflation: 0,
      },
      { a: noTax },
    )

    expect(result.capitalGrowthNominal).toBeCloseTo(1, 12)
    expect(result.state.a?.marketValueNominal).toBeCloseTo(101, 12)
    expect(result.state.a?.aggregateCostBaseNominal).toBe(100)
  })

  it('applies losses entirely to market value without changing ordinary tax or cost base', () => {
    const openingBalance = 100_000
    const annualReturn = -0.10
    const capitalLoss = openingBalance * (0.9 ** (1 / 12) - 1)
    const result = applyInvestmentMonth(
      { a: { marketValueNominal: openingBalance, aggregateCostBaseNominal: openingBalance } },
      {
        nonSuperNominalReturnAfterFeesBeforeTax: annualReturn,
        incomeReturnShare: 0.35,
        frankingCreditRate: 0.17,
        inflation: 0,
      },
      { a: { incomeTaxRate: 0.3, medicareRate: 0.02, minimumCapitalGainsTaxRate } },
    )

    expect(result.cashIncomeNominal).toBe(0)
    expect(result.frankingCreditsNominal).toBe(0)
    expect(result.incomeTaxNominal).toBe(0)
    expect(result.capitalGrowthNominal).toBeCloseTo(capitalLoss, 10)
    expect(result.state.a?.marketValueNominal).toBeCloseTo(openingBalance + capitalLoss, 10)
    expect(result.state.a?.aggregateCostBaseNominal).toBe(openingBalance)
  })

  it('reinvests ordinary income after shared tax and franking treatment', () => {
    const annualReturn = 1.01 ** 12 - 1
    const result = applyInvestmentMonth(
      { a: { marketValueNominal: 100, aggregateCostBaseNominal: 100 } },
      {
        nonSuperNominalReturnAfterFeesBeforeTax: annualReturn,
        incomeReturnShare: 1,
        frankingCreditRate: 0,
        inflation: 0,
      },
      { a: { incomeTaxRate: 0.3, medicareRate: 0, minimumCapitalGainsTaxRate } },
    )

    expect(result.cashIncomeNominal).toBeCloseTo(1, 12)
    expect(result.incomeTaxNominal).toBeCloseTo(0.3, 12)
    expect(result.afterTaxIncomeReinvestedNominal).toBeCloseTo(0.7, 12)
    expect(result.state.a?.marketValueNominal).toBeCloseTo(100.7, 12)
    expect(result.state.a?.aggregateCostBaseNominal).toBeCloseTo(100.7, 12)
  })

  it('preserves refundable franking value in reinvested income', () => {
    const annualReturn = 1.01 ** 12 - 1
    const result = applyInvestmentMonth(
      { a: { marketValueNominal: 100, aggregateCostBaseNominal: 100 } },
      {
        nonSuperNominalReturnAfterFeesBeforeTax: annualReturn,
        incomeReturnShare: 1,
        frankingCreditRate: 0.5,
        inflation: 0,
      },
      { a: noTax },
    )

    expect(result.cashIncomeNominal).toBeCloseTo(1, 12)
    expect(result.frankingCreditsNominal).toBeCloseTo(0.5, 12)
    expect(result.incomeTaxNominal).toBeCloseTo(-0.5, 12)
    expect(result.afterTaxIncomeReinvestedNominal).toBeCloseTo(1.5, 12)
  })

  it('indexes aggregate cost base using effective monthly inflation', () => {
    const annualInflation = 1.01 ** 12 - 1
    const result = applyInvestmentMonth(
      { a: { marketValueNominal: 100, aggregateCostBaseNominal: 100 } },
      {
        nonSuperNominalReturnAfterFeesBeforeTax: 0,
        incomeReturnShare: 0,
        frankingCreditRate: 0,
        inflation: annualInflation,
      },
      { a: noTax },
    )

    expect(result.state.a?.marketValueNominal).toBe(100)
    expect(result.state.a?.aggregateCostBaseNominal).toBeCloseTo(101, 12)
  })

  it('taxes only the positive inflation-indexed gain with the 30% floor plus Medicare', () => {
    // $10 real gain * (30% minimum income-tax rate + 2% Medicare) = $3.20.
    const result = calculateEmbeddedCgtTax(
      { a: { marketValueNominal: 110, aggregateCostBaseNominal: 100 } },
      { a: { incomeTaxRate: 0.2, medicareRate: 0.02, minimumCapitalGainsTaxRate } },
    )

    expect(result.taxableRealGainNominal).toBe(10)
    expect(result.cgtTaxNominal).toBeCloseTo(3.2, 12)
  })

  it('does not apply a historical 50% CGT discount', () => {
    const result = calculateEmbeddedCgtTax(
      { a: { marketValueNominal: 120, aggregateCostBaseNominal: 100 } },
      { a: { incomeTaxRate: 0.4, medicareRate: 0, minimumCapitalGainsTaxRate } },
    )

    expect(result.cgtTaxNominal).toBe(8)
    expect(result.cgtTaxNominal).not.toBe(4)
  })

  it('returns zero tax when there is no positive real gain', () => {
    expect(
      calculateEmbeddedCgtTax(
        { a: { marketValueNominal: 100, aggregateCostBaseNominal: 101 } },
        { a: { incomeTaxRate: 0.45, medicareRate: 0.02, minimumCapitalGainsTaxRate } },
      ).cgtTaxNominal,
    ).toBe(0)
  })

  it('annual sale tax reduces proceeds and resets cost base', () => {
    const result = sellAndRebuyInvestment(
      { a: { marketValueNominal: 110, aggregateCostBaseNominal: 100 } },
      { a: { incomeTaxRate: 0.3, medicareRate: 0, minimumCapitalGainsTaxRate } },
    )

    expect(result.realisedGainNominal).toBe(10)
    expect(result.cgtTaxNominal).toBe(3)
    expect(result.state.a).toEqual({
      marketValueNominal: 107,
      aggregateCostBaseNominal: 107,
    })
  })

  it('keeps valid aggregate paths finite and non-negative', () => {
    const state = contributeToInvestment(
      emptyAttributedInvestmentState({ type: 'person', personId: 'a' }),
      123.45,
      { type: 'person', personId: 'a' },
    )
    const total = totalInvestmentState(state)

    expect(Number.isFinite(total.marketValueNominal)).toBe(true)
    expect(Number.isFinite(total.aggregateCostBaseNominal)).toBe(true)
    expect(total.marketValueNominal).toBeGreaterThanOrEqual(0)
    expect(total.aggregateCostBaseNominal).toBeGreaterThanOrEqual(0)
  })
})
