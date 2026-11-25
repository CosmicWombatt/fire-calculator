import { describe, expect, it, vi } from 'vitest'

import * as investments from '../../src/model/aggregateInvestmentCostBase'
import { calculateDebtRecyclingBaselineComparison } from '../../src/model/debtRecyclingComparison'
import { calculateDebtRecyclingScenarioMatrix } from '../../src/model/debtRecyclingScenarioMatrix'
import { medicareRules2026_27 } from '../../src/rules/medicare/2026-27'
import { residentIncomeTaxRules2026_27 } from '../../src/rules/tax/2026-27'
import type {
  DebtRecyclingComparisonInput,
  StandaloneDebtRecyclingResult,
} from '../../src/types/debtRecycling'

type FixtureOptions = {
  loan?: number
  repayment?: number
  openingCash?: number
  monthlyCash?: number
  annualGrowth?: number
  inflation?: number
  strategy?: DebtRecyclingComparisonInput['recyclingTrancheStrategy']
  income?: number
}

// Adapt the July 2026 zero-interest fixture in debtRecycleScenario.test.ts.
// With no investment income, returns cannot fund a second pass within a month.
function fixture({
  loan = 100_000,
  repayment = 10_000,
  openingCash = 0,
  monthlyCash = 10_000,
  annualGrowth = 0,
  inflation = 0,
  strategy = { type: 'fixed', trancheNominal: 25_000 },
  income = 0,
}: FixtureOptions = {}): DebtRecyclingComparisonInput {
  return {
    asOfDate: '2026-07-01',
    relationshipStatus: 'single',
    mortgage: {
      id: 'mortgage-1',
      name: 'Home loan',
      type: 'mortgage',
      currentPrincipalBalance: loan,
      scheduledMonthlyRepaymentExcludingFees: repayment,
      annualInterestRate: 0,
      annualFees: 0,
      repaymentType: 'principalAndInterest',
      currentOffsetBalance: openingCash,
      minimumRingfencedOffsetBalance: 0,
      prioritiseOffsetDuringAccumulation: false,
      mortgageAtRetirement: 'continue_repayments',
    },
    monthlyExcessCash: monthlyCash,
    people: [{ personId: 'a', taxableNonInvestmentIncome: income }],
    ownership: { type: 'person', personId: 'a' },
    debtRecyclingOwnership: { type: 'person', personId: 'a' },
    recyclingTrancheStrategy: strategy,
    assumptions: {
      nonSuperNominalReturnAfterFeesBeforeTax: annualGrowth,
      incomeReturnShare: 0,
      frankingCreditRate: 0,
      inflation,
    },
  }
}

const stepped = { type: 'ladder' } as const
const fixedSizes = [25_000, 50_000, 100_000, 200_000] as const
const topOwnerCgtRate = residentIncomeTaxRules2026_27.residentRates.value.at(-1)!.marginalRate +
  medicareRules2026_27.levyRate.value

function expectNoVoluntarySales(result: StandaloneDebtRecyclingResult) {
  // The event history and cumulative totals cover every simulated month.
  expect(result.recyclingEvents.length).toBeGreaterThan(0)
  for (const event of result.recyclingEvents) {
    expect(event.eventType, event.date).toBe('recycle')
    expect(event.soldHoldingCount, event.date).toBeUndefined()
    expect(event.marketValueBeforeSaleNominal, event.date).toBeUndefined()
    expect(event.realisedCgtTaxNominal, event.date).toBeUndefined()
  }
  expect(result.ladderRolloverCount).toBe(0)
  expect(result.cumulativeRealisedGainNominal).toBe(0)
  expect(result.cumulativeRealisedCgtTaxNominal).toBe(0)
  expect(result.terminalEmbeddedCgtTaxNominal).toBeGreaterThan(0)
}

function buyAndHoldInput() {
  return fixture({ loan: 240_000, openingCash: 200_000, annualGrowth: 0.12 })
}

const fixedResidualOptions = { loan: 60_000, repayment: 12_000, monthlyCash: 5_000 }

// §10 and §14.4: with zero interest, each split follows the same remaining
// principal fraction (400,000 - 1,000m) / 400,000 before month m's repayment.
const secondRungPrincipal = 50_000 * (400_000 - 11_000) / 400_000

function mixedAgeCarryInput(monthlyGrowth: number, openingPoolAfterFirstRung: number) {
  return fixture({
    loan: 400_000,
    repayment: 1_000,
    openingCash: 25_000 + openingPoolAfterFirstRung,
    monthlyCash: 1_000,
    annualGrowth: (1 + monthlyGrowth) ** 12 - 1,
    income: 200_000,
    strategy: stepped,
  })
}

