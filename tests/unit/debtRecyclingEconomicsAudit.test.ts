import { describe, expect, it } from 'vitest'

import { calculateBreakevenReturn, evaluateBreakevenDifference, solveBreakevenDifference } from '../../src/model/debtRecyclingBreakeven'
import { calculateDebtRecyclingBaselineComparison } from '../../src/model/debtRecyclingComparison'
import { debtRecyclingInputFromDraft, defaultDebtRecyclingDraft } from '../../src/features/debt-recycling/debtRecyclingDraft'
import type {
  DebtRecyclingComparisonInput,
  DebtRecyclingWealthSnapshot,
  RecyclingTrancheStrategy,
} from '../../src/types/debtRecycling'
import { staggeredDebtRecyclingReference, type StaggeredReferenceEvent } from '../helpers/staggeredDebtRecyclingReference'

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
    prioritiseOffsetDuringAccumulation: false,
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
      expect(positiveCrossing.status).toBe('found')
      if (positiveCrossing.status !== 'found') continue
      const evaluation = evaluateBreakevenDifference(configured, breakevenStrategy, positiveCrossing.breakevenAnnualNominalReturn, baseline.comparisonDate, baseline.offset.monthsSimulated)
      console.log('DEBT_RECYCLING_BREAKEVEN_AUDIT', JSON.stringify({ approach: strategy.type === 'ladder' ? 'Stepped' : '$25k fixed', fullRangeStatus: root.status, positiveBracketCrossing: positiveCrossing.breakevenAnnualNominalReturn, differenceReal: evaluation.wealthDifferenceReal }))
      expect(Math.abs(evaluation.wealthDifferenceReal)).toBeLessThanOrEqual(10)
    }
  })
})
const f73Input: DebtRecyclingComparisonInput = {
  asOfDate: '2026-07-01',
  relationshipStatus: 'single',
  mortgage: {
    ...largeLoanInput.mortgage,
    currentPrincipalBalance: 400_000,
    annualInterestRate: 0.06,
    scheduledMonthlyRepaymentExcludingFees: 4_000,
    currentOffsetBalance: 400_000,
  },
  monthlyExcessCash: 0,
  people: [{ personId: 'a', taxableNonInvestmentIncome: 300_000 }],
  ownership: { type: 'person', personId: 'a' },
  debtRecyclingOwnership: { type: 'person', personId: 'a' },
  recyclingTrancheStrategy: { type: 'fixed', trancheNominal: 25_000 },
  assumptions: {
    nonSuperNominalReturnAfterFeesBeforeTax: 0.07,
    incomeReturnShare: 0,
    frankingCreditRate: 0,
    inflation: 0,
  },
}

// F73: 400,000 = 4,000 × (1 − 1.005^−n) / 0.005 gives n ≈ 138.98,
// so payoff is in month 139 and the comparison is at month 144 (2038-07-01).
// DR recycles all 16 splits at opening. Deductible debt follows the no-offset
// schedule and each month's interest earns a 47% benefit (45% + 2% Medicare)
// invested at month end. Offset releases 4,000 of principal in each of its
// first 100 months before growth (§7 steps 9–10), then invests the former
// repayment at step 2. DR and Direct invest the unused final repayment
// (96.877445) before month 139 growth (§6.3) and 4,000 before growth in months 140–144.
// At 7%, monthly growth g = 1.07^(1/12) − 1.
function f73Reference(annualReturn: number, loan = 400_000, scheduledRepayment = 4_000, months = 144) {
  const growthFactor = (1 + annualReturn) ** (1 / 12)
  let deductibleDebt = loan
  let recycledInvestment = loan
  let drDirectHoldings = 0
  let directInvestment = loan
  let offsetInvestment = 0
  let cumulativeInterest = 0
  let cumulativeBenefit = 0
  let drCostBase = loan
  const anniversaries = []

  for (let month = 1; month <= months; month += 1) {
    const interest = 0.005 * deductibleDebt
    const repayment = Math.min(scheduledRepayment, deductibleDebt + interest)
    const freedRepayment = scheduledRepayment - repayment
    const benefit = 0.47 * interest
    deductibleDebt = deductibleDebt + interest - repayment
    cumulativeInterest += interest
    cumulativeBenefit += benefit

    recycledInvestment *= growthFactor
    drDirectHoldings = (drDirectHoldings + freedRepayment) * growthFactor + benefit
    drCostBase += freedRepayment + benefit
    directInvestment = (directInvestment + freedRepayment) * growthFactor
    offsetInvestment = (offsetInvestment + scheduledRepayment) * growthFactor

    if (month % 12 === 0) {
      anniversaries.push({
        deductibleDebt,
        drWealth: recycledInvestment + drDirectHoldings - deductibleDebt,
        directWealth: directInvestment - deductibleDebt,
        offsetWealth: offsetInvestment,
        drDirectHoldings,
        cumulativeInterest,
        cumulativeBenefit,
        netInvestmentBenefit: (recycledInvestment + drDirectHoldings - drCostBase) -
          (offsetInvestment - month * scheduledRepayment),
        netBorrowingCost: cumulativeInterest - cumulativeBenefit,
      })
    }
  }
  return anniversaries
}

function expectWithin(actual: number, expected: number, tolerance: number, label: string) {
  expect(actual, label).toBeGreaterThanOrEqual(expected - tolerance)
  expect(actual, label).toBeLessThanOrEqual(expected + tolerance)
}

function preCgtWealth(snapshot: DebtRecyclingWealthSnapshot) {
  return snapshot.afterTaxWealthNominal + snapshot.embeddedCgtTaxNominal!
}

function f73InputAtReturn(annualReturn: number): DebtRecyclingComparisonInput {
  return {
    ...f73Input,
    assumptions: { ...f73Input.assumptions, nonSuperNominalReturnAfterFeesBeforeTax: annualReturn },
  }
}

