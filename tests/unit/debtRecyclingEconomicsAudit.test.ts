import { describe, expect, it } from 'vitest'

import { calculateBreakevenReturn, evaluateBreakevenDifference, solveBreakevenDifference } from '../../src/model/debtRecyclingBreakeven'
import { calculateDebtRecyclingBaselineComparison } from '../../src/model/debtRecyclingComparison'
import { debtRecyclingInputFromDraft, defaultDebtRecyclingDraft } from '../../src/features/debt-recycling/debtRecyclingDraft'
import type { DebtRecyclingComparisonInput, RecyclingTrancheStrategy } from '../../src/types/debtRecycling'

const largeLoanInput: DebtRecyclingComparisonInput = {
  asOfDate: '2026-09-01',
  relationshipStatus: 'couple',
  mortgage: {
    id: 'audit-mortgage', name: 'Audit mortgage', type: 'mortgage',
    currentPrincipalBalance: 900_000,
    scheduledMonthlyRepaymentExcludingFees: 5_395.53,
    annualInterestRate: 0.06,
    annualFees: 0,
    repaymentType: 'principalAndInterest',
    currentOffsetBalance: 100_000,
    minimumRingfencedOffsetBalance: 0,
    mortgageAtRetirement: 'continue_repayments',
  },
  monthlyExcessCash: 3_000,
  people: [
    { personId: 'you', taxableNonInvestmentIncome: 190_000 },
    { personId: 'partner', taxableNonInvestmentIncome: 70_000 },
  ],
  ownership: { type: 'person', personId: 'partner' },
  debtRecyclingOwnership: { type: 'person', personId: 'you' },
  recyclingTrancheStrategy: { type: 'fixed', trancheNominal: 25_000 },
  assumptions: {
    nonSuperNominalReturnAfterFeesBeforeTax: 0.07,
    incomeReturnShare: 0.35,
    frankingCreditRate: 0.17,
    inflation: 0.025,
  },
}

const approaches: readonly RecyclingTrancheStrategy[] = [
  { type: 'fixed', trancheNominal: 25_000 },
  { type: 'fixed', trancheNominal: 50_000 },
  { type: 'fixed', trancheNominal: 100_000 },
  { type: 'fixed', trancheNominal: 200_000 },
  { type: 'ladder' },
]

