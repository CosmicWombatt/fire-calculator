import { beforeAll, describe, expect, it } from 'vitest'

import {
  assessRuleCurrency,
  buildProjectionExport,
  buildProjectionYears,
  calculateFirePlan,
  MODEL_VERSION,
  type FireResult,
  type LedgerAccountMonth,
  type ProjectionMonth,
} from '../../src/engine'
import { exampleInputs } from '../../src/features/calculator/exampleInputs'
import { addCalendarMonths } from '../../src/model/dates'
import { emptyRuleSetSummary } from '../helpers/emptyRuleSetSummary'

function month(
  date: string,
  todayDollarFactor: number,
  nonSuper: LedgerAccountMonth,
  expensesReal: number,
  exactAge: number,
  incomeTaxReal: number,
): ProjectionMonth {
  const zero = { openingNominal: 0, flowsNominal: {}, closingNominal: 0 }
  const nonSuperBalanceReal = nonSuper.closingNominal * todayDollarFactor
  return {
    date, todayDollarFactor, expensesReal,
    people: [{
      id: 'p1', exactAge, incomeTaxReal,
      superAccumulationBalanceReal: 0, superRetirementBalanceReal: 0,
      canAccessSuper: false, grossConcessionalContributionsReal: 0,
      additionalConcessionalContributionHeadroomReal: 0, contributionsTaxReal: 0,
      division293TaxReal: 0, grossEmploymentIncomeReal: 0, medicareLevyReal: 0,
      netEmploymentIncomeReal: 0, deductibleInterestTaxBenefitReal: 0, division293PaidFromCashReal: 0,
    }],
    nonSuperBalanceReal, nonSuperBalanceRealByPerson: { p1: nonSuperBalanceReal },
    ringfencedOffsetEmergencyCashReal: 0, debtBalanceReal: 0,
    householdEmploymentIncomeReal: 0, householdTaxReal: 0,
    nonSuperOrdinaryInvestmentTaxReal: 0, nonSuperInvestmentTaxDragReal: 0,
    superInvestmentTaxDragReal: 0, estimatedFutureCgtDragReal: 0,
    debtRepaymentsReal: 0, agePensionReal: 0, householdSpendingReal: 0,
    retirementPortfolioWithdrawalsReal: 0, mortgageExcessOffsetReal: 0,
    retirementCashReserveReal: 0, cashReservesReal: 0,
    accessibleInvestableAssetsReal: 0, totalInvestableAssetsReal: 0,
    hasRetired: date >= '2027-06-01', unfundedCashFlowReal: 0, warnings: [],
    ledger: {
      nonSuperByPerson: { p1: nonSuper },
      superAccumulationByPerson: { p1: zero },
      superRetirementByPerson: { p1: zero },
      emergencyFund: zero, mortgageExcessOffset: zero, retirementCashReserve: zero,
      privateDebt: zero, deductibleDebt: zero,
    },
  }
}

