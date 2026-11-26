import { describe, expect, it } from 'vitest'

import { calculateEmbeddedCgtTax } from '../../src/model/aggregateInvestmentCostBase'
import { calculateDebtRecyclingBaselineComparison } from '../../src/model/debtRecyclingComparison'
import { medicareRules2026_27 } from '../../src/rules/medicare/2026-27'
import { residentIncomeTaxRules2026_27 } from '../../src/rules/tax/2026-27'
import type {
  DebtRecyclingComparisonInput,
  DebtRecyclingWealthSnapshot,
} from '../../src/types/debtRecycling'

const personA = { type: 'person', personId: 'a' } as const
const personB = { type: 'person', personId: 'b' } as const
const fixed = { type: 'fixed', trancheNominal: 25_000 } as const
const stepped = { type: 'ladder' } as const

type FixtureOptions = {
  loan: number
  rate: number
  repayment: number
  openingCash: number
  monthlyCash: number
  inflation: number
} & Pick<DebtRecyclingComparisonInput, 'people'> & Partial<Pick<
  DebtRecyclingComparisonInput,
  'ownership' | 'debtRecyclingOwnership' | 'recyclingTrancheStrategy'
>>

function fixture({
  loan, rate, repayment, openingCash, monthlyCash, inflation, people,
  ownership = personA,
  debtRecyclingOwnership = personA,
  recyclingTrancheStrategy = fixed,
}: FixtureOptions): DebtRecyclingComparisonInput {
  return {
    asOfDate: '2026-07-01',
    relationshipStatus: people.length === 1 ? 'single' : 'couple',
    mortgage: {
      id: 'mortgage-1',
      name: 'Home loan',
      type: 'mortgage',
      currentPrincipalBalance: loan,
      scheduledMonthlyRepaymentExcludingFees: repayment,
      annualInterestRate: rate,
      annualFees: 0,
      repaymentType: 'principalAndInterest',
      currentOffsetBalance: openingCash,
      minimumRingfencedOffsetBalance: 0,
      prioritiseOffsetDuringAccumulation: false,
      mortgageAtRetirement: 'continue_repayments',
    },
    monthlyExcessCash: monthlyCash,
    people,
    ownership,
    debtRecyclingOwnership,
    recyclingTrancheStrategy,
    assumptions: {
      nonSuperNominalReturnAfterFeesBeforeTax: 0.07,
      incomeReturnShare: 0.35,
      frankingCreditRate: 0.3,
      inflation,
    },
  }
}

function snapshotMortgageDebt(snapshot: DebtRecyclingWealthSnapshot) {
  return snapshot.mortgageDebtNominal ??
    (snapshot.privateDebtNominal! + snapshot.deductibleDebtNominal!)
}

function comparableSnapshot(snapshot: DebtRecyclingWealthSnapshot) {
  return {
    date: snapshot.date,
    afterTaxWealthNominal: snapshot.afterTaxWealthNominal,
    afterTaxWealthReal: snapshot.afterTaxWealthReal,
    cashOffsetNominal: snapshot.cashOffsetNominal ?? snapshot.recyclingPoolNominal,
    investmentMarketValueNominal: snapshot.investmentMarketValueNominal,
    aggregateInvestmentCostBaseNominal: snapshot.aggregateInvestmentCostBaseNominal,
    embeddedCgtTaxNominal: snapshot.embeddedCgtTaxNominal,
    mortgageDebtNominal: snapshotMortgageDebt(snapshot),
  }
}

function expectWithin(actual: number, expected: number, tolerance: number, label: string) {
  expect(Math.abs(actual - expected), `${label}: ${actual} vs ${expected}`).toBeLessThan(tolerance)
}

const single = [{ personId: 'a', taxableNonInvestmentIncome: 150_000 }]