describe('standalone Debt Recycling economics decomposition and long-horizon trace', () => {
  it('reconciles F73 borrowing cost and investment benefit at every anniversary', () => {
    const { comparisonDate, baselineMortgagePayoffDate, debtRecycle, directInvest, offset } =
      calculateDebtRecyclingBaselineComparison(f73Input)
    expect(comparisonDate).toBe('2038-07-01')
    expect(baselineMortgagePayoffDate).toBe('2038-01-01')
    expect(debtRecycle.recyclingEvents).toHaveLength(16)
    expect(debtRecycle.recyclingEvents.map(({ date }) => date)).toEqual(Array(16).fill('2026-07-01'))

    for (const scenario of [debtRecycle, directInvest, offset]) {
      expect(scenario.monthsSimulated).toBe(144)
      expect(scenario.totalExternalExcessCashNominal).toBe(0)
      expect(scenario.wealthSnapshots.map(({ date }) => date)).toEqual(
        Array.from({ length: 13 }, (_, index) => `${2026 + index}-07-01`),
      )
    }
    const annualInterest = [
      23_328.88, 21_807.21, 20_191.70, 18_476.55, 16_655.60, 14_722.35,
      12_669.86, 10_490.77, 8_177.28, 5_721.11, 3_113.44, 548.38,
    ]
    expect(debtRecycle.strategyTaxCheckpoints).toHaveLength(12)

    const pinnedAnniversaries = new Map([
      [12, [375_328.88, 63_987.19, 49_801.19, 23_328.88, 10_964.57, 26_550.30, 12_364.30]],
      [60, [260_459.94, 357_240.37, 286_393.64, 100_459.94, 47_216.17, 124_090.50, 53_243.77]],
      [120, [72_241.31, 823_874.66, 688_075.53, 152_241.31, 71_553.41, 216_487.02, 80_687.89]],
      [132, [27_354.74, 933_006.32, 786_042.01, 155_354.74, 73_016.73, 229_302.33, 82_338.01]],
      [144, [0, 1_048_299.54, 890_866.14, 155_903.12, 73_274.47, 240_062.06, 82_628.65]],
    ])

    let cumulativeInterest = 0
    let cumulativeBenefit = 0
    const reference = f73Reference(0.07)
    for (const [index, expected] of reference.entries()) {
      const year = index + 1
      const month = year * 12
      const tolerance = 0.01
      const checkpoint = debtRecycle.strategyTaxCheckpoints[index]!
      const ownerTax = checkpoint.byPerson.a!
      expect(checkpoint.financialYearEnding).toBe(2026 + year)
      expect(checkpoint.throughMonth).toBe(`${2026 + year}-06-01`)
      expectWithin(ownerTax.deductibleInterestNominal, annualInterest[index]!, 0.01, `FY ${year} deductible interest`)
      expectWithin(ownerTax.deductibleInterestTaxBenefitNominal, 0.47 * annualInterest[index]!, 0.01, `FY ${year} tax benefit`)
      expectWithin(checkpoint.debtRecycledInvestmentMarketValueNominal, 400_000 * 1.07 ** year, 0.01, `FY ${year} recycled investment`)
      cumulativeInterest += ownerTax.deductibleInterestNominal
      cumulativeBenefit += ownerTax.deductibleInterestTaxBenefitNominal

      const dr = debtRecycle.wealthSnapshots[year]!
      const direct = directInvest.wealthSnapshots[year]!
      const off = offset.wealthSnapshots[year]!
      expectWithin(dr.privateDebtNominal!, 0, 0.01, `month ${month} private debt`)
      const drGrowth = dr.investmentMarketValueNominal! - dr.aggregateInvestmentCostBaseNominal!
      const offsetGrowth = off.investmentMarketValueNominal! - off.aggregateInvestmentCostBaseNominal!
      const netInvestmentBenefit = drGrowth - offsetGrowth
      const netBorrowingCost = cumulativeInterest - cumulativeBenefit
      const amounts = [
        ['deductible debt', dr.deductibleDebtNominal!, expected.deductibleDebt],
        ['DR pre-CGT wealth', preCgtWealth(dr), expected.drWealth],
        ['Offset pre-CGT wealth', preCgtWealth(off), expected.offsetWealth],
        ['cumulative deductible interest', cumulativeInterest, expected.cumulativeInterest],
        ['cumulative tax benefit', cumulativeBenefit, expected.cumulativeBenefit],
        ['net investment benefit', netInvestmentBenefit, expected.netInvestmentBenefit],
        ['net borrowing cost', netBorrowingCost, expected.netBorrowingCost],
      ] as const
      const pinned = pinnedAnniversaries.get(month)
      for (const [column, [label, actual, handWorked]] of amounts.entries()) {
        expectWithin(actual, handWorked, tolerance, `month ${month} ${label} vs reference`)
        if (pinned) {
          expectWithin(handWorked, pinned[column]!, tolerance, `month ${month} reference ${label} vs pin`)
          expectWithin(actual, pinned[column]!, tolerance, `month ${month} engine ${label} vs pin`)
        }
      }
      expectWithin(
        preCgtWealth(dr) - preCgtWealth(off), netInvestmentBenefit - netBorrowingCost,
        tolerance, `month ${month} DR vs Offset decomposition`,
      )
      expectWithin(preCgtWealth(direct), expected.directWealth, tolerance, `month ${month} Direct pre-CGT wealth`)
      const drVsDirect = preCgtWealth(dr) - preCgtWealth(direct)
      expectWithin(drVsDirect, expected.drWealth - expected.directWealth, tolerance, `month ${month} DR vs Direct`)
      if (month <= 132) {
        const drDirectHoldings = dr.investmentMarketValueNominal! - checkpoint.debtRecycledInvestmentMarketValueNominal
        expectWithin(drVsDirect, drDirectHoldings, tolerance, `month ${month} DR direct holdings`)
        expectWithin(drDirectHoldings, expected.drDirectHoldings, tolerance, `month ${month} reference DR direct holdings`)
      }
      if (month === 12) expectWithin(drVsDirect, 11_316.06, tolerance, 'month 12 DR vs Direct pin')
      if (month === 120) expectWithin(drVsDirect, 109_255.42, tolerance, 'month 120 DR vs Direct pin')
      if (month === 144) {
        expectWithin(drVsDirect, 126_980.87, tolerance, 'terminal DR vs Direct pin')
        expectWithin(preCgtWealth(direct), 921_318.66, tolerance, 'terminal Direct pre-CGT wealth pin')
      }
    }

    expectWithin(debtRecycle.strategyTaxCheckpoints[0]!.byPerson.a!.deductibleInterestTaxBenefitNominal, 10_964.57, 0.01, 'FY 2027 benefit')
    expectWithin(debtRecycle.strategyTaxCheckpoints[11]!.byPerson.a!.deductibleInterestTaxBenefitNominal, 257.74, 0.01, 'FY 2038 benefit')
    expectWithin(debtRecycle.cumulativeDeductibleInterestNominal, 155_903.12, 0.01, 'terminal deductible interest')
    expectWithin(debtRecycle.cumulativeGrossMortgageInterestNominal, 155_903.12, 0.01, 'terminal gross mortgage interest')
    expectWithin(debtRecycle.cumulativeDeductibleInterestTaxBenefitNominal, 73_274.47, 0.01, 'terminal interest tax benefit')
  })

  it('reconciles F73L large-loan absolute advantage at every anniversary', () => {
    const input: DebtRecyclingComparisonInput = {
      ...f73Input,
      mortgage: {
        ...f73Input.mortgage,
        currentPrincipalBalance: 900_000,
        scheduledMonthlyRepaymentExcludingFees: 5_395.53,
        currentOffsetBalance: 900_000,
      },
    }
    // F73L's no-offset loan takes 361 payments, giving a 372-month horizon.
    // Offset repays in month 167. Its last principal release plus the unused
    // repayment still invests 5,395.53 before return, as in every other month.
    const { baselineMortgagePayoffDate, comparisonDate, debtRecycle, directInvest, offset } =
      calculateDebtRecyclingBaselineComparison(input)
    expect(baselineMortgagePayoffDate).toBe('2056-07-01')
    expect(comparisonDate).toBe('2057-07-01')
    expect(offset.mortgagePayoffDate).toBe('2040-05-01')
    expect(debtRecycle.recyclingEvents).toHaveLength(36)
    expect(debtRecycle.recyclingEvents.map(({ date }) => date)).toEqual(Array(36).fill('2026-07-01'))
    for (const scenario of [debtRecycle, directInvest, offset]) {
      expect(scenario.monthsSimulated).toBe(372)
      expect(scenario.totalExternalExcessCashNominal).toBe(0)
      expect(scenario.wealthSnapshots.map(({ date }) => date)).toEqual(
        Array.from({ length: 32 }, (_, index) => `${2026 + index}-07-01`),
      )
    }
    const pinnedAnniversaries = new Map([
      [12, [888_953.13, 100_087.28, 67_175.95, 32_911.32, 53_699.49, 25_238.76, 61_372.06, 28_460.73]],
      [120, [753_241.13, 1_355_894.74, 928_133.04, 427_761.70, 500_704.73, 235_331.22, 693_135.20, 265_373.51]],
      [240, [486_228.52, 3_923_560.34, 2_753_911.21, 1_169_649.12, 881_155.72, 414_143.19, 1_636_661.65, 467_012.53]],
      [360, [426.64, 8_793_363.33, 6_345_493.23, 2_447_870.11, 1_042_817.44, 490_124.20, 3_000_563.36, 552_693.25]],
      [372, [0, 9_476_073.50, 6_856_853.70, 2_619_219.80, 1_042_819.58, 490_125.20, 3_171_914.18, 552_694.38]],
    ])
    const reference = f73Reference(0.07, 900_000, 5_395.53, 372)
    expect(debtRecycle.strategyTaxCheckpoints).toHaveLength(31)
    let cumulativeInterest = 0
    let cumulativeBenefit = 0
    for (const [index, expected] of reference.entries()) {
      const year = index + 1
      const month = year * 12
      const checkpoint = debtRecycle.strategyTaxCheckpoints[index]!
      const ownerTax = checkpoint.byPerson.a!
      expect(checkpoint.financialYearEnding).toBe(2026 + year)
      expect(checkpoint.throughMonth).toBe(`${2026 + year}-06-01`)
      const priorInterest = reference[index - 1]?.cumulativeInterest ?? 0
      expectWithin(ownerTax.deductibleInterestNominal, expected.cumulativeInterest - priorInterest, 0.01, `F73L FY ${2026 + year} interest`)
      expectWithin(ownerTax.deductibleInterestTaxBenefitNominal, 0.47 * ownerTax.deductibleInterestNominal, 0.01, `F73L FY ${2026 + year} benefit`)
      expectWithin(checkpoint.debtRecycledInvestmentMarketValueNominal, 900_000 * 1.07 ** year, 0.01, `F73L FY ${2026 + year} recycled investment`)
      cumulativeInterest += ownerTax.deductibleInterestNominal
      cumulativeBenefit += ownerTax.deductibleInterestTaxBenefitNominal

      const dr = debtRecycle.wealthSnapshots[year]!
      const off = offset.wealthSnapshots[year]!
      const direct = directInvest.wealthSnapshots[year]!
      const drAdvantage = preCgtWealth(dr) - preCgtWealth(off)
      const netInvestmentBenefit =
        (dr.investmentMarketValueNominal! - dr.aggregateInvestmentCostBaseNominal!) -
        (off.investmentMarketValueNominal! - off.aggregateInvestmentCostBaseNominal!)
      const netBorrowingCost = cumulativeInterest - cumulativeBenefit
      expectWithin(dr.privateDebtNominal!, 0, 0.01, `F73L month ${month} private debt`)
      expectWithin(preCgtWealth(direct), expected.directWealth, 0.01, `F73L month ${month} Direct pre-CGT wealth`)
      const amounts = [
        ['deductible debt', dr.deductibleDebtNominal!, expected.deductibleDebt],
        ['DR pre-CGT wealth', preCgtWealth(dr), expected.drWealth],
        ['Offset pre-CGT wealth', preCgtWealth(off), expected.offsetWealth],
        ['DR advantage', drAdvantage, expected.drWealth - expected.offsetWealth],
        ['cumulative deductible interest', cumulativeInterest, expected.cumulativeInterest],
        ['cumulative tax benefit', cumulativeBenefit, expected.cumulativeBenefit],
        ['net investment benefit', netInvestmentBenefit, expected.netInvestmentBenefit],
        ['net borrowing cost', netBorrowingCost, expected.netBorrowingCost],
      ] as const
      const pinned = pinnedAnniversaries.get(month)
      for (const [column, [label, actual, handWorked]] of amounts.entries()) {
        expectWithin(actual, handWorked, 0.01, `F73L month ${month} ${label} vs reference`)
        if (pinned) {
          expectWithin(handWorked, pinned[column]!, 0.01, `F73L month ${month} reference ${label} vs pin`)
          expectWithin(actual, pinned[column]!, 0.01, `F73L month ${month} engine ${label} vs pin`)
        }
      }
      expectWithin(drAdvantage, netInvestmentBenefit - netBorrowingCost, 0.01, `F73L month ${month} absolute advantage decomposition`)
    }
    expectWithin(debtRecycle.strategyTaxCheckpoints[0]!.byPerson.a!.deductibleInterestNominal, 53_699.49, 0.01, 'F73L FY 2027 interest pin')
    expectWithin(debtRecycle.cumulativeDeductibleInterestNominal, 1_042_819.58, 0.01, 'F73L terminal deductible interest')
    expectWithin(debtRecycle.cumulativeGrossMortgageInterestNominal, 1_042_819.58, 0.01, 'F73L terminal gross mortgage interest')
    expectWithin(debtRecycle.cumulativeDeductibleInterestTaxBenefitNominal, 490_125.20, 0.01, 'F73L terminal benefit')
  })

  it('explains the F73 after-tax breakeven through borrowing cost, growth and embedded CGT', () => {
    const preCgtBreakeven = 0.0328307142
    const preCgt = f73Reference(preCgtBreakeven).at(-1)!
    expectWithin(preCgt.netInvestmentBenefit, preCgt.netBorrowingCost, 0.01, 'reference pre-CGT breakeven')

    const strategy = {
      family: 'debt_recycle' as const,
      directOwnership: f73Input.ownership,
      debtRecyclingOwnership: f73Input.debtRecyclingOwnership,
      trancheStrategy: f73Input.recyclingTrancheStrategy,
    }
    const defaultBracket = calculateBreakevenReturn(f73Input, strategy)
    expect(defaultBracket.status).toBe('non_monotonic')
    const comparisonDate = defaultBracket.comparisonDate
    const samples = [
      [-0.2, -136_388.51],
      [-0.1, -159_476.23],
      [0, -82_628.65],
      [0.1, 355_209.09],
      [0.2, 1_833_752.73],
    ] as const
    for (const [annualReturn, pinnedPreCgtDifference] of samples) {
      const reference = f73Reference(annualReturn).at(-1)!
      const referenceDifference = reference.drWealth - reference.offsetWealth
      const evaluation = evaluateBreakevenDifference(f73Input, strategy, annualReturn, comparisonDate, 144)
      const { debtRecycle, offset } = calculateDebtRecyclingBaselineComparison(f73InputAtReturn(annualReturn))
      const embeddedCgtDifference = debtRecycle.terminalEmbeddedCgtTaxNominal - offset.terminalEmbeddedCgtTaxNominal
      expectWithin(referenceDifference, pinnedPreCgtDifference, 0.05, `${annualReturn} reference pre-CGT difference pin`)
      expectWithin(
        evaluation.wealthDifferenceReal + embeddedCgtDifference, referenceDifference,
        0.05, `${annualReturn} engine vs reference pre-CGT difference`,
      )
      if (annualReturn <= 0) {
        expect(debtRecycle.terminalEmbeddedCgtTaxNominal).toBe(0)
        expect(offset.terminalEmbeddedCgtTaxNominal).toBe(0)
        expectWithin(evaluation.wealthDifferenceReal, pinnedPreCgtDifference, 0.05, `${annualReturn} engine difference pin`)
      }
    }

    const result = solveBreakevenDifference(
      (annualReturn) => evaluateBreakevenDifference(f73Input, strategy, annualReturn, comparisonDate, 144).wealthDifferenceReal,
      comparisonDate, 0, 0.1,
    )
    expect(result.status).toBe('found')
    if (result.status !== 'found') return

    const annualReturn = result.breakevenAnnualNominalReturn
    expect(annualReturn).toBeGreaterThan(preCgtBreakeven)
    // DEBT_RECYCLING §15.4 and MODEL §7.9.4A give zero-income disposal tax
    // max(income tax on gain, 30% × gain) + 2% × gain, using 2027–28 brackets.
    // At inflation 0, the reference gains are 369,503.16 (DR) and 217,067.68
    // (Offset). Their CGT difference is 69,806.83. Equating the reference
    // pre-CGT advantage to that liability difference gives the 0.0517086 pin.
    expectWithin(annualReturn, 0.0517086, 1e-6, 'positive-bracket breakeven return pin')
    const evaluation = evaluateBreakevenDifference(f73Input, strategy, annualReturn, result.comparisonDate, 144)
    expectWithin(evaluation.wealthDifferenceReal, 0, 0.01, 'after-tax breakeven residual')

    const reference = f73Reference(annualReturn).at(-1)!
    const { debtRecycle, offset } = calculateDebtRecyclingBaselineComparison(f73InputAtReturn(annualReturn))
    const embeddedCgtDifference = debtRecycle.terminalEmbeddedCgtTaxNominal - offset.terminalEmbeddedCgtTaxNominal
    expectWithin(
      debtRecycle.investmentMarketValueNominal - debtRecycle.aggregateInvestmentCostBaseNominal,
      369_503.16, 0.05, 'positive-bracket root DR embedded gain pin',
    )
    expectWithin(
      offset.investmentMarketValueNominal - offset.aggregateInvestmentCostBaseNominal,
      217_067.68, 0.05, 'positive-bracket root Offset embedded gain pin',
    )
    expectWithin(embeddedCgtDifference, 69_806.83, 0.05, 'positive-bracket root embedded CGT difference pin')
    expect(embeddedCgtDifference).toBeGreaterThan(0)
    expectWithin(reference.drWealth - reference.offsetWealth, embeddedCgtDifference, 1.00, 'pre-CGT advantage at the engine root')
  })

  it('reconciles F73 zero-return wealth gaps to financing costs across all three strategies', () => {
    const { debtRecycle, directInvest, offset } = calculateDebtRecyclingBaselineComparison(f73InputAtReturn(0))
    for (const [scenario, month12, month144] of [
      [debtRecycle, 35_635.70, 493_371.35],
      [directInvest, 24_671.12, 420_096.88],
      [offset, 48_000.00, 576_000.00],
    ] as const) {
      expect(scenario.cumulativeInvestmentCapitalGrowthNominal).toBe(0)
      expect(scenario.terminalEmbeddedCgtTaxNominal).toBe(0)
      expect(scenario.wealthSnapshots[1]!.embeddedCgtTaxNominal).toBe(0)
      expect(scenario.wealthSnapshots[12]!.embeddedCgtTaxNominal).toBe(0)
      expectWithin(scenario.wealthSnapshots[1]!.afterTaxWealthNominal, month12, 0.01, `${scenario.strategy} month 12 wealth`)
      expectWithin(scenario.wealthSnapshots[12]!.afterTaxWealthNominal, month144, 0.01, `${scenario.strategy} month 144 wealth`)
      expectWithin(scenario.afterTaxStrategyWealthNominal, month144, 0.01, `${scenario.strategy} terminal wealth`)
    }

    const deductibleInterest = debtRecycle.cumulativeDeductibleInterestNominal
    const taxBenefit = debtRecycle.cumulativeDeductibleInterestTaxBenefitNominal
    const drGap = debtRecycle.afterTaxStrategyWealthNominal - offset.afterTaxStrategyWealthNominal
    const directGap = directInvest.afterTaxStrategyWealthNominal - offset.afterTaxStrategyWealthNominal
    expectWithin(drGap, -82_628.65, 0.01, 'DR gap pin')
    expectWithin(drGap, -(deductibleInterest - taxBenefit), 0.01, 'DR gap equals after-tax financing cost')
    expectWithin(drGap, -0.53 * deductibleInterest, 0.01, 'DR gap equals 53% of deductible interest')
    expectWithin(directGap, -155_903.12, 0.01, 'Direct gap pin')
    expectWithin(directGap, -deductibleInterest, 0.01, 'Direct gap equals gross financing cost')
  })

  it('reconciles the large-loan cash ledger and explains adjacent fixed-split wealth differences', () => {
    const input = { ...largeLoanInput, asOfDate: '2026-07-01' }
    const openingOffset = 100_000
    const openingDebt = 900_000
    const monthlyExcess = 3_000
    const monthlyRepayment = 5_395.53
    const rows = approaches.map((strategy) => {
      const { debtRecycle: dr } = calculateDebtRecyclingBaselineComparison({
        ...input, recyclingTrancheStrategy: strategy,
      })
      const label = strategy.type === 'fixed' ? `$${strategy.trancheNominal / 1_000}k fixed` : 'Stepped'
      const ledger = {
        mortgageInterest: -dr.cumulativeGrossMortgageInterestNominal,
        capitalGrowth: dr.cumulativeInvestmentCapitalGrowthNominal,
        cashIncome: dr.cumulativeInvestmentCashIncomeNominal,
        ordinaryTax: -dr.cumulativeNetOrdinaryStrategyTaxNominal,
        realisedCgt: -dr.cumulativeRealisedCgtTaxNominal,
        embeddedCgt: -dr.terminalEmbeddedCgtTaxNominal,
      }
      const preCgt = dr.afterTaxStrategyWealthNominal + dr.terminalEmbeddedCgtTaxNominal
      expectWithin(
        preCgt,
        openingOffset - openingDebt + dr.monthsSimulated * (monthlyExcess + monthlyRepayment) +
          ledger.mortgageInterest + ledger.capitalGrowth + ledger.cashIncome + ledger.ordinaryTax + ledger.realisedCgt,
        0.05, `${label} terminal pre-CGT ledger`,
      )

      return { strategy, dr, ledger, label }
    })

    const fixed = rows.filter(({ strategy }) => strategy.type === 'fixed')
    for (const [index, smaller] of fixed.slice(0, -1).entries()) {
      const larger = fixed[index + 1]!
      const label = `${smaller.label} vs ${larger.label}`
      expect(smaller.dr.monthsSimulated, label).toBe(larger.dr.monthsSimulated)
      expect(smaller.dr.cumulativeDeductibleInterestNominal, label).toBeGreaterThan(larger.dr.cumulativeDeductibleInterestNominal)
      expect(smaller.dr.cumulativeDeductibleInterestTaxBenefitNominal, label).toBeGreaterThan(larger.dr.cumulativeDeductibleInterestTaxBenefitNominal)
      expect(smaller.ledger.capitalGrowth, label).toBeGreaterThan(larger.ledger.capitalGrowth)

      // Equal opening balances and household cash cancel. Earlier recycling
      // moves deductible interest, tax benefits and growth, with the rest of
      // the after-tax wealth difference accounted for by the other ledger terms.
      const ledgerDifference =
        (smaller.ledger.mortgageInterest - larger.ledger.mortgageInterest) +
        (smaller.ledger.capitalGrowth - larger.ledger.capitalGrowth) +
        (smaller.ledger.cashIncome - larger.ledger.cashIncome) +
        (smaller.ledger.ordinaryTax - larger.ledger.ordinaryTax) +
        (smaller.ledger.realisedCgt - larger.ledger.realisedCgt) +
        (smaller.ledger.embeddedCgt - larger.ledger.embeddedCgt)
      expectWithin(
        smaller.dr.afterTaxStrategyWealthNominal - larger.dr.afterTaxStrategyWealthNominal,
        ledgerDifference, 0.05, `${label} terminal after-tax wealth difference`,
      )
    }
  })

  it.each(approaches.filter((strategy) => strategy.type === 'fixed'))(
    'reconciles the large-loan FY cost base and cash for the $trancheNominal fixed split',
    (strategy) => {
      // Use a zero-inflation companion for annual cash and recycled-value checks.
      // The terminal ledger above keeps the original 2.5% inflation assumption.
      // Cost-base indexation for CGT would otherwise add a non-cash ledger term.
      const input = {
        ...largeLoanInput,
        asOfDate: '2026-07-01',
        recyclingTrancheStrategy: strategy,
        assumptions: { ...largeLoanInput.assumptions, inflation: 0 },
      }
      const { debtRecycle: dr } = calculateDebtRecyclingBaselineComparison(input)
      const prePayoffAnniversaries = dr.wealthSnapshots.slice(1)
        .filter(({ date }) => date < dr.mortgagePayoffDate)
      expect(prePayoffAnniversaries.length).toBeGreaterThan(0)
      let cumulativeNetStrategyCash = 0
      for (const [index, snapshot] of prePayoffAnniversaries.entries()) {
        const year = index + 1
        const checkpoint = dr.strategyTaxCheckpoints[index]!
        expect(checkpoint.financialYearEnding).toBe(2026 + year)
        expect(snapshot.date).toBe(`${checkpoint.financialYearEnding}-07-01`)
        for (const { personId } of input.people) {
          const tax = checkpoint.byPerson[personId]!
          cumulativeNetStrategyCash += tax.grossedUpInvestmentIncomeNominal -
            tax.frankingCreditsNominal - tax.netOrdinaryStrategyTaxNominal
        }
        // DR snapshots expose cash offset as the remaining recycling pool.
        expectWithin(
          snapshot.aggregateInvestmentCostBaseNominal! + snapshot.recyclingPoolNominal!,
          100_000 + year * 12 * 3_000 + cumulativeNetStrategyCash,
          0.05, `FY ${checkpoint.financialYearEnding} cost base and cash`,
        )
        if (snapshot.privateDebtNominal! > 0) {
          // Until private debt is fully recycled, all holdings are recycled.
          expectWithin(
            checkpoint.debtRecycledInvestmentMarketValueNominal,
            snapshot.investmentMarketValueNominal!, 0.05,
            `FY ${checkpoint.financialYearEnding} recycled investment value`,
          )
        } else if (dr.wealthSnapshots[index]!.privateDebtNominal === 0) {
          // After recycling finishes, distributions and benefits fund direct
          // holdings, so the recycled portfolio earns capital growth alone.
          const monthlyCapitalGrowth = (1.07 ** (1 / 12) - 1) * (1 - 0.35)
          expectWithin(
            checkpoint.debtRecycledInvestmentMarketValueNominal,
            dr.strategyTaxCheckpoints[index - 1]!.debtRecycledInvestmentMarketValueNominal *
              (1 + monthlyCapitalGrowth) ** 12,
            0.05, `FY ${checkpoint.financialYearEnding} recycled capital growth`,
          )
        }
      }
    },
  )
})

