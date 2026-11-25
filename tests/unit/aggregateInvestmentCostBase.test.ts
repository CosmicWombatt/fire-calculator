import { describe, expect, it } from 'vitest'

import {
  applyInvestmentMonth,
  calculateEmbeddedCgtTax,
  contributeToInvestment,
  emptyAttributedInvestmentState,
  sellAndRebuyInvestment,
  totalInvestmentState,
} from '../../src/model/aggregateInvestmentCostBase'
import { calculateProgressiveInvestmentTaxYtd } from '../../src/model/progressiveInvestmentTax'
import type { MarginalInvestmentTaxRate } from '../../src/model/investmentTax'
import { medicareRules2026_27 } from '../../src/rules/medicare/2026-27'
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


describe('standalone progressive CGT (DEBT_RECYCLING §15.4)', () => {
  const rules = {
    taxRules: residentIncomeTaxRules2026_27,
    medicareRules: medicareRules2026_27,
  }
  const single = { ...rules, relationshipStatus: 'single' as const }
  const couple = { ...rules, relationshipStatus: 'couple' as const }
  const owner = { personId: 'a', taxableNonInvestmentIncome: 120_000 }

  it.each([
    [100_000, 32_000],
    [1_000_000, 435_870],
  ])('taxes an embedded gain of %i on zero baseline income', (gain, tax) => {
    const result = calculateEmbeddedCgtTax(
      { a: { marketValueNominal: 100_000 + gain, aggregateCostBaseNominal: 100_000 } },
      [owner],
      single,
    )

    expect(result.taxableRealGainNominal).toBe(gain)
    expect(result.cgtTaxNominal).toBe(tax)
  })

  it('taxes each half of a joint embedded gain in the household Medicare context', () => {
    const ownership = { type: 'joint50' as const, personAId: 'a', personBId: 'b' }
    const state = contributeToInvestment(emptyAttributedInvestmentState(ownership), 100_000, ownership)
    const result = calculateEmbeddedCgtTax({
      a: { ...state.a!, marketValueNominal: 100_000 },
      b: { ...state.b!, marketValueNominal: 100_000 },
    }, [owner, { personId: 'b', taxableNonInvestmentIncome: 80_000 }], couple)

    expect(result.taxableRealGainNominal).toBe(100_000)
    expect(result.cgtTaxNominal).toBe(32_000)
  })

  it('uses both gains to determine whether the embedded Medicare levy applies', () => {
    const result = calculateEmbeddedCgtTax({
      a: { marketValueNominal: 40_000, aggregateCostBaseNominal: 0 },
      b: { marketValueNominal: 5_000, aggregateCostBaseNominal: 0 },
    }, [owner, { personId: 'b', taxableNonInvestmentIncome: 80_000 }], couple)

    // The combined gain is below the family threshold, even though A is above the individual threshold.
    expect(result.cgtTaxNominal).toBe(13_500)
  })

  it('taxes a carry gain on baseline income and resets cost base to after-tax proceeds', () => {
    const [sale] = sellAndRebuyInvestment(
      [{ a: { marketValueNominal: 150_000, aggregateCostBaseNominal: 100_000 } }],
      [owner],
      single,
    )

    expect(sale!.realisedGainNominal).toBe(50_000)
    expect(sale!.cgtTaxNominal).toBe(18_450)
    expect(sale!.state.a).toEqual({
      marketValueNominal: 131_550,
      aggregateCostBaseNominal: 131_550,
    })
  })

  it('taxes both holdings in one carry and splits tax in proportion to realised gain', () => {
    const sales = sellAndRebuyInvestment(
      [
        { a: { marketValueNominal: 100_000, aggregateCostBaseNominal: 70_000 } },
        { a: { marketValueNominal: 50_000, aggregateCostBaseNominal: 30_000 } },
      ],
      [owner],
      single,
    )

    expect(sales.map((sale) => sale.cgtTaxNominal)).toEqual([11_070, 7_380])
    expect(sales.map((sale) => sale.state.a)).toEqual([
      { marketValueNominal: 88_930, aggregateCostBaseNominal: 88_930 },
      { marketValueNominal: 42_620, aggregateCostBaseNominal: 42_620 },
    ])
  })

  it('pays the zero-gain partner Medicare increase from carry proceeds (Q21)', () => {
    const people = [
      { personId: 'a', taxableNonInvestmentIncome: 20_000 },
      { personId: 'b', taxableNonInvestmentIncome: 30_000 },
    ]
    const householdTax = calculateProgressiveInvestmentTaxYtd({
      ...couple,
      people: people.map((person) => ({
        personId: person.personId,
        taxableNonInvestmentIncomeYtd: person.taxableNonInvestmentIncome,
        realisedOpeningCapitalGainYtd: person.personId === 'a' ? 50_000 : 0,
        grossedUpInvestmentIncomeYtd: 0,
        frankingCreditsYtd: 0,
        deductibleInterestYtd: 0,
      })),
    })
    const totalTax = Object.values(householdTax.byPerson).reduce(
      (sum, person) => sum + person.cumulativeOpeningCapitalGainsTaxNominal,
      0,
    )
    const sales = sellAndRebuyInvestment(
      [{ a: { marketValueNominal: 150_000, aggregateCostBaseNominal: 100_000 } }],
      people,
      couple,
    )

    expect(householdTax.byPerson.b!.cumulativeOpeningCapitalGainsTaxNominal).toBeCloseTo(33.18, 2)
    expect(sales.reduce((sum, sale) => sum + sale.cgtTaxNominal, 0)).toBe(totalTax)
    expect(sales[0]!.state.a).toEqual({
      marketValueNominal: 150_000 - totalTax,
      aggregateCostBaseNominal: 150_000 - totalTax,
    })
  })

  it.each([100_000, 101_000])('returns zero tax at or below cost base %i', (costBase) => {
    const state = { a: { marketValueNominal: 100_000, aggregateCostBaseNominal: costBase } }

    expect(calculateEmbeddedCgtTax(state, [owner], single).cgtTaxNominal).toBe(0)
    expect(sellAndRebuyInvestment([state], [owner], single)[0]!.cgtTaxNominal).toBe(0)
  })
})