function mixedAgeCarryAmounts(month: number, monthlyGrowth: number) {
  // The $25k holding starts at opening (month 0). The $50k split is funded
  // in month 11 at 50,000 × 389/400 = $48,625. At the start of month m the
  // two holdings have earned m and m - 11 months of growth, respectively.
  const costBase = 25_000 + secondRungPrincipal
  const proceeds = 25_000 * (1 + monthlyGrowth) ** month +
    secondRungPrincipal * (1 + monthlyGrowth) ** (month - 11)
  // At $200k salary the owner is in the top bracket before either gain.
  // §15.4 uses the full gain at 45% income tax plus 2% Medicare.
  const tax = (proceeds - costBase) * topOwnerCgtRate
  const target = 100_000 * (400_000 - 1_000 * month) / 400_000
  return { proceeds, tax, target }
}

const shortGrowth = 0.01
const shortBoundary = mixedAgeCarryAmounts(24, shortGrowth)
// At month 24 the target is $94,000 and net proceeds are $80,757.820546….
// Twenty-five $1,000 deposits, less the $48,625 second purchase, leave
// $13,242.169453… in the pool when opening leftover cash is $36,867.169453….
// Thus pool + net sale proceeds = $93,999.99. Keep the inputs unrounded.
const mixedOpeningPool = shortBoundary.target - 0.01 -
  (shortBoundary.proceeds - shortBoundary.tax) + secondRungPrincipal - 25_000

