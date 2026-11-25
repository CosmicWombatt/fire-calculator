import { describe, expect, it } from 'vitest'

import { calculateMortgageRepaymentForTerm } from '../../src/model/debt'
import {
  calculateBaselineMortgagePayoff,
  calculateDebtRecyclingBaselineComparison,
  debitDebtRecycleStrategyCash,
  simulateBaselineScenario,
  simulateDebtRecycleScenario,
} from '../../src/model/debtRecyclingComparison'
import type { DebtRecyclingComparisonInput } from '../../src/types/debtRecycling'
import type { MortgageInput } from '../../src/types/inputs'
import { medicareRules2026_27 } from '../../src/rules/medicare/2026-27'
import { residentIncomeTaxRules2026_27 } from '../../src/rules/tax/2026-27'
import { calculateResidentIncomeTax } from '../../src/tax/calculateIncomeTax'
import { calculateIndividualMedicareLevy } from '../../src/tax/calculateMedicareLevy'
import { ruleRepositoryForTest } from '../helpers/ruleRepositoryForTest'

function mortgage(overrides: Partial<MortgageInput> = {}): MortgageInput {
  return {
    id: 'mortgage-1',
    name: 'Home loan',
    type: 'mortgage',
    currentPrincipalBalance: 300,
    scheduledMonthlyRepaymentExcludingFees: 102,
    annualInterestRate: 0.12,
    annualFees: 0,
    repaymentType: 'principalAndInterest',
    currentOffsetBalance: 0,
    minimumRingfencedOffsetBalance: 0,
    prioritiseOffsetDuringAccumulation: overrides.mortgageAtRetirement === 'pay_off',
    mortgageAtRetirement: 'continue_repayments',
    ...overrides,
  }
}

function input(
  overrides: Partial<DebtRecyclingComparisonInput> = {},
): DebtRecyclingComparisonInput {
  return {
    asOfDate: '2026-07-01',
    relationshipStatus: 'single',
    mortgage: mortgage(),
    monthlyExcessCash: 100,
    people: [{ personId: 'a', taxableNonInvestmentIncome: 200_000 }],
    ownership: { type: 'person', personId: 'a' },
    debtRecyclingOwnership: { type: 'person', personId: 'a' },
    recyclingTrancheStrategy: { type: 'fixed', trancheNominal: 25_000 },
    assumptions: {
      nonSuperNominalReturnAfterFeesBeforeTax: 0,
      incomeReturnShare: 0,
      frankingCreditRate: 0,
      inflation: 0,
    },
    ...overrides,
  }
}

describe('standalone couple tax when the partner has no holding (§16)', () => {
  function coupleWithOffset(loan: number, offset: number) {
    return input({
      relationshipStatus: 'couple',
      mortgage: mortgage({
        currentPrincipalBalance: loan,
        scheduledMonthlyRepaymentExcludingFees: loan,
        annualInterestRate: 0,
        currentOffsetBalance: offset,
      }),
      monthlyExcessCash: 0,
      people: [
        { personId: 'a', taxableNonInvestmentIncome: 10_000 },
        { personId: 'b', taxableNonInvestmentIncome: 30_000 },
      ],
      assumptions: {
        nonSuperNominalReturnAfterFeesBeforeTax: 1.01 ** 12 - 1,
        incomeReturnShare: 1,
        frankingCreditRate: 0,
        inflation: 0,
      },
    })
  }

  it.each(['direct_invest', 'offset'] as const)(
    'pays the partner’s Medicare levy from direct holdings in %s',
    (strategy) => {
      const result = simulateBaselineScenario(
        coupleWithOffset(10_000, 800_000), strategy, '2026-08-01', 1, {},
      )

      expect(result.cumulativeInvestmentCashIncomeNominal).toBeCloseTo(8_000, 8)
      expect(result.cumulativeInvestmentIncomeTaxNominal).toBeCloseTo(47.625, 8)
      expect(result.investmentMarketValueNominal).toBeCloseTo(807_952.375, 8)
      expect(result.aggregateInvestmentCostBaseNominal).toBeCloseTo(807_952.375, 8)
    },
  )

  it('pays negative Debt recycle strategy cash from direct holdings', () => {
    const result = simulateDebtRecycleScenario(
      coupleWithOffset(1_000, 801_000), '2026-08-01', 1, {},
    )

    expect(result.remainingRecyclingPoolNominal).toBe(0)
    expect(result.cumulativeInvestmentCashIncomeNominal).toBeCloseTo(8_010, 8)
    expect(result.cumulativeInvestmentIncomeTaxNominal).toBeCloseTo(48.239950010, 9)
    const recycled = result.strategyTaxCheckpoints[0]!.debtRecycledInvestmentMarketValueNominal
    expect(recycled).toBe(1_000)
    expect(result.investmentMarketValueNominal - recycled).toBeCloseTo(807_961.760050, 6)
    expect(result.aggregateInvestmentCostBaseNominal - recycled).toBeCloseTo(807_961.760050, 6)
    expect(result.investmentMarketValueNominal).toBeCloseTo(808_961.760050, 6)
    expect(result.cumulativeRealisedCgtTaxNominal).toBe(0)
  })
})