describe('standalone Debt Recycling economics audit fixture', () => {
  it('keeps the built-in standalone scenario economically finite and reconciled', () => {
    const submission = debtRecyclingInputFromDraft(defaultDebtRecyclingDraft, '2026-08-28')
    expect(submission.valid).toBe(true)
    if (!submission.valid) return
    const result = calculateDebtRecyclingBaselineComparison(submission.input)
    console.log('DEBT_RECYCLING_DEFAULT_AUDIT', JSON.stringify({ comparisonDate: result.comparisonDate, offsetWealthReal: result.offset.afterTaxStrategyWealthReal, directWealthReal: result.directInvest.afterTaxStrategyWealthReal, debtRecycleWealthReal: result.debtRecycle.afterTaxStrategyWealthReal, totalRecycled: result.debtRecycle.totalRecycledNominal, deductibleInterest: result.debtRecycle.cumulativeDeductibleInterestNominal, taxBenefit: result.debtRecycle.cumulativeDeductibleInterestTaxBenefitNominal }))
    expect(result.debtRecycle.afterTaxStrategyWealthNominal).toBeCloseTo(result.debtRecycle.cashOffsetNominal + result.debtRecycle.investmentMarketValueNominal - result.debtRecycle.grossMortgageDebtNominal - result.debtRecycle.terminalEmbeddedCgtTaxNominal, 8)
  })

  it('reconciles the large-loan approaches and Stepped debt conservation', () => {
    const baseline = calculateDebtRecyclingBaselineComparison(largeLoanInput)
    const rows = approaches.map((strategy) => {
      const result = calculateDebtRecyclingBaselineComparison({ ...largeLoanInput, recyclingTrancheStrategy: strategy }).debtRecycle
      for (const event of result.recyclingEvents) {
        expect(event.grossDebtAfterNominal).toBeCloseTo(event.grossDebtBeforeNominal!, 7)
        expect(event.privateDebtAfterNominal).toBeGreaterThanOrEqual(-1e-8)
        expect(event.deductibleDebtAfterNominal).toBeGreaterThanOrEqual(-1e-8)
      }
      if (strategy.type === 'ladder') {
        expect(result.recyclingEvents.every((event) => event.completedLadderCycle === undefined)).toBe(true)
        expect(result.maximumInvestmentLoanSplits).toBeGreaterThan(0)
        expect(result.recyclingEvents.some((event) => event.linkedDeductiblePrincipalBeforeNominal !== undefined && event.linkedDeductiblePrincipalBeforeNominal < event.oldRungNominal!)).toBe(true)
        const netDebtConverted = result.recyclingEvents.reduce(
          (total, event) => total + event.deductibleDebtAfterNominal - event.deductibleDebtBeforeNominal,
          0,
        )
        const grossRungsEstablished = result.recyclingEvents.reduce(
          (total, event) => total + event.targetTrancheNominal,
          0,
        )
        expect(result.totalRecycledNominal).toBeCloseTo(netDebtConverted, 8)
        expect(grossRungsEstablished).toBeGreaterThan(result.totalRecycledNominal)
        expect(result.totalRecycledNominal).toBeLessThan(largeLoanInput.mortgage.currentPrincipalBalance)
        expect(Number.isFinite(result.afterTaxStrategyWealthReal)).toBe(true)
      }
      return {
        approach: strategy.type === 'ladder' ? 'Ladder' : `$${strategy.trancheNominal / 1_000}k fixed`,
        wealthReal: result.afterTaxStrategyWealthReal,
        vsOffsetReal: result.afterTaxStrategyWealthReal - baseline.offset.afterTaxStrategyWealthReal,
        vsDirectReal: result.afterTaxStrategyWealthReal - baseline.directInvest.afterTaxStrategyWealthReal,
        totalRecycled: result.totalRecycledNominal,
        deductibleInterest: result.cumulativeDeductibleInterestNominal,
        taxBenefit: result.cumulativeDeductibleInterestTaxBenefitNominal,
        realisedCgt: result.cumulativeRealisedCgtTaxNominal,
        terminalCgt: result.terminalEmbeddedCgtTaxNominal,
        investmentIncome: result.cumulativeInvestmentCashIncomeNominal,
        investmentIncomeTax: result.cumulativeInvestmentIncomeTaxNominal,
        capitalGrowth: result.cumulativeInvestmentCapitalGrowthNominal,
        rollovers: result.ladderRolloverCount,
      }
    })
    console.log('DEBT_RECYCLING_ECONOMICS_AUDIT', JSON.stringify({
      comparisonDate: baseline.comparisonDate,
      offsetWealthReal: baseline.offset.afterTaxStrategyWealthReal,
      directWealthReal: baseline.directInvest.afterTaxStrategyWealthReal,
      rows,
    }))
    expect(rows).toHaveLength(5)
    expect(rows.every((row) => Number.isFinite(row.wealthReal))).toBe(true)
  })

  it('audits fixed and Ladder breakeven behavior against matched Offset', () => {
    for (const strategy of [approaches[0]!, approaches[4]!]) {
      const configured = { ...largeLoanInput, recyclingTrancheStrategy: strategy }
      const breakevenStrategy = { family: 'debt_recycle' as const, directOwnership: configured.ownership, debtRecyclingOwnership: configured.debtRecyclingOwnership, trancheStrategy: strategy }
      const root = calculateBreakevenReturn(configured, breakevenStrategy)
      const baseline = calculateDebtRecyclingBaselineComparison(configured)
      console.log('DEBT_RECYCLING_BREAKEVEN_SAMPLES', JSON.stringify({ approach: strategy.type === 'ladder' ? 'Stepped' : '$25k fixed', status: root.status, samples: [-0.2, -0.1, 0, 0.1, 0.2].map((rate) => ({ rate, difference: evaluateBreakevenDifference(configured, breakevenStrategy, rate, baseline.comparisonDate, baseline.offset.monthsSimulated).wealthDifferenceReal })) }))
      expect(['found', 'non_monotonic']).toContain(root.status)
      const positiveCrossing = solveBreakevenDifference(
        (rate) => evaluateBreakevenDifference(configured, breakevenStrategy, rate, baseline.comparisonDate, baseline.offset.monthsSimulated).wealthDifferenceReal,
        baseline.comparisonDate,
        0,
        strategy.type === 'ladder' ? 0.2 : 0.1,
      )
      if (strategy.type === 'ladder') {
        // Binary-carry timing can move discontinuously as returns change sale
        // proceeds and the month in which a carry becomes fully fundable.
        expect(positiveCrossing.status).toBe('non_monotonic')
        expect(evaluateBreakevenDifference(configured, breakevenStrategy, 0.1, baseline.comparisonDate, baseline.offset.monthsSimulated).wealthDifferenceReal).toBeLessThan(0)
        expect(evaluateBreakevenDifference(configured, breakevenStrategy, 0.2, baseline.comparisonDate, baseline.offset.monthsSimulated).wealthDifferenceReal).toBeGreaterThan(0)
        continue
      }
      expect(positiveCrossing.status).toBe('found')
      if (positiveCrossing.status !== 'found') continue
      const evaluation = evaluateBreakevenDifference(configured, breakevenStrategy, positiveCrossing.breakevenAnnualNominalReturn, baseline.comparisonDate, baseline.offset.monthsSimulated)
      console.log('DEBT_RECYCLING_BREAKEVEN_AUDIT', JSON.stringify({ approach: '$25k fixed', fullRangeStatus: root.status, positiveBracketCrossing: positiveCrossing.breakevenAnnualNominalReturn, differenceReal: evaluation.wealthDifferenceReal }))
      expect(Math.abs(evaluation.wealthDifferenceReal)).toBeLessThanOrEqual(10)
    }
  })
})
