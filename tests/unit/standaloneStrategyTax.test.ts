import { describe, expect, it } from 'vitest'

import { applyGrossInvestmentMonth } from '../../src/model/aggregateInvestmentCostBase'
import {
  settleStandaloneStrategyTaxMonth,
  type StandaloneStrategyTaxState,
} from '../../src/model/standaloneStrategyTax'
import { medicareRules2026_27 } from '../../src/rules/medicare/2026-27'
import { residentIncomeTaxRules2026_27 } from '../../src/rules/tax/2026-27'
import { calculateResidentIncomeTax } from '../../src/tax/calculateIncomeTax'
import { calculateMedicareLevy } from '../../src/tax/calculateMedicareLevy'

const taxRules = residentIncomeTaxRules2026_27
const medicareRules = medicareRules2026_27

function supportedAnnualTax(
  income: number,
  householdIncome = income,
  baselineLabourIncome = income,
  relationshipStatus: 'single' | 'couple' = 'single',
): number {
  return calculateResidentIncomeTax(income, taxRules, {
    netLabourIncome: baselineLabourIncome,
    medicareLevy: calculateMedicareLevy(
      income,
      { relationshipStatus, householdTaxableIncome: householdIncome },
      medicareRules,
    ),
  }).totalTax
}

function settle(args: {
  month?: `${number}-${number}-${number}`
  people?: readonly { personId: string; taxableNonInvestmentIncome: number }[]
  relationshipStatus?: 'single' | 'couple'
  income?: Readonly<Record<string, number>>
  franking?: Readonly<Record<string, number>>
  deduction?: Readonly<Record<string, number>>
  previousState?: StandaloneStrategyTaxState
}) {
  return settleStandaloneStrategyTaxMonth({
    month: args.month ?? '2026-07-01',
    people: args.people ?? [
      { personId: 'owner', taxableNonInvestmentIncome: 130_000 },
    ],
    relationshipStatus: args.relationshipStatus ?? 'single',
    grossedUpInvestmentIncomeByPersonNominal: args.income ?? {},
    frankingCreditsByPersonNominal: args.franking ?? {},
    deductibleInterestByPersonNominal: args.deduction ?? {},
    previousState: args.previousState,
    taxRules,
    medicareRules,
  })
}