describe('standalone debt recycling acceptance', () => {
  it('keeps all strategies equal with no external excess or opening cash (§26.2)', () => {
    const { offset, directInvest, debtRecycle, baselineMortgagePayoffDate, comparisonDate } =
      calculateDebtRecyclingBaselineComparison(fixture({
        loan: 100_000, rate: 0.06, repayment: 2_000, openingCash: 0, monthlyCash: 0,
        inflation: 0.025, people: single,
      }))

    expect(baselineMortgagePayoffDate).toBe('2031-04-01')
    expect(comparisonDate).toBe('2031-07-01')
    const offsetSnapshots = offset.wealthSnapshots.map(comparableSnapshot)
    for (const result of [directInvest, debtRecycle]) {
      expectWithin(result.afterTaxStrategyWealthNominal, offset.afterTaxStrategyWealthNominal,
        1e-6, result.strategy)
      expect(result.wealthSnapshots.map(comparableSnapshot), result.strategy).toEqual(offsetSnapshots)
    }
    for (const result of [offset, directInvest, debtRecycle]) {
      expect(result.monthsSimulated).toBe(60)
      expect(result.mortgagePayoffDate).toBe(baselineMortgagePayoffDate)
      expect(result.totalExternalExcessCashNominal).toBe(0)
      expect(result.wealthSnapshots).toHaveLength(6)
      for (const snapshot of result.wealthSnapshots) {
        if (snapshot.date < result.mortgagePayoffDate) {
          expect(snapshot.investmentMarketValueNominal, `${result.strategy} ${snapshot.date}`).toBe(0)
        }
      }
      expect(result.investmentMarketValueNominal).toBeGreaterThan(0)
    }
    expect(debtRecycle.recyclingEvents).toEqual([])
    expect(debtRecycle.totalRecycledNominal).toBe(0)
    expect(debtRecycle.cumulativeDeductibleInterestNominal).toBe(0)
  })

  it('produces no offset interest savings or deduction benefit at a zero mortgage rate (§26.4)', () => {
    const { offset, directInvest, debtRecycle, baselineMortgagePayoffDate, comparisonDate } =
      calculateDebtRecyclingBaselineComparison(fixture({
        loan: 120_000, rate: 0, repayment: 2_000, openingCash: 0, monthlyCash: 1_000,
        inflation: 0, people: single,
      }))

    expect(debtRecycle.cumulativeDeductibleInterestNominal).toBe(0)
    expect(debtRecycle.cumulativeDeductibleInterestTaxBenefitNominal).toBe(0)
    expect(debtRecycle.cumulativeGrossMortgageInterestNominal).toBe(0)
    expect(debtRecycle.strategyTaxCheckpoints.map(({ financialYearEnding }) => financialYearEnding))
      .toEqual([2027, 2028, 2029, 2030, 2031])
    for (const { byPerson } of debtRecycle.strategyTaxCheckpoints) {
      expect(byPerson.a!.deductibleInterestNominal).toBe(0)
      expect(byPerson.a!.deductibleInterestTaxBenefitNominal).toBe(0)
    }
    expect(offset.mortgagePayoffDate).toBe(baselineMortgagePayoffDate)
    expect(baselineMortgagePayoffDate).toBe('2031-06-01')
    expect(offset.mortgagePayoffDate).toBe('2031-06-01')
    expect(comparisonDate).toBe('2031-07-01')
    for (const result of [offset, directInvest, debtRecycle]) {
      expect(result.wealthSnapshots.slice(1).map(({ date }) => date)).toEqual([
        '2027-07-01', '2028-07-01', '2029-07-01', '2030-07-01', '2031-07-01',
      ])
      const expectedDebt = [96_000, 72_000, 48_000, 24_000, 0]
      for (const [index, snapshot] of result.wealthSnapshots.slice(1).entries()) {
        expectWithin(snapshotMortgageDebt(snapshot), expectedDebt[index]!, 1e-6,
          `${result.strategy} ${snapshot.date} mortgage debt`)
      }
    }
  })

  it.each([
    { approach: '$25k fixed', recyclingTrancheStrategy: fixed, drOwner: personA, swappedDrOwner: personB },
    { approach: '$25k fixed', recyclingTrancheStrategy: fixed, drOwner: personB, swappedDrOwner: personA },
    { approach: 'Stepped', recyclingTrancheStrategy: stepped, drOwner: personA, swappedDrOwner: personB },
    { approach: 'Stepped', recyclingTrancheStrategy: stepped, drOwner: personB, swappedDrOwner: personA },
  ])('preserves $approach outcomes when swapping Direct and DR owners (first DR owner $drOwner.personId, §26.5)',
    ({ recyclingTrancheStrategy, drOwner, swappedDrOwner }) => {
      const input = fixture({
        loan: 300_000, rate: 0.06, repayment: 2_500, openingCash: 20_000, monthlyCash: 1_500,
        inflation: 0.025,
        people: [
          { personId: 'a', taxableNonInvestmentIncome: 120_000 },
          { personId: 'b', taxableNonInvestmentIncome: 120_000 },
        ],
        recyclingTrancheStrategy,
      })
      const original = calculateDebtRecyclingBaselineComparison({
        ...input, ownership: personA, debtRecyclingOwnership: drOwner,
      })
      const swapped = calculateDebtRecyclingBaselineComparison({
        ...input, ownership: personB, debtRecyclingOwnership: swappedDrOwner,
      })

      for (const strategy of ['offset', 'directInvest', 'debtRecycle'] as const) {
        expectWithin(original[strategy].afterTaxStrategyWealthNominal, swapped[strategy].afterTaxStrategyWealthNominal,
          1e-6, `${strategy} after-tax wealth`)
        expectWithin(original[strategy].terminalEmbeddedCgtTaxNominal, swapped[strategy].terminalEmbeddedCgtTaxNominal,
          1e-6, `${strategy} terminal embedded CGT`)
      }
      expectWithin(original.debtRecycle.cumulativeDeductibleInterestNominal,
        swapped.debtRecycle.cumulativeDeductibleInterestNominal, 1e-6, 'deductible interest')
      expectWithin(original.debtRecycle.cumulativeDeductibleInterestTaxBenefitNominal,
        swapped.debtRecycle.cumulativeDeductibleInterestTaxBenefitNominal, 1e-6, 'deductible interest benefit')

      const checkpoints = original.debtRecycle.strategyTaxCheckpoints
      const swappedCheckpoints = swapped.debtRecycle.strategyTaxCheckpoints
      expect(checkpoints.length).toBeGreaterThan(0)
      expect(swappedCheckpoints).toHaveLength(checkpoints.length)
      for (const [index, checkpoint] of checkpoints.entries()) {
        const swappedCheckpoint = swappedCheckpoints[index]!
        expect(checkpoint.financialYearEnding).toBe(swappedCheckpoint.financialYearEnding)
        expect(checkpoint.throughMonth).toBe(swappedCheckpoint.throughMonth)
        expect(checkpoint.byPerson.a, checkpoint.throughMonth).toEqual(swappedCheckpoint.byPerson.b)
        expect(checkpoint.byPerson.b, checkpoint.throughMonth).toEqual(swappedCheckpoint.byPerson.a)
      }
    })

  it('taxes a $400k embedded joint gain on each owner’s $200k share (§26.6)', () => {
    const people = [
      { personId: 'a', taxableNonInvestmentIncome: 0 },
      { personId: 'b', taxableNonInvestmentIncome: 0 },
    ]
    const rules = {
      relationshipStatus: 'couple',
      taxRules: residentIncomeTaxRules2026_27,
      medicareRules: medicareRules2026_27,
    } as const
    // These cost bases are unindexed at zero inflation. Each joint owner
    // has half the market value and half the cost base of the sole owner.
    const half = { marketValueNominal: 250_000, aggregateCostBaseNominal: 50_000 }
    const joint = calculateEmbeddedCgtTax({ a: half, b: half }, people, rules)
    const sole = calculateEmbeddedCgtTax({
      a: { marketValueNominal: 500_000, aggregateCostBaseNominal: 100_000 },
    }, people, rules)

    expect(joint.taxableRealGainNominal).toBe(400_000)
    expect(sole.taxableRealGainNominal).toBe(400_000)
    // Joint: 2 × (max(55,870, 60,000) + 4,000).
    // Sole: max(145,870, 120,000) + 8,000.
    expectWithin(joint.cgtTaxNominal, 128_000.00, 0.01, 'joint embedded CGT')
    expectWithin(sole.cgtTaxNominal, 153_870.00, 0.01, 'sole embedded CGT')
    expect(joint.cgtTaxNominal).toBeLessThan(sole.cgtTaxNominal)
  })

  it('attributes deductions to DR owner A and non-borrowed income to Direct owner B (§26.16)', () => {
    const input = fixture({
      loan: 400_000, rate: 0.06, repayment: 4_000, openingCash: 400_000, monthlyCash: 0,
      inflation: 0,
      people: [
        { personId: 'a', taxableNonInvestmentIncome: 300_000 },
        { personId: 'b', taxableNonInvestmentIncome: 60_000 },
      ],
      ownership: personB,
      debtRecyclingOwnership: personA,
    })
    const { debtRecycle: directB } = calculateDebtRecyclingBaselineComparison(input)
    const { debtRecycle: directA } = calculateDebtRecyclingBaselineComparison({
      ...input, ownership: personA,
    })

    expect(directB.totalRecycledNominal).toBe(400_000)
    expect(directB.recyclingEvents).toHaveLength(16)
    for (const event of directB.recyclingEvents) {
      expect(event.date).toBe('2026-07-01')
    }
    expect(directA.totalRecycledNominal).toBe(directB.totalRecycledNominal)
    expect(directA.cumulativeDeductibleInterestNominal).toBe(directB.cumulativeDeductibleInterestNominal)
    expect(directB.strategyTaxCheckpoints[0]?.financialYearEnding).toBe(2027)
    expect(directA.strategyTaxCheckpoints).toHaveLength(directB.strategyTaxCheckpoints.length)
    let interestForA = 0
    for (const [index, { financialYearEnding, byPerson }] of directB.strategyTaxCheckpoints.entries()) {
      const allA = directA.strategyTaxCheckpoints[index]!
      expect(allA.financialYearEnding).toBe(financialYearEnding)
      expect(byPerson.b!.deductibleInterestNominal, `FY ${financialYearEnding}`).toBe(0)
      expect(byPerson.b!.deductibleInterestTaxBenefitNominal, `FY ${financialYearEnding}`).toBe(0)
      expect(byPerson.b!.grossedUpInvestmentIncomeNominal, `FY ${financialYearEnding}`).toBeGreaterThan(0)
      expect(allA.byPerson.b!.grossedUpInvestmentIncomeNominal, `FY ${financialYearEnding}`).toBe(0)
      expect(allA.byPerson.a!.deductibleInterestNominal, `FY ${financialYearEnding}`)
        .toBe(byPerson.a!.deductibleInterestNominal)
      interestForA += byPerson.a!.deductibleInterestNominal
    }
    expectWithin(interestForA, directB.cumulativeDeductibleInterestNominal, 1e-6, 'interest attributed to A')
    expect(directB.afterTaxStrategyWealthNominal).toBeGreaterThan(directA.afterTaxStrategyWealthNominal)
  })
})