// F73S: the 900k F73L loan with no opening offset and $3,000 monthly excess
// cash, so recycling is staggered over 174–199 months instead of happening at
// opening. The F73 tax context keeps every tax effect linear at 47% (deduction,
// Stepped sale CGT and the gain difference in embedded CGT), so
// `staggeredDebtRecyclingReference` reproduces each month exactly from
// DEBT_RECYCLING §6–§16 and MODEL §12.1. The no-offset loan takes 361 payments
// (comparison month 372, 2057-07-01) in both strategies.
const f73sInput: DebtRecyclingComparisonInput = {
  ...f73Input,
  mortgage: {
    ...f73Input.mortgage,
    currentPrincipalBalance: 900_000,
    scheduledMonthlyRepaymentExcludingFees: 5_395.53,
    currentOffsetBalance: 0,
  },
  monthlyExcessCash: 3_000,
}

const f73sCases = [
  {
    label: '$25k fixed',
    strategy: { type: 'fixed', trancheNominal: 25_000 } as RecyclingTrancheStrategy,
    reference: { type: 'fixed', tranche: 25_000 } as const,
    privateDebtZeroMonth: 199,
    payoffDate: '2055-11-01',
    // month: private debt, deductible debt, pool, market value, cost base, pre-CGT wealth
    pins: new Map([
      [12, [863_581.40, 24_677.64, 11_450.29, 25_347.56, 24_782.30, -851_461.19]],
      [60, [670_816.78, 162_316.57, 22_738.35, 199_608.26, 168_616.54, -610_786.74]],
      [120, [370_842.46, 372_829.35, 26.12, 566_775.34, 409_461.81, -176_870.35]],
      [180, [102_602.17, 520_710.93, 16_986.03, 1_063_574.39, 636_074.51, 457_247.31]],
      [240, [0, 463_288.79, 0, 1_818_637.80, 908_150.17, 1_355_349.00]],
      [300, [0, 248_460.87, 0, 2_827_269.95, 1_139_334.99, 2_578_809.08]],
      [360, [0, 0, 0, 4_242_436.43, 1_376_249.75, 4_242_436.43]],
    ]),
    events: '9s:d:25 17s:d:25 25s:d:25 32s:d:25 40s:d:25 47s:d:25 54s:d:25 61s:d:25 67s:d:25 74s:d:25 80s:d:25 86s:d:25 92e:d:25 98s:d:25 104s:d:25 110s:d:25 115s:d:25 120e:d:25 126s:d:25 131s:d:25 136s:d:25 141s:d:25 146s:d:25 150e:d:25 155s:d:25 159e:d:25 164s:d:25 168s:d:25 172e:d:25 176e:d:25 181s:d:25 184e:d:25 188e:d:25 192s:d:25 196s:d:25 199e:d:25',
    // interest, deductible interest, benefit, growth, realised CGT, terminal gain, pre-CGT wealth
    terminal: [1_001_754.16, 543_857.67, 255_613.11, 3_166_937.72, 0, 3_166_937.72, 4_643_933.83],
  },
  {
    label: 'Stepped',
    strategy: { type: 'ladder' } as RecyclingTrancheStrategy,
    reference: { type: 'stepped' } as const,
    privateDebtZeroMonth: 174,
    payoffDate: '2055-03-01',
    pins: new Map([
      [12, [863_581.40, 24_677.64, 11_450.29, 25_347.56, 24_782.30, -851_461.19]],
      [60, [668_885.80, 162_048.55, 29_937.06, 183_928.24, 166_119.81, -617_069.05]],
      [120, [346_104.26, 387_915.91, 70_418.19, 426_320.14, 398_430.04, -237_281.84]],
      [180, [0, 603_664.75, 0, 975_043.22, 733_967.46, 371_378.48]],
      [240, [0, 437_806.99, 0, 1_671_166.46, 988_168.27, 1_233_359.47]],
      [300, [0, 214_089.73, 0, 2_615_517.79, 1_215_175.10, 2_401_428.05]],
      [360, [0, 0, 0, 3_986_984.49, 1_491_491.51, 3_986_984.49]],
    ]),
    // Carries (c) list the sold lower rungs after '<'. Month 73 recycles $50k
    // directly because the $25k holding bought in month 65 is not yet eligible.
    events: '9s:d:25 22s:c:50<25 24s:d:25 37s:c:100<25+50 38s:d:25 51s:c:50<25 52s:d:25 65s:c:200<25+50+100 65s:d:25 73s:d:50 86s:c:100<25+50 86s:d:25 96s:d:50 109s:c:400<25+50+100+200 109s:d:25 109s:d:50 122s:c:100<25+50 122s:d:25 122s:d:50 135s:c:200<25+50+100 135s:d:25 138e:d:50 151s:c:100<25+50 151s:d:25 155s:d:50 174s:d:125',
    terminal: [957_891.48, 550_490.06, 258_730.33, 2_907_158.34, 60_534.11, 2_778_362.37, 4_370_600.25],
  },
] as const