describe('standalone progressive strategy-tax settlement', () => {
  it('settles a negative market return without ordinary investment income, franking or tax', () => {
    const openingBalance = 100_000
    const annualReturn = -0.10
    const capitalLoss = openingBalance * (0.9 ** (1 / 12) - 1)
    const investmentMonth = applyGrossInvestmentMonth(
      { owner: { marketValueNominal: openingBalance, aggregateCostBaseNominal: openingBalance } },
      {
        nonSuperNominalReturnAfterFeesBeforeTax: annualReturn,
        incomeReturnShare: 0.35,
        frankingCreditRate: 0.17,
        inflation: 0,
      },
    )
    const result = settle({
      income: { owner: investmentMonth.cashIncomeNominal + investmentMonth.frankingCreditsNominal },
      franking: investmentMonth.frankingCreditsByPersonNominal,
    })

    expect(investmentMonth.cashIncomeNominal).toBe(0)
    expect(investmentMonth.frankingCreditsNominal).toBe(0)
    expect(investmentMonth.capitalGrowthNominal).toBeCloseTo(capitalLoss, 10)
    expect(investmentMonth.state.owner?.marketValueNominal).toBeCloseTo(openingBalance + capitalLoss, 10)
    expect(result.investmentIncomeTaxNominal).toBe(0)
    expect(result.netOrdinaryStrategyTaxNominal).toBe(0)
  })

  it('changes the effective incremental rate when investment income crosses a bracket', () => {
    const baselineTax = supportedAnnualTax(130_000, 130_000, 130_000)
    const expectedSmall =
      supportedAnnualTax(134_000, 134_000, 130_000) - baselineTax
    const expectedLarge =
      supportedAnnualTax(140_000, 140_000, 130_000) - baselineTax
    const small = settle({ income: { owner: 4_000 } })
    const large = settle({ income: { owner: 10_000 } })

    expect(small.investmentIncomeTaxNominal).toBeCloseTo(expectedSmall, 10)
    expect(large.investmentIncomeTaxNominal).toBeCloseTo(expectedLarge, 10)
    expect(small.investmentIncomeTaxNominal / 4_000).toBeCloseTo(0.32, 10)
    expect(large.investmentIncomeTaxNominal / 10_000).toBeGreaterThan(0.32)
  })

  it('values deductible interest in the same bracket-crossing investment-income context', () => {
    const taxWithIncome = supportedAnnualTax(140_000, 140_000, 130_000)
    const taxWithIncomeAndDeduction = supportedAnnualTax(
      132_000,
      132_000,
      130_000,
    )
    const expectedBenefit = taxWithIncome - taxWithIncomeAndDeduction
    const result = settle({
      income: { owner: 10_000 },
      deduction: { owner: 8_000 },
    })

    expect(result.deductibleInterestTaxBenefitNominal).toBeCloseTo(
      expectedBenefit,
      10,
    )
    expect(expectedBenefit).not.toBeCloseTo(8_000 * 0.32, 5)
  })

  it('grosses up franked income, applies the credit, and preserves a refundable result', () => {
    const baselineTax = supportedAnnualTax(0, 0, 0)
    const taxBeforeFranking = supportedAnnualTax(1_500, 1_500, 0)
    const expectedNetTax = taxBeforeFranking - baselineTax - 500
    const result = settle({
      people: [{ personId: 'owner', taxableNonInvestmentIncome: 0 }],
      income: { owner: 1_500 },
      franking: { owner: 500 },
    })

    expect(taxBeforeFranking).toBe(0)
    expect(result.investmentIncomeTaxNominal).toBe(expectedNetTax)
    expect(result.investmentIncomeTaxNominal).toBe(-500)
  })

  it('resets YTD state in July without reversing June tax or double-counting income', () => {
    const june = settle({ month: '2027-06-01', income: { owner: 10_000 } })
    const july = settle({
      month: '2027-07-01',
      income: { owner: 10_000 },
      previousState: june.state,
    })

    expect(june.state.financialYearEnding).toBe(2027)
    expect(july.state.financialYearEnding).toBe(2028)
    expect(july.state.byPerson.owner!.grossedUpInvestmentIncomeNominal).toBe(
      10_000,
    )
    expect(july.investmentIncomeTaxNominal).toBeCloseTo(
      june.investmentIncomeTaxNominal,
      10,
    )
    expect(june.investmentIncomeTaxNominal + july.investmentIncomeTaxNominal)
      .toBeCloseTo(june.investmentIncomeTaxNominal * 2, 10)
  })

  it('calculates Joint 50/50 tax person-by-person and reconciles reporting components', () => {
    const people = [
      { personId: 'a', taxableNonInvestmentIncome: 130_000 },
      { personId: 'b', taxableNonInvestmentIncome: 40_000 },
    ] as const
    const result = settle({
      people,
      relationshipStatus: 'couple',
      income: { a: 5_000, b: 5_000 },
      franking: { a: 500, b: 500 },
      deduction: { a: 2_000, b: 2_000 },
    })

    expect(Object.keys(result.state.byPerson)).toEqual(['a', 'b'])
    expect(result.investmentIncomeTaxNominal).toBeCloseTo(
      result.investmentIncomeTaxByPersonNominal.a! +
        result.investmentIncomeTaxByPersonNominal.b!,
      10,
    )
    expect(
      result.investmentIncomeTaxNominal -
        result.deductibleInterestTaxBenefitNominal,
    ).toBeCloseTo(result.netOrdinaryStrategyTaxNominal, 10)
    expect(result.netOrdinaryStrategyTaxNominal).toBeCloseTo(
      result.netOrdinaryStrategyTaxByPersonNominal.a! +
        result.netOrdinaryStrategyTaxByPersonNominal.b!,
      10,
    )
  })
})