describe('debitDebtRecycleStrategyCash (§16)', () => {
  function holding(marketValue: number) {
    return { a: { marketValueNominal: marketValue, aggregateCostBaseNominal: marketValue } }
  }

  it('uses the pool first and leaves holdings intact when the pool covers the debit', () => {
    const direct = holding(1_000)
    const recycled = [holding(60), holding(40)]

    expect(debitDebtRecycleStrategyCash(38.24, 100, direct, recycled)).toEqual({
      recyclingPool: 61.76,
      directInvestments: direct,
      recycledHoldings: recycled,
    })
  })

  it('takes the remainder from direct holdings after exhausting the pool', () => {
    expect(debitDebtRecycleStrategyCash(38.24, 30, holding(1_000), [])).toEqual({
      recyclingPool: 0,
      directInvestments: holding(991.76),
      recycledHoldings: [],
    })
  })

  it('shares the remaining debit across aggregate and Stepped holdings by market value', () => {
    expect(debitDebtRecycleStrategyCash(25, 0, holding(5), [
      holding(60), holding(40),
    ])).toEqual({
      recyclingPool: 0,
      directInvestments: holding(0),
      recycledHoldings: [holding(48), holding(32)],
    })
  })

  it('shares the direct debit between joint owners by market value', () => {
    expect(debitDebtRecycleStrategyCash(40, 0, {
      ...holding(300),
      b: { marketValueNominal: 100, aggregateCostBaseNominal: 100 },
    }, []).directInvestments).toEqual({
      ...holding(270),
      b: { marketValueNominal: 90, aggregateCostBaseNominal: 90 },
    })
  })

  it('throws a RangeError when the pool and holdings cannot cover the debit', () => {
    expect(() => debitDebtRecycleStrategyCash(20, 1, holding(5), [
      holding(6), holding(7),
    ])).toThrow(RangeError)
  })

  it('reduces unequal cost bases by the same amounts as market value', () => {
    const direct = { a: { marketValueNominal: 100, aggregateCostBaseNominal: 80 } }
    const result = debitDebtRecycleStrategyCash(25, 0, direct, [])

    expect(result.directInvestments).toEqual({
      a: { marketValueNominal: 75, aggregateCostBaseNominal: 55 },
    })
    expect(direct).toEqual({
      a: { marketValueNominal: 100, aggregateCostBaseNominal: 80 },
    })
  })

  it('can exhaust joint recycled holdings exactly, including an empty holding', () => {
    expect(debitDebtRecycleStrategyCash(100, 0, holding(0), [
      holding(0),
      {
        ...holding(7),
        b: { marketValueNominal: 93, aggregateCostBaseNominal: 93 },
      },
    ])).toEqual({
      recyclingPool: 0,
      directInvestments: holding(0),
      recycledHoldings: [
        holding(0),
        { ...holding(0), b: { marketValueNominal: 0, aggregateCostBaseNominal: 0 } },
      ],
    })
  })
})