describe('standalone debt recycling structure', () => {
  it('keeps each fixed approach buy and hold over the full horizon', () => {
    const sale = vi.spyOn(investments, 'sellAndRebuyInvestment')
    try {
      for (const trancheNominal of fixedSizes) {
        const result = calculateDebtRecyclingBaselineComparison({
          ...buyAndHoldInput(),
          recyclingTrancheStrategy: { type: 'fixed', trancheNominal },
        }).debtRecycle
        expect(result.monthsSimulated).toBe(24)
        expectNoVoluntarySales(result)
      }
      expect(sale).not.toHaveBeenCalled()
    } finally {
      sale.mockRestore()
    }
  })

  it('rules out voluntary sales in every non-Stepped couple matrix case', () => {
    const input = buyAndHoldInput()
    const sale = vi.spyOn(investments, 'sellAndRebuyInvestment')
    try {
      // Even the $200k approach invests at opening, with private debt left
      // to recycle. Stepped funds all its standard rungs at opening, leaving
      // only the residual, which cannot trigger a carry.
      const matrix = calculateDebtRecyclingScenarioMatrix({
        ...input,
        relationshipStatus: 'couple',
        people: [
          { personId: 'a', taxableNonInvestmentIncome: 180_000 },
          { personId: 'b', taxableNonInvestmentIncome: 60_000 },
        ],
      })
      const fixedCases = matrix.debtRecycle.cases.filter(({ trancheStrategy }) => trancheStrategy.type === 'fixed')
      expect(fixedCases).toHaveLength(36)
      for (const { result } of fixedCases) expectNoVoluntarySales(result)
      expect(matrix.offset.cases).toHaveLength(3)
      expect(matrix.directInvest.cases).toHaveLength(3)
      for (const { result } of [...matrix.offset.cases, ...matrix.directInvest.cases]) {
        expect(result.monthsSimulated).toBe(24)
        expect(result.investmentMarketValueNominal).toBeGreaterThan(0)
        expect(result.cumulativeRealisedGainNominal).toBe(0)
        expect(result.cumulativeRealisedCgtTaxNominal).toBe(0)
      }
      expect(sale).not.toHaveBeenCalled()
    } finally {
      sale.mockRestore()
    }
  })

  it('directly compares the four remaining fully funded Stepped boundary partitions', () => {
    const boundaries = [
      // §14.3: $200k = $25k + $50k + $125k residual (a $100k rung would repeat $25k).
      [200_000, [25_000, 50_000, 125_000]],
      // §14.3: $400k = $25k + $50k + $100k + $225k residual (a $200k rung would repeat $25k).
      [400_000, [25_000, 50_000, 100_000, 225_000]],
      // §14.3: $423k = $25k + $50k + $100k + $200k + $48k residual.
      [423_000, [25_000, 50_000, 100_000, 200_000, 48_000]],
      // §14.3: $929k = $25k + $50k + $100k + $200k + $400k + $154k residual.
      [929_000, [25_000, 50_000, 100_000, 200_000, 400_000, 154_000]],
    ] as const
    for (const [loan, partition] of boundaries) {
      const input = fixture({ loan, openingCash: loan, monthlyCash: 0, strategy: stepped })
      const { debtRecycle: result } = calculateDebtRecyclingBaselineComparison(input)
      expect(result.plannedLoanSplits.map((split) => split.openingNominal)).toEqual(partition)
      expect(result.loanSplitsRequired).toBe(partition.length)
      expect(result.recyclingEvents.map(({ date, eventType, targetTrancheNominal }) =>
        [date, eventType, targetTrancheNominal],
      )).toEqual(partition.map((amount) => [input.asOfDate, 'recycle', amount]))
      expect(result.totalRecycledNominal).toBe(loan)
    }
  })

  it('waits for the youngest required Stepped holding and conserves after-tax carry proceeds', () => {
    const monthlyGrowth = 0.013
    const result = calculateDebtRecyclingBaselineComparison(
      mixedAgeCarryInput(monthlyGrowth, mixedOpeningPool),
    ).debtRecycle

    // June 2027 (m=11): cash is $48,867.169453… after 12 deposits, enough
    // for $48,625. The prior month's $47,867.169453… could not fund $48,750.
    expect(result.recyclingEvents.slice(0, 2)).toMatchObject([
      { date: '2026-07-01', eventType: 'recycle', plannedSplitId: 'stepped-25000' },
      { date: '2027-06-01', eventType: 'recycle', plannedSplitId: 'stepped-50000' },
    ])
    expect(result.recyclingEvents[1]!.recycledAmountNominal).toBeCloseTo(secondRungPrincipal, 9)

    // June 2028 (m=23): the holdings are 23 and 12 months old. The
    // $82,528.953574… after tax plus $12,242.169453… already exceed $94,250.
    const tooYoung = mixedAgeCarryAmounts(23, monthlyGrowth)
    const junePool = mixedOpeningPool + 24_000 - secondRungPrincipal
    expect(junePool + tooYoung.proceeds - tooYoung.tax).toBeGreaterThan(tooYoung.target)
    expect(result.recyclingEvents.filter(({ date }) => date === '2028-06-01')).toEqual([])
    const openingJuly = result.wealthSnapshots.find(({ date }) => date === '2028-07-01')!
    expect(openingJuly.activeLadderHoldingCount).toBe(2)
    expect(openingJuly.recyclingPoolNominal).toBeCloseTo(junePool, 9)
    expect(openingJuly.deductibleDebtNominal).toBeCloseTo(75_000 * 376 / 400, 9)

    // July 2028 (m=24): ages are 24 and 13 months, so both can be sold.
    // $91,600.436265… gross less $8,448.455044… tax leaves $83,151.981220….
    const expected = mixedAgeCarryAmounts(24, monthlyGrowth)
    const carry = result.recyclingEvents[2]!
    expect(carry).toMatchObject({
      date: '2028-07-01',
      eventType: 'ladder_rollover',
      plannedSplitId: 'stepped-100000',
      holdingMonths: 13,
      soldHoldingCount: 2,
      soldRungsNominal: [25_000, 50_000],
    })
    expect(carry.targetTrancheNominal).toBeCloseTo(expected.target, 9)
    expect(carry.marketValueBeforeSaleNominal).toBeCloseTo(expected.proceeds, 9)
    expect(carry.realisedCgtTaxNominal).toBeCloseTo(expected.tax, 9)
    // The net newly recycled debt excludes the $75k × 376/400 of linked
    // principal restored to private character before funding the target.
    expect(carry.recycledAmountNominal).toBeCloseTo(expected.target - 75_000 * 376 / 400, 9)
    const amountCarried = carry.targetTrancheNominal -
      (carry.recyclingPoolBeforeNominal - carry.recyclingPoolAfterNominal)
    expect(Math.abs(carry.marketValueBeforeSaleNominal! - carry.realisedCgtTaxNominal! -
      amountCarried)).toBeLessThanOrEqual(1e-9)
    expect(carry.afterTaxSaleProceedsNominal).toBeCloseTo(amountCarried, 9)
    expect(carry.grossDebtAfterNominal).toBe(carry.grossDebtBeforeNominal)
  })

  it('rejects a multi-rung Stepped carry a cent short after tax', () => {
    const result = calculateDebtRecyclingBaselineComparison(
      mixedAgeCarryInput(shortGrowth, mixedOpeningPool),
    ).debtRecycle
    expect(result.recyclingEvents.slice(0, 2)).toMatchObject([
      { date: '2026-07-01', eventType: 'recycle', plannedSplitId: 'stepped-25000' },
      { date: '2027-06-01', eventType: 'recycle', plannedSplitId: 'stepped-50000' },
    ])

    // Both July holdings are eligible (24 and 13 months). Pretax proceeds
    // would clear $94k with the pool, but the full CGT leaves a $0.01 gap.
    const poolInJuly = mixedOpeningPool + 25_000 - secondRungPrincipal
    expect(poolInJuly + shortBoundary.proceeds).toBeGreaterThan(shortBoundary.target)
    expect(shortBoundary.target -
      (poolInJuly + shortBoundary.proceeds - shortBoundary.tax)).toBeCloseTo(0.01, 9)
    expect(result.recyclingEvents.filter(({ date }) => date === '2028-07-01')).toEqual([])

    // In August the same two rungs can carry after another $1k deposit.
    // The intact pool and two unsold holdings include the whole skipped month.
    const carry = result.recyclingEvents[2]!
    const august = mixedAgeCarryAmounts(25, shortGrowth)
    expect(carry).toMatchObject({
      date: '2028-08-01',
      eventType: 'ladder_rollover',
      soldRungsNominal: [25_000, 50_000],
      holdingMonths: 14,
    })
    expect(carry.recyclingPoolBeforeNominal).toBeCloseTo(poolInJuly + 1_000, 9)
    expect(carry.marketValueBeforeSaleNominal).toBeCloseTo(august.proceeds, 9)
    expect(carry.realisedCgtTaxNominal).toBeCloseTo(august.tax, 9)
    expect(carry.deductibleDebtBeforeNominal).toBeCloseTo(75_000 * 375 / 400, 9)
    expect(result.cumulativeRealisedCgtTaxNominal).toBeCloseTo(
      result.recyclingEvents.reduce((total, event) => total + (event.realisedCgtTaxNominal ?? 0), 0),
      9,
    )
  })

  it('indexes the cost base of a realised Stepped carry at three percent inflation', () => {
    const result = calculateDebtRecyclingBaselineComparison(fixture({
      loan: 200_000,
      repayment: 1_000,
      openingCash: 25_000,
      monthlyCash: 25_000 / 13,
      annualGrowth: 1.01 ** 12 - 1,
      inflation: 0.03,
      income: 200_000,
      strategy: stepped,
    })).debtRecycle
    const carries = result.recyclingEvents.filter(({ eventType }) => eventType === 'ladder_rollover')

    // §14.4: the July 2026 parcel can first sell in August 2027 (13 months).
    // §15.4 and MODEL §7.9.4: $25,000 × 1.01^13 = $28,452.332010…;
    // index cost base to $25,000 × 1.03^(13/12) = $25,813.506446….
    // The full $2,638.825564… gain stacks on $200k salary, so the 47%
    // combined incremental rate gives $1,240.248015… of tax.
    const proceeds = 25_000 * 1.01 ** 13
    const indexedCostBase = 25_000 * 1.03 ** (13 / 12)
    const taxableGain = proceeds - indexedCostBase
    expect(carries).toHaveLength(1)
    expect(carries[0]).toMatchObject({ date: '2027-08-01', holdingMonths: 13 })
    expect(carries[0]!.marketValueBeforeSaleNominal).toBeCloseTo(proceeds, 8)
    expect(carries[0]!.costBaseBeforeSaleNominal).toBeCloseTo(indexedCostBase, 8)
    expect(result.cumulativeRealisedGainNominal).toBeCloseTo(taxableGain, 8)
    expect(carries[0]!.realisedCgtTaxNominal).toBeCloseTo(taxableGain * topOwnerCgtRate, 8)
    expect(result.cumulativeRealisedCgtTaxNominal).toBeCloseTo(taxableGain * topOwnerCgtRate, 8)
  })

  it('keeps the opening Stepped split count through carries and Direct purchases', () => {
    const result = calculateDebtRecyclingBaselineComparison(
      mixedAgeCarryInput(0.013, mixedOpeningPool),
    ).debtRecycle
    // §14.1 fixes the count at the four opening splits. The first carry
    // replaces two active splits with one. Later recycling and carries
    // change the active count only by the number of splits reclassified.
    expect(result.plannedLoanSplits.map(({ openingNominal }) => openingNominal)).toEqual([
      25_000, 50_000, 100_000, 225_000,
    ])
    expect(result.loanSplitsRequired).toBe(4)
    expect(result.recyclingEvents.slice(0, 3).map((event) => [
      event.activeInvestmentLoanSplitsBefore, event.activeInvestmentLoanSplitsAfter,
    ])).toEqual([[0, 1], [1, 2], [2, 1]])
    const plannedIds = result.plannedLoanSplits.map(({ splitId }) => splitId)
    let activeSplits = 0
    for (const event of result.recyclingEvents) {
      expect(plannedIds).toContain(event.plannedSplitId)
      expect(event.activeInvestmentLoanSplitsBefore).toBe(activeSplits)
      activeSplits += 1 - (event.soldHoldingCount ?? 0)
      expect(event.activeInvestmentLoanSplitsAfter).toBe(activeSplits)
    }
    expect(result.maximumInvestmentLoanSplits).toBe(4)
    // The terminal aggregate includes both holdings even after the separate
    // Stepped parcels were released into buy-and-hold (§15.2).
    const recycledValue = result.strategyTaxCheckpoints.at(-1)!.debtRecycledInvestmentMarketValueNominal
    expect(recycledValue).toBeGreaterThan(0)
    expect(result.investmentMarketValueNominal - recycledValue).toBeGreaterThan(0)
    expect(result.wealthSnapshots.at(-1)!.activeLadderHoldingCount).toBe(0)
  })

  it('starts recycling no later with the smaller fixed tranche on matched inputs', () => {
    const input = fixture()
    const smaller = calculateDebtRecyclingBaselineComparison(input).debtRecycle
    const larger = calculateDebtRecyclingBaselineComparison({
      ...input,
      recyclingTrancheStrategy: { type: 'fixed', trancheNominal: 50_000 },
    }).debtRecycle
    // September: $30k pool funds $25k × 80/100. October is the first
    // time the larger split fits ($40k pool against $50k × 70/100).
    expect(smaller.recyclingEvents[0]?.date).toBe('2026-09-01')
    expect(larger.recyclingEvents[0]?.date).toBe('2026-10-01')
    expect(smaller.firstRecyclingDate! <= larger.firstRecyclingDate!).toBe(true)
  })

  it('bounds every fixed and Stepped recycle by its remaining split principal', () => {
    const fixed = calculateDebtRecyclingBaselineComparison(fixture(fixedResidualOptions)).debtRecycle
    const ladder = calculateDebtRecyclingBaselineComparison(fixture({
      loan: 200_000,
      monthlyCash: 40_000,
      strategy: stepped,
    })).debtRecycle
    // §10: zero interest gives an opening-balance fraction of (L - m × P)/L
    // before payment m, even as the purpose of individual splits changes.
    const cases = [
      // September: $15k pool funds the first $25k × 36/60 split.
      // November: $10k funds $25k × 12/60 and $10k × 12/60.
      { result: fixed, events: [
        ['2026-09-01', 'fixed-25000-1', 15_000],
        ['2026-11-01', 'fixed-25000-2', 5_000],
        ['2026-11-01', 'fixed-25000-residual', 2_000],
      ] },
      // July: $25k. August: $50k × 190/200. November: the pool first
      // funds the $125k residual at $125k × 160/200 = $100k.
      { result: ladder, events: [
        ['2026-07-01', 'stepped-25000', 25_000],
        ['2026-08-01', 'stepped-50000', 47_500],
        ['2026-11-01', 'stepped-residual', 100_000],
      ] },
    ] as const
    for (const { result, events } of cases) {
      expect(result.recyclingEvents.map(({ date, plannedSplitId }) =>
        [date, plannedSplitId],
      )).toEqual(events.map(([date, id]) => [date, id]))
      result.recyclingEvents.forEach((event, index) => {
        const principal = events[index]![2]
        expect(event.eventType).toBe('recycle')
        expect(event.recycledAmountNominal - principal).toBeLessThanOrEqual(1e-9)
        expect(event.targetTrancheNominal).toBeCloseTo(principal, 9)
        expect(event.privateDebtAfterNominal).toBeGreaterThanOrEqual(0)
      })
      const final = result.recyclingEvents.at(-1)!
      expect(final.recycledAmountNominal).toBeCloseTo(events.at(-1)![2], 9)
      expect(final.recycledAmountNominal).toBe(final.privateDebtBeforeNominal)
      expect(final.privateDebtAfterNominal).toBe(0)
    }
  })

  it('attributes every contribution after private debt is exhausted to Direct holdings', () => {
    const input = fixture(fixedResidualOptions)
    const contribute = vi.spyOn(investments, 'contributeToInvestment')
    try {
      const { debtRecycle: result } = calculateDebtRecyclingBaselineComparison({
        ...input,
        relationshipStatus: 'couple',
        people: [...input.people, { personId: 'b', taxableNonInvestmentIncome: 0 }],
        debtRecyclingOwnership: { type: 'person', personId: 'b' },
      })
      const firstRecycledPurchase = contribute.mock.calls.findIndex(
        ([, , owner]) => owner.type === 'person' && owner.personId === 'b',
      )
      // Comparison runs the baseline strategies first. The first b-owned
      // purchase starts the DR contributions since both baselines use a.
      expect(firstRecycledPurchase).toBeGreaterThanOrEqual(0)
      const drPurchases = contribute.mock.calls.slice(firstRecycledPurchase)
      // November's $5k and $2k recycles leave $3k in the pool for Direct.
      // The mortgage pays off that month. December through June each add
      // $5k of excess cash and the released $12k repayment to Direct.
      const contributionAmounts = [3_000, ...Array<number>(7).fill(17_000)]
      expect(drPurchases.slice(0, 3).map(([, amount, owner]) => [amount, owner])).toEqual(
        [15_000, 5_000, 2_000].map((amount) => [amount, { type: 'person', personId: 'b' }]),
      )
      const directPurchases = drPurchases.slice(3)
      expect(directPurchases).toHaveLength(contributionAmounts.length)
      let directCostBase = 0
      directPurchases.forEach(([state, amount, owner], index) => {
        const expectedAmount = contributionAmounts[index]!
        const updatedState = contribute.mock.results[firstRecycledPurchase + 3 + index]!.value
        expect(owner).toEqual({ type: 'person', personId: 'a' })
        expect(amount).toBeCloseTo(expectedAmount, 9)
        expect(state.a!.aggregateCostBaseNominal).toBeCloseTo(directCostBase, 9)
        directCostBase += expectedAmount
        expect(updatedState.a.aggregateCostBaseNominal).toBeCloseTo(directCostBase, 9)
      })

      expect(result.recyclingEvents).toHaveLength(3)
      expect(result.recyclingEvents.at(-1)).toMatchObject({
        date: '2026-11-01',
        privateDebtAfterNominal: 0,
        deductibleDebtAfterNominal: 12_000,
      })
      expect(result.mortgagePayoffDate).toBe('2026-11-01')
      expect(result.deductibleDebtNominal).toBe(0)
      // Zero returns and inflation make the recycled market value equal to
      // its cost base. The three recycled purchases established $22k.
      expect(result.strategyTaxCheckpoints.at(-1)!.debtRecycledInvestmentMarketValueNominal).toBeCloseTo(22_000, 9)
      expect(result.aggregateInvestmentCostBaseNominal).toBeCloseTo(22_000 + directCostBase, 9)
    } finally {
      contribute.mockRestore()
    }
  })

  it('taxes the full embedded fixed DR gain in the zero-income terminal context', () => {
    const result = calculateDebtRecyclingBaselineComparison(fixture({
      loan: 120_000,
      openingCash: 120_000,
      monthlyCash: 0,
      annualGrowth: 0.12,
      inflation: 0.03,
      income: 200_000,
    })).debtRecycle

    // Opening funding invests $120k entirely as recycled capital. Twelve
    // $10k repayments leave no released cash or later Direct investments.
    // After one year $134,400 - $123,600 = $10,800 of indexed gain.
    // §15.4 uses zero baseline income. This gain is below the single
    // Medicare threshold, so MODEL §7.9.4's 30% floor gives $3,240.
    const marketValue = 120_000 * 1.12
    const costBase = 120_000 * 1.03
    const gain = marketValue - costBase
    expect(gain).toBeLessThan(medicareRules2026_27.individualThreshold.value)
    expect(result.monthsSimulated).toBe(12)
    expect(result.investmentMarketValueNominal).toBeCloseTo(marketValue, 8)
    expect(result.aggregateInvestmentCostBaseNominal).toBeCloseTo(costBase, 8)
    expect(result.terminalEmbeddedCgtTaxNominal).toBeCloseTo(
      gain * residentIncomeTaxRules2026_27.minimumCapitalGainsTaxRate.value, 8,
    )
  })
})
