import { describe, expect, it } from 'vitest'

import {
  debtRecyclingInputFromDraft,
  defaultDebtRecyclingDraft,
} from '../../src/features/debt-recycling/debtRecyclingDraft'
import { calculateDebtRecyclingBaselineComparison } from '../../src/model/debtRecyclingComparison'
import {
  buildDebtRecyclingYears,
  calculateDebtRecyclingScenarioMatrix,
  type DebtRecyclingYearRow,
} from '../../src/model/debtRecyclingScenarioMatrix'
import type { DebtRecyclingComparisonInput } from '../../src/types/debtRecycling'

function exampleInput(): DebtRecyclingComparisonInput {
  const submission = debtRecyclingInputFromDraft(defaultDebtRecyclingDraft, '2026-08-01')
  expect.assert(submission.valid)
  return submission.input
}

const zeroReturnAssumptions = {
  nonSuperNominalReturnAfterFeesBeforeTax: 0,
  incomeReturnShare: 0,
  frankingCreditRate: 0,
  inflation: 0,
}

function expectIdentity(row: DebtRecyclingYearRow) {
  const { flows, closing, openingAfterTaxWealth, inflationAdjustment } = row
  const change = closing.afterTaxWealth - openingAfterTaxWealth
  const explained = flows.cashPutIn + flows.investmentReturnBeforeTax +
    flows.investmentIncomeTax + flows.deductibleInterestTaxBenefit +
    flows.interestCharged + flows.realisedCgt + flows.changeInEmbeddedCgt +
    inflationAdjustment
  expect(Math.abs(change - explained), row.periodEnd).toBeLessThanOrEqual(0.01)
  expect(flows.interestCharged).toBeLessThanOrEqual(0)
  expect(flows.realisedCgt).toBeLessThanOrEqual(0)
  if (row.basis === 'future') expect(inflationAdjustment).toBe(0)
  expect(Math.abs(closing.afterTaxWealth - (
    closing.cashOffset + closing.investmentMarketValue - closing.privateDebt -
    closing.deductibleDebt - closing.embeddedCgt
  ))).toBeLessThanOrEqual(0.01)
}