describe('baseline comparison horizon', () => {
  it('derives payoff using no offset benefit', () => {
    // With no offset the worked closing balances are 201, 101.01, 0.0201, 0.
    // The entered $10,000 offset is deliberately ignored for this horizon.
    const result = calculateBaselineMortgagePayoff(
      mortgage({ currentOffsetBalance: 10_000 }),
      '2026-07-01',
    )

    expect(result.monthsUntilPayoff).toBe(4)
    expect(result.baselinePayoffDate).toBe('2026-10-01')
    expect(result.comparisonMonths).toBe(12)
    expect(result.comparisonDate).toBe('2027-07-01')
  })

  it('rounds a six-month remainder up and simulates six post-payoff months', () => {
    const result = calculateBaselineMortgagePayoff(
      mortgage({
        currentPrincipalBalance: 1_800,
        scheduledMonthlyRepaymentExcludingFees: 100,
        annualInterestRate: 0,
      }),
      '2026-07-31',
    )

    expect(result.monthsUntilPayoff).toBe(18)
    expect(result.baselinePayoffDate).toBe('2028-01-01')
    expect(result.comparisonMonths).toBe(24)
    expect(result.comparisonDate).toBe('2028-08-01')
  })

  it('does not add a year when payoff is exactly 30 years', () => {
    const result = calculateBaselineMortgagePayoff(
      mortgage({
        currentPrincipalBalance: 360_000,
        scheduledMonthlyRepaymentExcludingFees: 1_000,
        annualInterestRate: 0,
      }),
      '2026-07-31',
    )

    expect(result.monthsUntilPayoff).toBe(360)
    expect(result.comparisonMonths).toBe(360)
    expect(result.comparisonDate).toBe('2056-08-01')
  })

  it('keeps an exact 12-month payoff on its anniversary despite residue (§6.2)', () => {
    const result = calculateBaselineMortgagePayoff(
      mortgage({
        currentPrincipalBalance: 10_513.80,
        scheduledMonthlyRepaymentExcludingFees: 876.15,
        annualInterestRate: 0,
      }),
      '2026-07-01',
    )

    expect(result.monthsUntilPayoff).toBe(12)
    expect(result.comparisonMonths).toBe(12)
  })

  it.each([0, ...Array.from({ length: 13 }, (_, step) => (500 + 25 * step) / 10_000)])(
    'preserves the 300-month payoff at annual rate %s (UI_DESIGN §3A)',
    (annualInterestRate) => {
      const currentPrincipalBalance = 600_000
      const repayment = calculateMortgageRepaymentForTerm(
        currentPrincipalBalance,
        annualInterestRate,
        300,
      )
      const result = calculateBaselineMortgagePayoff(
        mortgage({
          currentPrincipalBalance,
          annualInterestRate,
          scheduledMonthlyRepaymentExcludingFees: repayment,
        }),
        '2026-07-01',
      )

      expect(result.monthsUntilPayoff).toBe(300)
    },
  )

  it('rounds a 20-year-and-one-month payoff to year 21', () => {
    const result = calculateBaselineMortgagePayoff(
      mortgage({
        currentPrincipalBalance: 241_000,
        scheduledMonthlyRepaymentExcludingFees: 1_000,
        annualInterestRate: 0,
      }),
      '2026-07-31',
    )

    expect(result.monthsUntilPayoff).toBe(241)
    expect(result.comparisonMonths).toBe(252)
    expect(result.comparisonDate).toBe('2047-08-01')
  })

  it('rejects a repayment that cannot amortise the baseline mortgage', () => {
    expect(() =>
      calculateBaselineMortgagePayoff(
        mortgage({ scheduledMonthlyRepaymentExcludingFees: 3 }),
        '2026-07-01',
      ),
    ).toThrow('scheduled monthly repayment does not amortise the mortgage')
  })

  it.each([
    { principal: 500_000, rate: 0.06, repayment: 2_500 },
    { principal: 1e15, rate: 0, repayment: 0.01 },
  ])('rejects a stalled stored principal of $principal promptly (§27)', ({ principal, rate, repayment }) => {
    const started = performance.now()
    expect(() =>
      calculateBaselineMortgagePayoff(
        mortgage({
          currentPrincipalBalance: principal,
          annualInterestRate: rate,
          scheduledMonthlyRepaymentExcludingFees: repayment,
        }),
        '2026-07-01',
      ),
    ).toThrow('scheduled monthly repayment does not amortise the mortgage')
    expect(performance.now() - started).toBeLessThan(500)
  })

  it('allows payoff in month 1,200 and rejects payoff in month 1,201 (§27)', () => {
    const payoff = (currentPrincipalBalance: number) => calculateBaselineMortgagePayoff(
      mortgage({
        currentPrincipalBalance,
        annualInterestRate: 0,
        scheduledMonthlyRepaymentExcludingFees: 1,
      }),
      '2026-07-01',
    )

    expect(payoff(1_200).monthsUntilPayoff).toBe(1_200)
    expect(() => payoff(1_201)).toThrow('scheduled monthly repayment does not amortise the mortgage')
  })
})