function result(projection = [
  month('2027-05-01', 1, {
    openingNominal: 100, flowsNominal: { investmentReturn: 1, surplusInvested: 10 }, closingNominal: 111,
  }, 50, 40.5, 10),
  month('2027-06-01', 0.99, {
    openingNominal: 111, flowsNominal: { investmentReturn: 2 }, closingNominal: 113,
  }, 49.5, 40.58, 9.9),
  month('2027-07-01', 0.98, {
    openingNominal: 113, flowsNominal: { soldForSpending: -20 }, closingNominal: 93,
  }, 49, 40.67, 0),
]): FireResult {
  const projectionStartDate = projection[0]!.date
  const projectionEndDate = projection.at(-1)!.date
  return {
    modelVersion: MODEL_VERSION,
    asOfDate: projectionStartDate, projectionStartDate, projectionEndDate,
    financialIndependenceDate: null, strategyReadyDate: null, fireDate: '2027-06-01',
    fireAgeByPerson: null, yearsToFire: null, fireNumberTodayReal: null,
    capitalRequirementAtFire: null, accessibleNonSuperAtFireReal: null,
    ringfencedOffsetEmergencyCashAtFireReal: 0, mortgageExcessOffsetAtFireReal: 0,
    mortgageOffsetBalanceAtFireReal: 0, capitalSurplusAtFireReal: null,
    additionalWorkAfterFireMonths: 0, targetAge: 0, targetEndingBalanceReal: 0,
    projectedEndingBalanceAtFireReal: null, additionalProjectedLegacyFromAdditionalWorkReal: null,
    concessionalCapHeadroomRealByPerson: {}, superAccessByPerson: {}, sequenceOfReturns: null,
    validation: { authoritativeRetirementSimulationValidated: null },
    ruleSetSummary: emptyRuleSetSummary(projectionStartDate, projectionEndDate),
    ruleCurrency: assessRuleCurrency(projectionStartDate),
    assumptionsSummary: {}, warnings: [], firstUnfundedMonthInProjection: '2027-07-01', projection,
  }
}

describe('buildProjectionYears for the example', () => {
  let example: FireResult

  beforeAll(() => {
    example = calculateFirePlan(exampleInputs)
  })

  it('sums the example account closings for every row on both bases', () => {
    for (const basis of ['today', 'future'] as const) {
      for (const { accounts, closingTotals } of buildProjectionYears(example, basis)) {
        const outsideSuper = Object.values(accounts.nonSuperByPerson).reduce((sum, { closing }) => sum + closing, 0)
        const superTotal = Object.keys(accounts.superAccumulationByPerson).reduce((sum, id) =>
          sum + (accounts.superAccumulationByPerson[id]!.closing + accounts.superRetirementByPerson[id]!.closing), 0)
        const cash = accounts.emergencyFund.closing + accounts.mortgageExcessOffset.closing + accounts.retirementCashReserve.closing
        const mortgageDebt = accounts.privateDebt.closing + accounts.deductibleDebt.closing

        expect(accounts.privateDebt.closing).toBeGreaterThanOrEqual(0)
        expect(accounts.deductibleDebt.closing).toBeGreaterThanOrEqual(0)
        expect(closingTotals).toEqual({
          outsideSuper: expect.closeTo(outsideSuper, 6),
          super: expect.closeTo(superTotal, 6),
          cash: expect.closeTo(cash, 6),
          mortgageDebt: expect.closeTo(mortgageDebt, 6),
        })
      }
    }
  })
})