describe('standalone Debt Recycling staggered split-strategy trace (F73S)', () => {
  it('reconciles staggered $25k fixed and Stepped recycling against the hand reference and explains their difference', () => {
    const results = f73sCases.map((testCase) => {
      const { label } = testCase
      const result = calculateDebtRecyclingBaselineComparison({ ...f73sInput, recyclingTrancheStrategy: testCase.strategy })
      const dr = result.debtRecycle
      expect(result.comparisonDate, label).toBe('2057-07-01')
      expect(dr.monthsSimulated, label).toBe(372)
      expect(dr.totalExternalExcessCashNominal, label).toBe(372 * 3_000)
      expect(dr.mortgagePayoffDate, label).toBe(testCase.payoffDate)
      const ref = staggeredDebtRecyclingReference({
        loan: 900_000, annualRate: 0.06, scheduledRepayment: 5_395.53, monthlyExcessCash: 3_000,
        openingPool: 0, annualReturn: 0.07, months: 372, marginalRate: 0.47, strategy: testCase.reference,
      })
      expect(ref.privateDebtZeroMonth, label).toBe(testCase.privateDebtZeroMonth)
      expect(monthDate(ref.mortgagePayoffMonth!), label).toBe(testCase.payoffDate)

      // Events: same order, timing, kind, target and carry accounting (§14.4).
      expect(ref.events.map(eventCode).join(' '), label).toBe(testCase.events)
      expect(dr.recyclingEvents, label).toHaveLength(ref.events.length)
      for (const [index, expected] of ref.events.entries()) {
        const event = dr.recyclingEvents[index]!
        const eventLabel = `${label} event ${index} (${eventCode(expected)})`
        expect(event.date, eventLabel).toBe(monthDate(expected.month))
        expect(event.eventType, eventLabel).toBe(expected.kind === 'carry' ? 'ladder_rollover' : 'recycle')
        expectWithin(event.targetTrancheNominal, expected.recycledAmount, 0.01, `${eventLabel} target balance`)
        expectWithin(event.recycledAmountNominal, expected.recycledAmount - expected.linkedPrincipalReturned, 0.01, `${eventLabel} newly recycled private debt`)
        expectWithin(event.grossDebtAfterNominal ?? event.privateDebtAfterNominal + event.deductibleDebtAfterNominal,
          event.privateDebtBeforeNominal + event.deductibleDebtBeforeNominal, 0.01, `${eventLabel} gross debt unchanged`)
        if (expected.kind === 'carry') {
          expect(event.soldRungsNominal, eventLabel).toEqual(expected.soldSplitOpenings)
          expect(event.holdingMonths, eventLabel).toBeGreaterThanOrEqual(13)
          expectWithin(event.marketValueBeforeSaleNominal!, expected.saleMarketValue, 0.01, `${eventLabel} sale value`)
          expectWithin(event.costBaseBeforeSaleNominal!, expected.saleCostBase, 0.01, `${eventLabel} sale cost base`)
          expectWithin(event.realisedCgtTaxNominal!, 0.47 * (expected.saleMarketValue - expected.saleCostBase), 0.01, `${eventLabel} realised CGT`)
          expectWithin(event.linkedDeductiblePrincipalBeforeNominal!, expected.linkedPrincipalReturned, 0.01, `${eventLabel} linked principal`)
        }
      }

      // Every anniversary: balances and pre-CGT wealth; every FY: deductible interest.
      expect(dr.wealthSnapshots, label).toHaveLength(32)
      let cumulativeDeductibleInterest = 0
      for (const [index, expected] of ref.anniversaries.entries()) {
        const month = expected.month
        const snapshot = dr.wealthSnapshots[index + 1]!
        expect(snapshot.date, label).toBe(monthDate(month + 1))
        const checkpoint = dr.strategyTaxCheckpoints[index]
        if (checkpoint) {
          expect(checkpoint.financialYearEnding, label).toBe(2026 + month / 12)
          const ownerTax = checkpoint.byPerson.a!
          cumulativeDeductibleInterest += ownerTax.deductibleInterestNominal
          expectWithin(ownerTax.deductibleInterestTaxBenefitNominal, 0.47 * ownerTax.deductibleInterestNominal, 0.01, `${label} FY ${checkpoint.financialYearEnding} benefit`)
          expectWithin(cumulativeDeductibleInterest, expected.cumulativeDeductibleInterest, 0.01, `${label} month ${month} cumulative deductible interest`)
        }
        const amounts = [
          ['private debt', snapshot.privateDebtNominal!, expected.privateDebt],
          ['deductible debt', snapshot.deductibleDebtNominal!, expected.deductibleDebt],
          ['pool', snapshot.recyclingPoolNominal!, expected.pool],
          ['market value', snapshot.investmentMarketValueNominal!, expected.marketValue],
          ['cost base', snapshot.aggregateInvestmentCostBaseNominal!, expected.costBase],
          ['pre-CGT wealth', preCgtWealth(snapshot), expected.preCgtWealth],
        ] as const
        const pinned = testCase.pins.get(month)
        for (const [column, [name, actual, handWorked]] of amounts.entries()) {
          expectWithin(actual, handWorked, 0.01, `${label} month ${month} ${name} vs reference`)
          if (pinned) {
            expectWithin(handWorked, pinned[column]!, 0.01, `${label} month ${month} reference ${name} vs pin`)
            expectWithin(actual, pinned[column]!, 0.01, `${label} month ${month} engine ${name} vs pin`)
          }
        }
      }
      expect(dr.strategyTaxCheckpoints, label).toHaveLength(31)

      // Terminal ledger (§21.4): engine vs reference vs pin.
      const terminal = ref.anniversaries.at(-1)!
      expect(terminal.month, label).toBe(372)
      const ledger = [
        ['gross mortgage interest', dr.cumulativeGrossMortgageInterestNominal, terminal.cumulativeInterest],
        ['deductible interest', dr.cumulativeDeductibleInterestNominal, terminal.cumulativeDeductibleInterest],
        ['interest tax benefit', dr.cumulativeDeductibleInterestTaxBenefitNominal, terminal.cumulativeBenefit],
        ['capital growth', dr.cumulativeInvestmentCapitalGrowthNominal, terminal.cumulativeGrowth],
        ['realised CGT', dr.cumulativeRealisedCgtTaxNominal, terminal.cumulativeRealisedCgt],
        ['terminal gain', dr.investmentMarketValueNominal - dr.aggregateInvestmentCostBaseNominal, terminal.marketValue - terminal.costBase],
        ['pre-CGT wealth', dr.afterTaxStrategyWealthNominal + dr.terminalEmbeddedCgtTaxNominal, terminal.preCgtWealth],
      ] as const
      for (const [column, [name, actual, handWorked]] of ledger.entries()) {
        expectWithin(actual, handWorked, 0.01, `${label} terminal ${name} vs reference`)
        expectWithin(handWorked, testCase.terminal[column]!, 0.01, `${label} terminal reference ${name} vs pin`)
        expectWithin(actual, testCase.terminal[column]!, 0.01, `${label} terminal engine ${name} vs pin`)
      }
      expectWithin(dr.cumulativeNetOrdinaryStrategyTaxNominal, -terminal.cumulativeBenefit, 0.01, `${label} net ordinary tax is the interest benefit`)
      expect(dr.cumulativeInvestmentCashIncomeNominal, label).toBe(0)
      // Same external cash (§6.1): opening debt, 372 months of excess cash plus repayment.
      expectWithin(
        terminal.preCgtWealth,
        -900_000 + 372 * (3_000 + 5_395.53) - terminal.cumulativeInterest + terminal.cumulativeGrowth +
          terminal.cumulativeBenefit - terminal.cumulativeRealisedCgt,
        0.01, `${label} terminal pre-CGT ledger`,
      )
      return { dr, terminal }
    })

    // $25k fixed minus Stepped, each term as its contribution to after-tax wealth.
    // Stepped's larger waiting pool offsets private interest and brings payoff
    // forward 8 months, so it pays 43,862.68 less interest. That waiting cash
    // and the 60,534.11 of carry CGT forgo 7% growth: 259,779.38 less growth.
    // The smaller gain carries 182,630.41 less embedded CGT. Net: 90,703.17.
    const [fixed, stepped] = results as [typeof results[0], typeof results[0]]
    const differences = [
      ['interest', -(fixed.terminal.cumulativeInterest - stepped.terminal.cumulativeInterest), -43_862.68],
      ['capital growth', fixed.terminal.cumulativeGrowth - stepped.terminal.cumulativeGrowth, 259_779.38],
      ['interest tax benefit', fixed.terminal.cumulativeBenefit - stepped.terminal.cumulativeBenefit, -3_117.22],
      ['realised CGT', -(fixed.terminal.cumulativeRealisedCgt - stepped.terminal.cumulativeRealisedCgt), 60_534.11],
      ['pre-CGT wealth', fixed.terminal.preCgtWealth - stepped.terminal.preCgtWealth, 273_333.58],
      ['embedded CGT', -0.47 * ((fixed.terminal.marketValue - fixed.terminal.costBase) - (stepped.terminal.marketValue - stepped.terminal.costBase)), -182_630.41],
    ] as const
    for (const [name, handWorked, pin] of differences) {
      expectWithin(handWorked, pin, 0.02, `F73S $25k fixed vs Stepped ${name} difference`)
    }
    // Both terminal gains sit far above the top threshold in the zero-income
    // disposal context (§15.4), so the embedded-CGT difference is 47% of the gain difference.
    expectWithin(
      -(fixed.dr.terminalEmbeddedCgtTaxNominal - stepped.dr.terminalEmbeddedCgtTaxNominal),
      -182_630.41, 0.02, 'F73S engine embedded CGT difference',
    )
    const afterTaxDifference = fixed.dr.afterTaxStrategyWealthNominal - stepped.dr.afterTaxStrategyWealthNominal
    expectWithin(afterTaxDifference, 90_703.17, 0.02, 'F73S after-tax wealth difference')
    expectWithin(
      afterTaxDifference,
      differences.filter(([name]) => name !== 'pre-CGT wealth').reduce((total, [, value]) => total + value, 0),
      0.02, 'F73S difference is the sum of its ledger terms',
    )
  })
})

function eventCode(event: StaggeredReferenceEvent) {
  const sold = event.soldSplitOpenings.length ? `<${event.soldSplitOpenings.map((value) => value / 1_000).join('+')}` : ''
  return `${event.month}${event.boundary[0]}:${event.kind[0]}:${event.splitOpening / 1_000}${sold}`
}

// Model month m (1-based) starts on 2026-07-01 plus m − 1 months.
function monthDate(month: number) {
  const index = 2026 * 12 + 6 + month - 1
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}-01`
}