describe('offset and direct-invest baseline comparison', () => {
  it.each(['tax', 'medicare'] as const)('reports a %s rule gap at the transaction date', (ruleKind) => {
    const rules = ruleRepositoryForTest({ [ruleKind]: [] })

    expect(() => calculateDebtRecyclingBaselineComparison(input(), rules))
      .toThrow(expect.objectContaining({
        ruleKind,
        transactionDate: '2026-07-31',
        message: `No ${ruleKind} rule coverage for 2026-07-31`,
      }))
  })

  it('records payoff at the shared horizon when only rounding residue remains (§6.2, §23.1)', () => {
    const result = calculateDebtRecyclingBaselineComparison(input({
      mortgage: mortgage({
        currentPrincipalBalance: 10_513.80,
        scheduledMonthlyRepaymentExcludingFees: 876.15,
        annualInterestRate: 0,
      }),
      monthlyExcessCash: 0,
    }))

    expect(result.comparisonDate).toBe('2027-07-01')
    for (const scenario of [result.offset, result.directInvest, result.debtRecycle]) {
      expect(scenario.mortgagePayoffDate).toBe('2027-06-01')
      expect(scenario.mortgageDebtNominal).toBe(0)
    }
  })

  it('uses balance-dependent progressive tax when investment income crosses a threshold', () => {
    const scenario = (openingInvestment: number) =>
      calculateDebtRecyclingBaselineComparison(input({
        mortgage: mortgage({
          currentPrincipalBalance: 1,
          scheduledMonthlyRepaymentExcludingFees: 1,
          annualInterestRate: 0,
          currentOffsetBalance: openingInvestment,
        }),
        monthlyExcessCash: 0,
        people: [{ personId: 'a', taxableNonInvestmentIncome: 130_000 }],
        assumptions: {
          nonSuperNominalReturnAfterFeesBeforeTax: 1.01 ** 12 - 1,
          incomeReturnShare: 1,
          frankingCreditRate: 0,
          inflation: 0,
        },
      })).directInvest
    const annualTax = (income: number) =>
      calculateResidentIncomeTax(income, residentIncomeTaxRules2026_27, {
        netLabourIncome: 130_000,
        medicareLevy: calculateIndividualMedicareLevy(
          income,
          medicareRules2026_27,
        ),
      }).totalTax
    const baselineTax = annualTax(130_000)
    const small = scenario(100_000)
    const large = scenario(1_000_000)

    expect(small.cumulativeInvestmentIncomeTaxNominal).toBeCloseTo(
      annualTax(130_000 + small.cumulativeInvestmentCashIncomeNominal) -
        baselineTax,
      10,
    )
    expect(large.cumulativeInvestmentIncomeTaxNominal).toBeCloseTo(
      annualTax(130_000 + large.cumulativeInvestmentCashIncomeNominal) -
        baselineTax,
      10,
    )
    expect(
      large.cumulativeInvestmentIncomeTaxNominal /
        large.cumulativeInvestmentCashIncomeNominal,
    ).toBeGreaterThan(
      small.cumulativeInvestmentIncomeTaxNominal /
        small.cumulativeInvestmentCashIncomeNominal,
    )
  })

  it('uses one fixed horizon and continues after an early offset payoff', () => {
    const result = calculateDebtRecyclingBaselineComparison(input())

    expect(result.baselineMortgagePayoffDate).toBe('2026-10-01')
    expect(result.comparisonDate).toBe('2027-07-01')
    expect(result.offset.comparisonDate).toBe(result.comparisonDate)
    expect(result.directInvest.comparisonDate).toBe(result.comparisonDate)
    expect(result.offset.monthsSimulated).toBe(12)
    expect(result.directInvest.monthsSimulated).toBe(12)
    expect(result.offset.mortgagePayoffDate).toBe('2026-09-01')
    expect(result.directInvest.mortgagePayoffDate).toBe('2026-10-01')
  })

  it('continues all scenarios through the rounded horizon using post-payoff cash rules', () => {
    const scenario = input({
      asOfDate: '2026-07-31',
      mortgage: mortgage({
        currentPrincipalBalance: 1_800,
        scheduledMonthlyRepaymentExcludingFees: 100,
        annualInterestRate: 0,
      }),
      monthlyExcessCash: 25,
    })
    const result = calculateDebtRecyclingBaselineComparison(scenario)

    expect(result.comparisonDate).toBe('2028-08-01')
    for (const strategy of [
      result.offset,
      result.directInvest,
      result.debtRecycle,
    ]) {
      expect(strategy.monthsSimulated).toBe(24)
      expect(strategy.mortgagePayoffDate).toBe('2028-01-01')
      expect(strategy.totalExternalExcessCashNominal).toBe(25 * 24)
      expect(strategy.totalInvestmentContributionsNominal).toBe(25 * 24 + 100 * 6)
    }
  })

  it('returns annual-boundary chart points ending at terminal wealth', () => {
    const result = calculateDebtRecyclingBaselineComparison(input())

    for (const strategy of [
      result.offset,
      result.directInvest,
      result.debtRecycle,
    ]) {
      expect(strategy.wealthSnapshots.map((snapshot) => snapshot.date)).toEqual([
        '2026-07-01',
        '2027-07-01',
      ])
      expect(strategy.wealthSnapshots.at(-1)!.afterTaxWealthNominal).toBe(
        strategy.afterTaxStrategyWealthNominal,
      )
      expect(strategy.wealthSnapshots.at(-1)!.afterTaxWealthReal).toBe(
        strategy.afterTaxStrategyWealthReal,
      )
    }
  })

  it('caps offset cash at useful debt and invests released and post-payoff cash', () => {
    const result = calculateDebtRecyclingBaselineComparison(input()).offset

    // Cash above the falling loan balance is released after each repayment.
    // After payoff the former repayment and monthly excess cash continue to
    // Direct-owner investments through the annual comparison boundary.
    expect(result.cashOffsetNominal).toBe(0)
    expect(result.investmentMarketValueNominal).toBe(2_122)
    expect(result.aggregateInvestmentCostBaseNominal).toBe(2_122)
    expect(result.totalInvestmentContributionsNominal).toBe(2_122)
    expect(result.mortgageDebtNominal).toBe(0)
    expect(result.afterTaxStrategyWealthNominal).toBe(2_122)
  })

  it('invests monthly excess cash directly while the mortgage remains', () => {
    const result =
      calculateDebtRecyclingBaselineComparison(input()).directInvest

    expect(result.cashOffsetNominal).toBe(0)
    // The final scheduled payment is $102 but only $0.020301 is required.
    // Four $100 contributions plus the $101.979699 unused payment are invested,
    // followed by eight months of $202 post-payoff contributions.
    expect(result.investmentMarketValueNominal).toBe(2_117.979699)
    expect(result.aggregateInvestmentCostBaseNominal).toBe(2_117.979699)
    expect(result.totalInvestmentContributionsNominal).toBe(2_117.979699)
    expect(result.afterTaxStrategyWealthNominal).toBe(2_117.979699)
  })

  it('invests opening allocatable offset cash immediately without double counting it', () => {
    const result = calculateDebtRecyclingBaselineComparison(
      input({ mortgage: mortgage({ currentOffsetBalance: 50 }) }),
    )

    expect(result.directInvest.cashOffsetNominal).toBe(0)
    expect(result.directInvest.investmentMarketValueNominal).toBe(2_167.979699)
    expect(result.directInvest.afterTaxStrategyWealthNominal).toBe(2_167.979699)
  })

  it('invests opening offset cash above debt with first-month exposure', () => {
    const result = calculateDebtRecyclingBaselineComparison(input({
      mortgage: mortgage({
        currentPrincipalBalance: 100,
        scheduledMonthlyRepaymentExcludingFees: 100,
        annualInterestRate: 0,
        currentOffsetBalance: 100,
      }),
      monthlyExcessCash: 0,
      assumptions: {
        nonSuperNominalReturnAfterFeesBeforeTax: 1.01 ** 12 - 1,
        incomeReturnShare: 0,
        frankingCreditRate: 0,
        inflation: 0,
      },
    }))

    expect(result.offset.cashOffsetNominal).toBe(0)
    const expected = 100 * Array.from(
      { length: 12 },
      (_, index) => 1.01 ** (index + 1),
    ).reduce((sum, value) => sum + value, 0)
    expect(result.offset.investmentMarketValueNominal).toBeCloseTo(expected, 10)
    expect(result.directInvest.cashOffsetNominal).toBe(0)
    expect(result.directInvest.investmentMarketValueNominal).toBeCloseTo(expected, 10)
  })

  it('caps an opening offset and invests only the excess immediately', () => {
    const result = calculateDebtRecyclingBaselineComparison(input({
      mortgage: mortgage({
        currentPrincipalBalance: 500,
        scheduledMonthlyRepaymentExcludingFees: 500,
        annualInterestRate: 0,
        currentOffsetBalance: 700,
      }),
      monthlyExcessCash: 0,
      assumptions: {
        ...input().assumptions,
        nonSuperNominalReturnAfterFeesBeforeTax: 1.01 ** 12 - 1,
      },
    })).offset

    expect(result.wealthSnapshots[0]).toMatchObject({
      cashOffsetNominal: 500,
      investmentMarketValueNominal: 200,
      mortgageDebtNominal: 500,
      afterTaxWealthNominal: 200,
    })
    expect(result.cashOffsetNominal).toBe(0)
    const expected =
      200 * 1.01 ** 12 +
      500 * Array.from(
        { length: 12 },
        (_, index) => 1.01 ** (index + 1),
      ).reduce((sum, value) => sum + value, 0)
    expect(result.investmentMarketValueNominal).toBeCloseTo(expected, 10)
  })

  it('invests P&I releases and future cash once the loan is fully offset', () => {
    const result = calculateDebtRecyclingBaselineComparison(input({
      mortgage: mortgage({
        currentPrincipalBalance: 500,
        scheduledMonthlyRepaymentExcludingFees: 10,
        annualInterestRate: 0,
        currentOffsetBalance: 500,
      }),
      monthlyExcessCash: 50,
    })).offset

    expect(result.wealthSnapshots[0]).toMatchObject({
      cashOffsetNominal: 500,
      investmentMarketValueNominal: 0,
      mortgageDebtNominal: 500,
      afterTaxWealthNominal: 0,
    })
    expect(result.cashOffsetNominal).toBe(0)
    expect(result.investmentMarketValueNominal).toBe(3_600)
    expect(result.totalInvestmentContributionsNominal).toBe(3_600)
    expect(result.afterTaxStrategyWealthNominal).toBe(3_600)
  })

  it('uses Direct investment ownership for Offset cash released above the cap', () => {
    const common = input({
      relationshipStatus: 'couple',
      mortgage: mortgage({
        currentPrincipalBalance: 500,
        scheduledMonthlyRepaymentExcludingFees: 10,
        annualInterestRate: 0,
        currentOffsetBalance: 700,
      }),
      monthlyExcessCash: 0,
      people: [
        { personId: 'a', taxableNonInvestmentIncome: 0 },
        { personId: 'b', taxableNonInvestmentIncome: 200_000 },
      ],
      assumptions: {
        ...input().assumptions,
        nonSuperNominalReturnAfterFeesBeforeTax: 0.12,
        incomeReturnShare: 1,
      },
    })
    const lowTaxOwner = calculateDebtRecyclingBaselineComparison({
      ...common,
      ownership: { type: 'person', personId: 'a' },
    }).offset
    const highTaxOwner = calculateDebtRecyclingBaselineComparison({
      ...common,
      ownership: { type: 'person', personId: 'b' },
    }).offset

    expect(lowTaxOwner.afterTaxStrategyWealthNominal).toBeGreaterThan(
      highTaxOwner.afterTaxStrategyWealthNominal,
    )
  })

  it('gives both strategies the same external monthly excess cash', () => {
    const result = calculateDebtRecyclingBaselineComparison(input())

    expect(result.offset.totalExternalExcessCashNominal).toBe(1_200)
    expect(result.directInvest.totalExternalExcessCashNominal).toBe(1_200)
  })

  it('reconciles after-tax wealth exactly to returned components', () => {
    const result = calculateDebtRecyclingBaselineComparison(input())

    for (const scenario of [result.offset, result.directInvest]) {
      expect(scenario.afterTaxStrategyWealthNominal).toBe(
        scenario.cashOffsetNominal +
          scenario.investmentMarketValueNominal -
          scenario.mortgageDebtNominal -
          scenario.terminalEmbeddedCgtTaxNominal,
      )
    }
  })

  it("converts nominal wealth to today's dollars with the shared convention", () => {
    const result = calculateDebtRecyclingBaselineComparison(
      input({ assumptions: { ...input().assumptions, inflation: 0.12 } }),
    ).offset

    // The rounded comparison horizon contains one complete year.
    expect(result.afterTaxStrategyWealthReal).toBeCloseTo(
      result.afterTaxStrategyWealthNominal / 1.12,
      12,
    )
    expect(result.afterTaxStrategyWealthReal).not.toBe(
      result.afterTaxStrategyWealthNominal,
    )
  })

  it('preserves a clamped final repayment for Offset, Direct and Debt Recycle', () => {
    const scenario = input({
      mortgage: mortgage({
        currentPrincipalBalance: 100,
        scheduledMonthlyRepaymentExcludingFees: 200,
        annualInterestRate: 0,
      }),
      monthlyExcessCash: 0,
    })
    const result = calculateDebtRecyclingBaselineComparison(scenario)

    expect(result.offset.monthsSimulated).toBe(12)
    expect(result.offset.investmentMarketValueNominal).toBe(2_300)
    expect(result.directInvest.investmentMarketValueNominal).toBe(2_300)
    expect(result.debtRecycle.investmentMarketValueNominal).toBe(2_300)
    expect(result.offset.afterTaxStrategyWealthNominal).toBe(2_300)
    expect(result.directInvest.afterTaxStrategyWealthNominal).toBe(2_300)
    expect(result.debtRecycle.afterTaxStrategyWealthNominal).toBe(2_300)
  })

  it('uses the as-of calendar month for terminal real values', () => {
    const assumptions = { ...input().assumptions, inflation: 0.12 }
    const firstDay = calculateDebtRecyclingBaselineComparison(
      input({ asOfDate: '2026-07-01', assumptions }),
    ).directInvest
    const oneMonth = calculateDebtRecyclingBaselineComparison(input({
      mortgage: mortgage({
        currentPrincipalBalance: 100,
        scheduledMonthlyRepaymentExcludingFees: 200,
        annualInterestRate: 0,
      }),
      monthlyExcessCash: 0,
      assumptions,
    })).directInvest

    expect(firstDay.monthsSimulated).toBe(12)
    expect(firstDay.afterTaxStrategyWealthReal).toBeCloseTo(
      firstDay.afterTaxStrategyWealthNominal / 1.12,
      12,
    )
    expect(firstDay.investmentMarketValueReal).toBeCloseTo(
      firstDay.investmentMarketValueNominal / 1.12,
      12,
    )
    expect(oneMonth.monthsSimulated).toBe(12)
    expect(oneMonth.investmentMarketValueReal).toBeCloseTo(
      oneMonth.investmentMarketValueNominal / 1.12,
      12,
    )
    expect(oneMonth.investmentMarketValueNominal).toBe(2_300)
  })

  it('deflates mid-month terminal wealth and chart snapshots by one additional calendar month', () => {
    const assumptions = { ...input().assumptions, inflation: 0.03 }
    const firstDay = calculateDebtRecyclingBaselineComparison(
      input({ asOfDate: '2026-09-01', assumptions }),
    )
    const midMonth = calculateDebtRecyclingBaselineComparison(
      input({ asOfDate: '2026-08-18', assumptions }),
    )
    const extraMonthFactor = 1.03 ** (-1 / 12)

    expect(firstDay.comparisonDate).toBe('2027-09-01')
    expect(midMonth.comparisonDate).toBe(firstDay.comparisonDate)
    for (const strategy of ['offset', 'directInvest', 'debtRecycle'] as const) {
      const first = firstDay[strategy]
      const mid = midMonth[strategy]
      expect(first.wealthSnapshots.map(({ date }) => date)).toEqual([
        '2026-09-01',
        '2027-09-01',
      ])
      expect(mid.afterTaxStrategyWealthNominal).toBe(first.afterTaxStrategyWealthNominal)
      expect(mid.afterTaxStrategyWealthReal).toBeCloseTo(
        first.afterTaxStrategyWealthReal * extraMonthFactor,
        10,
      )
      expect(mid.wealthSnapshots).toHaveLength(first.wealthSnapshots.length)
      for (const [index, snapshot] of first.wealthSnapshots.entries()) {
        const midSnapshot = mid.wealthSnapshots[index]!
        expect(midSnapshot.date).toBe(snapshot.date)
        expect(midSnapshot.afterTaxWealthNominal).toBe(snapshot.afterTaxWealthNominal)
        expect(midSnapshot.afterTaxWealthReal).toBeCloseTo(
          snapshot.afterTaxWealthReal * extraMonthFactor,
          10,
        )
      }
    }
  })

  it('deflates terminal wealth by 13 calendar months for a July mid-month as-of date', () => {
    const result = calculateDebtRecyclingBaselineComparison(input({
      asOfDate: '2026-07-15',
      assumptions: { ...input().assumptions, inflation: 0.12 },
    })).directInvest
    const extraMonthFactor = 1.12 ** (-1 / 12)

    expect(result.monthsSimulated).toBe(12)
    expect(result.comparisonDate).toBe('2027-08-01')
    expect(result.afterTaxStrategyWealthReal).toBeCloseTo(
      (result.afterTaxStrategyWealthNominal / 1.12) * extraMonthFactor,
      12,
    )
    expect(result.investmentMarketValueReal).toBeCloseTo(
      (result.investmentMarketValueNominal / 1.12) * extraMonthFactor,
      12,
    )
  })
})