describe('buildProjectionYears', () => {
  it('includes both people, both super phases, all cash accounts and both mortgage splits', () => {
    const account = (closingNominal: number): LedgerAccountMonth => ({
      openingNominal: closingNominal, flowsNominal: {}, closingNominal,
    })
    const first = month('2027-06-01', 0.5, account(120), 0, 40, 0)
    const projection = [{
      ...first,
      people: [...first.people, { ...first.people[0]!, id: 'p2' }],
      ledger: {
        nonSuperByPerson: { p1: account(120), p2: account(80) },
        superAccumulationByPerson: { p1: account(400), p2: account(300) },
        superRetirementByPerson: { p1: account(60), p2: account(40) },
        emergencyFund: account(20), mortgageExcessOffset: account(14), retirementCashReserve: account(16),
        privateDebt: account(900), deductibleDebt: account(100),
      },
    }]

    expect(buildProjectionYears(result(projection), 'future')[0]!.closingTotals).toEqual({
      outsideSuper: 200, super: 800, cash: 50, mortgageDebt: 1_000,
    })
    expect(buildProjectionYears(result(projection), 'today')[0]!.closingTotals).toEqual({
      outsideSuper: 100, super: 400, cash: 25, mortgageDebt: 500,
    })
  })

  it('groups a mid-year projection and reconciles its future-dollar rows', () => {
    const rows = buildProjectionYears(result(), 'future')
    expect(rows).toHaveLength(2)
    const [first, second] = rows
    expect(first).toMatchObject({
      financialYearEnding: 2027, basis: 'future', partial: true,
      firstMonth: '2027-05-01', lastMonth: '2027-06-01',
      retiredFromMonth: '2027-06-01', firstUnfundedMonth: null,
      household: { expenses: 100 }, people: { p1: { incomeTax: 20 } },
      exactAgeAtEndByPerson: { p1: 40.58 },
    })
    expect(first!.accounts.nonSuperByPerson.p1).toEqual({
      opening: 100, flows: { investmentReturn: 3, surplusInvested: 10 },
      inflationAdjustment: 0, closing: 113,
    })
    expect(second).toMatchObject({
      financialYearEnding: 2028, basis: 'future', partial: true,
      firstMonth: '2027-07-01', lastMonth: '2027-07-01',
      retiredFromMonth: null, firstUnfundedMonth: '2027-07-01',
      household: { expenses: 50 },
    })
    expect(second!.accounts.nonSuperByPerson.p1).toEqual({
      opening: 113, flows: { soldForSpending: -20 }, inflationAdjustment: 0, closing: 93,
    })
  })

  it('converts flows at each month’s factor and carries today-dollar balances forward', () => {
    const rows = buildProjectionYears(result(), 'today')
    expect(rows).toHaveLength(2)
    const [first, second] = rows
    expect(first!.basis).toBe('today')
    expect(second!.basis).toBe('today')
    const firstAccount = first!.accounts.nonSuperByPerson.p1!
    const secondAccount = second!.accounts.nonSuperByPerson.p1!
    expect(firstAccount.opening).toBeCloseTo(100, 9)
    expect(firstAccount.flows).toEqual({ investmentReturn: expect.closeTo(2.98, 9), surplusInvested: 10 })
    expect(firstAccount.closing).toBeCloseTo(111.87, 9)
    expect(firstAccount.inflationAdjustment).toBeCloseTo(-1.11, 9)
    expect(first!.household.expenses).toBeCloseTo(99.5, 9)
    expect(first!.people.p1!.incomeTax).toBeCloseTo(19.9, 9)

    expect(secondAccount.opening).toBeCloseTo(111.87, 9)
    expect(secondAccount.flows).toEqual({ soldForSpending: expect.closeTo(-19.6, 9) })
    expect(secondAccount.closing).toBeCloseTo(91.14, 9)
    expect(secondAccount.inflationAdjustment).toBeCloseTo(-1.13, 9)
    expect(second!.household.expenses).toBeCloseTo(49, 9)
  })

  it('marks a full July to June row as complete', () => {
    const projection = Array.from({ length: 13 }, (_, index) => month(
      addCalendarMonths('2026-07-01', index), 1,
      { openingNominal: 0, flowsNominal: {}, closingNominal: 0 }, 0, 0, 0,
    ))
    expect(buildProjectionYears(result(projection), 'future')).toMatchObject([
      { firstMonth: '2026-07-01', lastMonth: '2027-06-01', partial: false },
      { firstMonth: '2027-07-01', lastMonth: '2027-07-01', partial: true },
    ])
  })
})

describe('buildProjectionExport', () => {
  it('returns each month in nominal dollars with its nominal ledger', () => {
    const fixture = result()
    const rows = buildProjectionExport(fixture)
    expect(rows.map(({ month }) => month)).toEqual(fixture.projection.map(({ date }) => date))
    expect(rows[2]).toMatchObject({
      hasRetired: true, todayDollarFactor: 0.98, household: { expenses: 50 },
      people: { p1: { exactAge: 40.67 } },
    })
    expect(rows[2]!.ledger).toEqual(fixture.projection[2]!.ledger)
    expect(rows[0]!.people.p1!.incomeTax).toBe(10)
  })
})