describe('Debt Recycling yearly wealth (§26.23)', () => {
  it('pins the first Invest directly year with no interest, return or inflation', () => {
    const example = exampleInput()
    const input = {
      ...example,
      mortgage: { ...example.mortgage, annualInterestRate: 0 },
      assumptions: zeroReturnAssumptions,
    }
    const result = calculateDebtRecyclingScenarioMatrix(input)
    const series = result.selectedWealthSeries.find((item) => item.strategyId === 'direct_invest')!
    const future = buildDebtRecyclingYears(series, 'future')[0]!
    const today = buildDebtRecyclingYears(series, 'today')[0]!
    const cashPutIn = 12 * (
      input.monthlyExcessCash + input.mortgage.scheduledMonthlyRepaymentExcludingFees
    )

    expect(future.periodStart).toBe('2026-08-01')
    expect(future.periodEnd).toBe('2027-08-01')
    expect(future.flows).toEqual({
      cashPutIn,
      investmentReturnBeforeTax: 0,
      investmentIncomeTax: 0,
      deductibleInterestTaxBenefit: 0,
      interestCharged: 0,
      realisedCgt: 0,
      changeInEmbeddedCgt: 0,
      investmentPurchases: 12 * input.monthlyExcessCash,
      deductibleInterest: 0,
      frankingCredits: 0,
    })
    expect(future.inflationAdjustment).toBe(0)
    expect(future.openingAfterTaxWealth).toBe(
      input.mortgage.currentOffsetBalance - input.mortgage.currentPrincipalBalance,
    )
    expect(future.closing.afterTaxWealth - future.openingAfterTaxWealth).toBe(cashPutIn)
    expect(today).toEqual({ ...future, basis: 'today' })

    for (const item of result.selectedWealthSeries) {
      expect(buildDebtRecyclingYears(item, 'future')).toHaveLength(result.selected.offset.monthsSimulated / 12)
    }
    for (const family of [result.offset, result.directInvest, result.debtRecycle]) {
      for (const { result: scenario } of family.cases) {
        const selected = result.selectedWealthSeries.some((item) => item.snapshots === scenario.wealthSnapshots)
        if (!selected) expect(scenario.wealthSnapshots[1]).not.toHaveProperty('flowsNominal')
      }
    }
  })

  const cases = [
    {
      name: 'offset caps and releases cash, and direct investment receives a payoff remainder',
      input: (example: DebtRecyclingComparisonInput): DebtRecyclingComparisonInput => ({
        ...example,
        mortgage: {
          ...example.mortgage,
          currentPrincipalBalance: 22_500,
          scheduledMonthlyRepaymentExcludingFees: 1_000,
          currentOffsetBalance: 0,
          annualInterestRate: 0,
        },
        monthlyExcessCash: 1_000,
        assumptions: { ...zeroReturnAssumptions, inflation: 0.025 },
      }),
      assertFeatures: (result: ReturnType<typeof calculateDebtRecyclingBaselineComparison>) => {
        const series = { strategyId: 'offset', label: 'Offset', snapshots: result.offset.wealthSnapshots }
        const offset = buildDebtRecyclingYears(series, 'future')[0]!
        // The offset starts empty and no return is earned. It hits the cap in
        // month 12, releasing $500 before the repayment and $1,000 after it.
        expect(offset.closing.cashOffset).toBe(10_500)
        expect(offset.closing.privateDebt).toBe(10_500)
        expect(offset.flows.investmentPurchases).toBe(1_500)
        const real = buildDebtRecyclingYears(series, 'today')[0]!
        expect(real.flows.investmentPurchases).toBeCloseTo(1_500 / 1.025 ** (11 / 12), 8)
        expect(real.flows.cashPutIn).toBeCloseTo(
          Array.from({ length: 12 }, (_, month) => 2_000 / 1.025 ** (month / 12))
            .reduce((sum, cash) => sum + cash, 0),
          8,
        )
        expect(real.todayDollarFactorAtPeriodEnd).toBeCloseTo(1 / 1.025, 14)
        expect(real.closing.cashOffset).toBeCloseTo(10_500 / 1.025, 8)
        expect(real.closing.privateDebt).toBeCloseTo(10_500 / 1.025, 8)

        const directRows = buildDebtRecyclingYears({
          strategyId: 'direct_invest',
          label: 'Invest directly',
          snapshots: result.directInvest.wealthSnapshots,
        }, 'future')
        // The 23rd month's $500 remainder and the 24th month's full $1,000
        // payment go into direct investments, along with 12 months of excess.
        expect(result.directInvest.mortgagePayoffDate).toBe('2028-06-01')
        expect(directRows[1]!.flows.investmentPurchases).toBe(12_000 + 500 + 1_000)
      },
    },
    {
      name: 'fixed tranche with interest, distributions and franking',
      input: (example: DebtRecyclingComparisonInput) => example,
      assertFeatures: (result: ReturnType<typeof calculateDebtRecyclingBaselineComparison>) => {
        const debt = result.debtRecycle
        expect(debt.trancheStrategy).toEqual({ type: 'fixed', trancheNominal: 50_000 })
        expect(debt.recyclingEvents.some((event) => event.eventType === 'recycle' &&
          event.recycledAmountNominal > 0)).toBe(true)
        expect(debt.cumulativeDeductibleInterestTaxBenefitNominal).toBeGreaterThan(0)
        expect(debt.cumulativeInvestmentFrankingCreditsNominal).toBeGreaterThan(0)
        const periods = debt.wealthSnapshots.slice(1)
        expect(periods.reduce((sum, point) => sum + point.flowsNominal!.deductibleInterestTaxBenefit, 0))
          .toBeCloseTo(debt.cumulativeDeductibleInterestTaxBenefitNominal, 8)
        expect(periods.reduce((sum, point) => sum + point.flowsReal!.deductibleInterest, 0))
          .toBeCloseTo(debt.cumulativeDeductibleInterestReal, 8)
        expect(periods.reduce((sum, point) => sum + point.flowsNominal!.frankingCredits, 0))
          .toBeCloseTo(debt.cumulativeInvestmentFrankingCreditsNominal, 8)
      },
    },
    {
      name: 'Stepped carry that pays realised CGT',
      input: (example: DebtRecyclingComparisonInput): DebtRecyclingComparisonInput => ({
        ...example,
        relationshipStatus: 'single',
        people: [{ personId: 'a', taxableNonInvestmentIncome: 200_000 }],
        ownership: { type: 'person', personId: 'a' },
        debtRecyclingOwnership: { type: 'person', personId: 'a' },
        mortgage: {
          ...example.mortgage,
          currentPrincipalBalance: 200_000,
          currentOffsetBalance: 25_000,
          scheduledMonthlyRepaymentExcludingFees: 1_000,
          annualInterestRate: 0,
        },
        monthlyExcessCash: 25_000 / 13,
        recyclingTrancheStrategy: { type: 'ladder' },
        assumptions: {
          ...zeroReturnAssumptions,
          nonSuperNominalReturnAfterFeesBeforeTax: 1.01 ** 12 - 1,
          inflation: 0.025,
        },
      }),
      assertFeatures: (result: ReturnType<typeof calculateDebtRecyclingBaselineComparison>) => {
        const debt = result.debtRecycle
        const carry = debt.recyclingEvents.find((event) => event.eventType === 'ladder_rollover')
        expect(carry?.realisedCgtTaxNominal).toBeGreaterThan(0)
        expect(debt.wealthSnapshots.some((point) => (point.flowsNominal?.realisedCgt ?? 0) < 0)).toBe(true)
        const periods = debt.wealthSnapshots.slice(1)
        expect(periods.reduce((sum, point) => sum + point.flowsNominal!.realisedCgt, 0))
          .toBeCloseTo(-debt.cumulativeRealisedCgtTaxNominal, 8)
        // The model-start $25,000 purchase is already in opening wealth.
        expect(periods.reduce((sum, point) => sum + point.flowsNominal!.investmentPurchases, 0))
          .toBeCloseTo(debt.totalInvestmentContributionsNominal - 25_000, 8)
      },
    },
    {
      name: 'negative recycled strategy cash from tax on a partner without a holding',
      input: (example: DebtRecyclingComparisonInput): DebtRecyclingComparisonInput => ({
        ...example,
        asOfDate: '2027-06-01',
        people: [
          { personId: 'a', taxableNonInvestmentIncome: 10_000 },
          { personId: 'b', taxableNonInvestmentIncome: 30_000 },
        ],
        ownership: { type: 'person', personId: 'a' },
        debtRecyclingOwnership: { type: 'person', personId: 'a' },
        mortgage: {
          ...example.mortgage,
          currentPrincipalBalance: 1_000,
          currentOffsetBalance: 801_000,
          scheduledMonthlyRepaymentExcludingFees: 1_000,
          annualInterestRate: 0,
        },
        monthlyExcessCash: 0,
        assumptions: {
          ...zeroReturnAssumptions,
          nonSuperNominalReturnAfterFeesBeforeTax: 1.01 ** 12 - 1,
          incomeReturnShare: 1,
          inflation: 0.025,
        },
      }),
      assertFeatures: (result: ReturnType<typeof calculateDebtRecyclingBaselineComparison>) => {
        const june = result.debtRecycle.strategyTaxCheckpoints[0]!
        expect(june.throughMonth).toBe('2027-06-01')
        expect(june.debtRecycledInvestmentMarketValueNominal).toBe(1_000)
        expect(june.byPerson.b!.grossedUpInvestmentIncomeNominal).toBe(0)
        expect(june.byPerson.b!.deductibleInterestTaxBenefitNominal).toBe(0)
        // The partner's tax alone exceeds the $10 distribution on the
        // recycled holding. The excess tax is funded from direct holdings.
        expect(june.byPerson.b!.investmentIncomeTaxNominal).toBeGreaterThan(10)
        expect(june.byPerson.a!.investmentIncomeTaxNominal).toBeGreaterThanOrEqual(0)
      },
    },
  ]

  it.each(cases)('reconciles every anniversary on both bases for $name', ({ input, assertFeatures }) => {
    const scenario = input(exampleInput())
    const result = calculateDebtRecyclingBaselineComparison(scenario)
    const comparisonMonths = (
      Number(result.comparisonDate.slice(0, 4)) - Number(scenario.asOfDate.slice(0, 4))
    ) * 12 + Number(result.comparisonDate.slice(5, 7)) - Number(scenario.asOfDate.slice(5, 7))

    for (const strategy of [result.offset, result.directInvest, result.debtRecycle]) {
      const series = { strategyId: strategy.strategy, label: strategy.strategy, snapshots: strategy.wealthSnapshots }
      expect(series.snapshots[0]).not.toHaveProperty('flowsNominal')
      expect(series.snapshots[0]).not.toHaveProperty('flowsReal')
      for (const basis of ['future', 'today'] as const) {
        const rows = buildDebtRecyclingYears(series, basis)
        expect(rows).toHaveLength(comparisonMonths / 12)
        expect(rows[0]!.openingAfterTaxWealth).toBe(
          scenario.mortgage.currentOffsetBalance - scenario.mortgage.currentPrincipalBalance,
        )
        expect(rows.at(-1)!.closing.afterTaxWealth).toBe(basis === 'future'
          ? strategy.afterTaxStrategyWealthNominal
          : strategy.afterTaxStrategyWealthReal)
        for (const [index, row] of rows.entries()) {
          expect(row.periodStart).toBe(series.snapshots[index]!.date)
          expect(row.periodEnd).toBe(series.snapshots[index + 1]!.date)
          if (index > 0) expect(row.openingAfterTaxWealth).toBe(rows[index - 1]!.closing.afterTaxWealth)
          expectIdentity(row)
        }
      }
    }
    assertFeatures(result)
  })
})