describe('buy-and-hold investment treatment', () => {
  const positiveGrowthInput = input({
    asOfDate: '2026-07-01',
    mortgage: mortgage({
      currentPrincipalBalance: 2_000,
      scheduledMonthlyRepaymentExcludingFees: 100,
    }),
    assumptions: {
      nonSuperNominalReturnAfterFeesBeforeTax: 0.12,
      incomeReturnShare: 0,
      frankingCreditRate: 0,
      inflation: 0,
    },
  })

  it('buy and hold defers voluntary CGT but includes terminal embedded tax', () => {
    const result = calculateDebtRecyclingBaselineComparison(
      positiveGrowthInput,
    ).directInvest

    expect(result.cumulativeRealisedGainNominal).toBe(0)
    expect(result.cumulativeRealisedCgtTaxNominal).toBe(0)
    expect(result.terminalEmbeddedCgtTaxNominal).toBeGreaterThan(0)
  })

  it('uses zero employment income for embedded CGT regardless of entered salary', () => {
    const highSalary = calculateDebtRecyclingBaselineComparison({
      ...positiveGrowthInput,
      people: [{ personId: 'a', taxableNonInvestmentIncome: 200_000 }],
    }).directInvest
    const lowSalary = calculateDebtRecyclingBaselineComparison({
      ...positiveGrowthInput,
      people: [{ personId: 'a', taxableNonInvestmentIncome: 0 }],
    }).directInvest
    const projectedRealGain =
      highSalary.investmentMarketValueNominal -
      highSalary.aggregateInvestmentCostBaseNominal

    expect(highSalary.investmentMarketValueNominal).toBe(
      lowSalary.investmentMarketValueNominal,
    )
    expect(highSalary.aggregateInvestmentCostBaseNominal).toBe(
      lowSalary.aggregateInvestmentCostBaseNominal,
    )
    expect(highSalary.terminalEmbeddedCgtTaxNominal).toBeCloseTo(
      projectedRealGain * 0.3,
      10,
    )
    expect(highSalary.terminalEmbeddedCgtTaxNominal).toBeCloseTo(
      lowSalary.terminalEmbeddedCgtTaxNominal,
      12,
    )
  })

  it('taxes each half of a joint embedded gain in the zero-employment context', () => {
    const result = calculateDebtRecyclingBaselineComparison({
      ...positiveGrowthInput,
      relationshipStatus: 'couple',
      people: [
        { personId: 'a', taxableNonInvestmentIncome: 200_000 },
        { personId: 'b', taxableNonInvestmentIncome: 0 },
      ],
      ownership: {
        type: 'joint50',
        personAId: 'a',
        personBId: 'b',
      },
      debtRecyclingOwnership: {
        type: 'joint50',
        personAId: 'a',
        personBId: 'b',
      },
    }).directInvest
    const projectedRealGain =
      result.investmentMarketValueNominal -
      result.aggregateInvestmentCostBaseNominal

    expect(result.terminalEmbeddedCgtTaxNominal).toBeCloseTo(
      projectedRealGain * 0.3,
      10,
    )
  })

  it('keeps intermediate embedded CGT out of the next-month gross return base', () => {
    const onePercentMonthly = 1.01 ** 12 - 1
    const result = calculateDebtRecyclingBaselineComparison(input({
      mortgage: mortgage({
        currentPrincipalBalance: 2_400,
        scheduledMonthlyRepaymentExcludingFees: 100,
        annualInterestRate: 0,
        currentOffsetBalance: 1_000,
      }),
      monthlyExcessCash: 0,
      assumptions: {
        nonSuperNominalReturnAfterFeesBeforeTax: onePercentMonthly,
        incomeReturnShare: 0,
        frankingCreditRate: 0,
        inflation: 0,
      },
    })).directInvest
    const yearOne = result.wealthSnapshots[1]!
    const expectedYearOneGross = 1_000 * 1.01 ** 12

    expect(yearOne.investmentMarketValueNominal).toBeCloseTo(
      expectedYearOneGross,
      10,
    )
    expect(yearOne.aggregateInvestmentCostBaseNominal).toBe(1_000)
    expect(yearOne.embeddedCgtTaxNominal).toBeGreaterThan(0)
    expect(result.investmentMarketValueNominal).toBeCloseTo(
      expectedYearOneGross * 1.01 ** 12,
      10,
    )
    expect(result.investmentMarketValueNominal).not.toBeCloseTo(
      (expectedYearOneGross - yearOne.embeddedCgtTaxNominal!) * 1.01 ** 12,
      6,
    )
    expect(result.aggregateInvestmentCostBaseNominal).toBe(1_000)
  })

})


