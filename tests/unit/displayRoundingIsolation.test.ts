import { describe, expect, it } from 'vitest'

import { calculateFirePlan } from '../../src/engine'
import { buildSecondaryFireResultView } from '../../src/features/calculator/fireResultView'
import {
  formatDetailMoney,
  formatHeadlineMoney,
  formatMoney,
  formatSignedDetailMoney,
  roundHeadlineAmount,
} from '../../src/features/displayMoney'
import { calculateDebtRecyclingScenarioMatrix } from '../../src/model/debtRecyclingScenarioMatrix'
import type { DebtRecyclingComparisonInput } from '../../src/types/debtRecycling'
import { firePlanInputs } from '../helpers/firePlanInputs'

describe('display rounding stays out of calculations (MODEL §22.41 and §29.30)', () => {
  it('leaves FIRE inputs, results and repeated calculations unchanged', () => {
    const inputs = firePlanInputs()
    inputs.nonSuper.balance = 500_000
    inputs.assumptions.targetEndingBalanceReal = 123_456.78
    inputs.assumptions.retirementCashReserveMonths = 3
    inputs.expenses = [{ id: 'living', name: 'Living costs', annualAmount: 24_567.89 }]
    const originalInputs = structuredClone(inputs)
    const result = calculateFirePlan(inputs)
    const originalResult = structuredClone(result)

    const view = buildSecondaryFireResultView(result)!
    const rawTotal = result.capitalRequirementAtFire!.totalRequiredAccessibleCapitalAtFireReal
    expect(rawTotal % 10_000).not.toBe(0)
    expect(view.totalRequiredAtFire).not.toBe(rawTotal)
    expect(view.totalRequiredAtFire).toBe(roundHeadlineAmount(rawTotal))
    expect.assert(view.totalRequiredAtFire !== null)
    expect(formatMoney(view.totalRequiredAtFire)).toBe(formatHeadlineMoney(rawTotal))
    formatHeadlineMoney(result.fireNumberTodayReal!)
    view.rows.forEach(({ value }) => formatMoney(value))

    const sequence = result.sequenceOfReturns!
    const detailAmounts = [
      view.emergencyFund,
      view.estimatedDebtRecyclingTaxBenefit,
      view.superFundingSurplus,
      view.endingBalance,
      ...view.superAccess.map(({ balance }) => balance),
      ...view.assets.flatMap(({ accessible, nonSuper, cashReserves, retirementReserve, emergencyFund, excessOffset }) =>
        [accessible, nonSuper, cashReserves, retirementReserve, emergencyFund, excessOffset]),
      ...view.funding.flatMap(({ householdSpending, livingExpenses, mortgage, portfolioFunding }) =>
        [householdSpending, livingExpenses, mortgage, portfolioFunding]),
      sequence.openingRetirementCashReserveAtFireReal,
      ...sequence.scenarios.flatMap((scenario) => [
        scenario.retirementCashUsedReal,
        scenario.minimumAccessibleAssetsReal,
        scenario.unfundedSpendingReal,
        scenario.projectedEndingAssetsReal,
      ]),
      result.targetEndingBalanceReal,
    ]
    detailAmounts.filter((value) => value !== null).forEach(formatDetailMoney)

    expect(inputs).toEqual(originalInputs)
    expect(result).toEqual(originalResult)
    expect(calculateFirePlan(inputs)).toEqual(result)
  })

  it('leaves Debt Recycling inputs, results and repeated comparisons unchanged', () => {
    const input: DebtRecyclingComparisonInput = {
      asOfDate: '2026-07-01',
      relationshipStatus: 'single',
      mortgage: {
        id: 'mortgage-1',
        name: 'Home loan',
        type: 'mortgage',
        currentPrincipalBalance: 100_000,
        scheduledMonthlyRepaymentExcludingFees: 10_000,
        annualInterestRate: 0.06,
        annualFees: 0,
        repaymentType: 'principalAndInterest',
        currentOffsetBalance: 0,
        minimumRingfencedOffsetBalance: 0,
        prioritiseOffsetDuringAccumulation: false,
        mortgageAtRetirement: 'continue_repayments',
      },
      monthlyExcessCash: 10_000,
      people: [{ personId: 'a', taxableNonInvestmentIncome: 180_000 }],
      ownership: { type: 'person', personId: 'a' },
      debtRecyclingOwnership: { type: 'person', personId: 'a' },
      recyclingTrancheStrategy: { type: 'fixed', trancheNominal: 25_000 },
      assumptions: {
        nonSuperNominalReturnAfterFeesBeforeTax: 0.08,
        incomeReturnShare: 0.4,
        frankingCreditRate: 0.3,
        inflation: 0.025,
      },
    }
    const originalInput = structuredClone(input)
    const result = calculateDebtRecyclingScenarioMatrix(input)
    const originalResult = structuredClone(result)

    const { offset, directInvest, debtRecycle } = result.selected
    const wealth = [offset, directInvest, debtRecycle].map((scenario) => scenario.afterTaxStrategyWealthReal)
    expect(wealth.some((value) => value !== roundHeadlineAmount(value))).toBe(true)
    wealth.forEach(formatHeadlineMoney)
    const directCase = result.directInvest.cases[0]!
    const recyclingCase = result.debtRecycle.cases.find(({ trancheStrategy }) =>
      trancheStrategy.type === 'fixed' && trancheStrategy.trancheNominal === 25_000)!
    formatSignedDetailMoney(directCase.afterTaxWealthDifferenceVsOffsetReal)
    formatSignedDetailMoney(recyclingCase.afterTaxWealthDifferenceVsOffsetReal)
    const detailAmounts = [
      debtRecycle.investmentMarketValueReal,
      debtRecycle.totalRecycledReal,
      debtRecycle.cumulativeDeductibleInterestReal,
      debtRecycle.cumulativeDeductibleInterestTaxBenefitReal,
      debtRecycle.terminalEmbeddedCgtTaxReal,
      ...result.selectedWealthSeries.flatMap(({ snapshots }) => snapshots.map(({ afterTaxWealthReal }) => afterTaxWealthReal)),
      ...result.debtRecycle.trancheComparisons.flatMap(({ entries }) => entries.map(({ afterTaxStrategyWealthReal }) => afterTaxStrategyWealthReal)),
    ]
    detailAmounts.forEach(formatDetailMoney)

    expect(input).toEqual(originalInput)
    expect(result).toEqual(originalResult)
    expect(calculateDebtRecyclingScenarioMatrix(input)).toEqual(result)
  })
})