describe('standalone input validation', () => {
  it.each([
    ['couple', 1], ['couple', 3], ['single', 2],
  ] as const)('rejects a %s with %s people', (relationshipStatus, count) => {
    const model = input({
      relationshipStatus,
      people: Array.from({ length: count }, (_, index) => ({
        personId: index === 0 ? 'a' : String(index),
        taxableNonInvestmentIncome: 0,
      })),
    })
    expect(() => calculateDebtRecyclingBaselineComparison(model)).toThrow(/households require (one person|two people)/)
  })

  it.each([
    ['nonSuperNominalReturnAfterFeesBeforeTax', -1],
    ['incomeReturnShare', 1.01],
    ['incomeReturnShare', -0.01],
    ['frankingCreditRate', -0.01],
    ['frankingCreditRate', 1.01],
    ['inflation', -1],
  ] as const)('rejects %s of %s', (field, value) => {
    const model = input()
    model.assumptions[field] = value
    expect(() => calculateDebtRecyclingBaselineComparison(model, {
      resolveTax: () => { throw new Error('calculation started before validation') },
    })).toThrow(RangeError)
  })

  it.each(['cash', 'offset', 'income'] as const)('rejects negative %s', (field) => {
    const model = input()
    if (field === 'cash') model.monthlyExcessCash = -1
    if (field === 'offset') model.mortgage.currentOffsetBalance = -1
    if (field === 'income') model.people = [{ personId: 'a', taxableNonInvestmentIncome: -1 }]
    expect(() => calculateDebtRecyclingBaselineComparison(model)).toThrow(RangeError)
  })

  it('reports the first broken rule', () => {
    const model = input({ monthlyExcessCash: -1 })
    model.assumptions.incomeReturnShare = 1.01
    expect(() => calculateDebtRecyclingBaselineComparison(model)).toThrow('monthlyExcessCash')
  })
})
