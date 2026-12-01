import { beforeAll, describe, expect, it } from 'vitest'

import { calculateFirePlan } from '../../src/engine'
import { exampleInputs } from '../../src/features/calculator/exampleInputs'
import { buildProjectionByYearView } from '../../src/features/calculator/projectionByYearView'
import { formatWholeDollars } from '../../src/features/displayMoney'
import { buildProjectionYears, type LedgerAccountYear, type ProjectionYear } from '../../src/model/projectionYears'

let result: ReturnType<typeof calculateFirePlan>

beforeAll(() => {
  result = calculateFirePlan(exampleInputs)
})

describe('Projection by year view', () => {
  it.each(['today', 'future'] as const)('selects and formats engine values in %s dollars', (basis) => {
    const years = buildProjectionYears(result, basis)
    const view = buildProjectionByYearView(years, result.projection[0]!.people)
    const { table } = view
    expect(table.caption).toBe('Projection by year')
    expect(table.columns).toEqual([
      'Employment income after tax', 'Total household spending',
      'Withdrawn from investments and super', 'Investments outside super', 'Super', 'Cash', 'Mortgage debt',
    ])
    expect(table.rows).toHaveLength(years.length)
    expect(table.rows[0]).toMatchObject({ year: '2026–27 (from Aug 2026)', ages: 'You 42 · Partner 40' })
    expect(table.rows.at(-1)!.year).toBe('2078–79 (to Apr 2079)')
    expect(table.rows.flatMap(({ markers }) => markers)).toEqual(['Estimated retirement: Oct 2032'])
    expect(view.unfundedHelp).toBeNull()
    for (const index of [0, Math.floor(years.length / 2), years.length - 1]) {
      const { household, closingTotals } = years[index]!
      expect(table.rows[index]!.cells).toEqual([
        household.employmentIncome, household.householdSpending,
        household.retirementPortfolioWithdrawals, closingTotals.outsideSuper, closingTotals.super,
        closingTotals.cash, closingTotals.mortgageDebt,
      ].map(formatWholeDollars))
    }
  })

  it('omits all-zero columns, retains values that round to zero and marks the unfunded month', () => {
    const zero: LedgerAccountYear = { opening: 0, flows: {}, inflationAdjustment: 0, closing: 0 }
    const year: ProjectionYear = {
      financialYearEnding: 2059, firstMonth: '2058-07-01', lastMonth: '2059-06-01', partial: false, basis: 'future',
      exactAgeAtEndByPerson: { you: 62.9 }, retiredFromMonth: null, firstUnfundedMonth: '2058-08-01',
      accounts: {
        nonSuperByPerson: { you: zero },
        superAccumulationByPerson: { you: zero },
        superRetirementByPerson: { you: zero },
        emergencyFund: zero, mortgageExcessOffset: zero, retirementCashReserve: zero,
        privateDebt: zero, deductibleDebt: zero,
      },
      closingTotals: { outsideSuper: 0, super: 0, cash: 0, mortgageDebt: 0 },
      people: { you: {
        grossEmploymentIncome: 0, incomeTax: 0, medicareLevy: 0, netEmploymentIncome: 0,
        grossConcessionalContributions: 0, contributionsTax: 0, division293Tax: 0, division293PaidFromCash: 0,
        deductibleInterestTaxBenefit: 0, retirementOrdinaryInvestmentTax: 0,
      } },
      household: {
        employmentIncome: 0, tax: 0, nonSuperOrdinaryInvestmentTax: 0, expenses: 100, mortgagePayments: 0,
        agePension: 0, householdSpending: 100, retirementPortfolioWithdrawals: 0, unfundedCashFlow: 100,
      },
    }
    const nextYear: ProjectionYear = {
      ...year, financialYearEnding: 2060, firstMonth: '2059-07-01', lastMonth: '2060-06-01', firstUnfundedMonth: null,
      accounts: { ...year.accounts, emergencyFund: { ...zero, closing: 0.1 } },
      closingTotals: { ...year.closingTotals, cash: 0.1 },
      household: { ...year.household, agePension: 50 },
    }
    const { table, unfundedHelp } = buildProjectionByYearView([year, nextYear], [{ id: 'you' }])
    expect(unfundedHelp).toBe("From this month, the projection can't fund every cost. Later rows assume the shortfall stays unpaid.")
    expect(table.rows[0]).toMatchObject({ ages: 'Age 62', markers: ['First unfunded month: Aug 2058'] })
    expect(table.columns).toEqual(['Age Pension', 'Total household spending', 'Cash'])
    expect(table.rows.map(({ cells }) => cells)).toEqual([['$0', '$100', '$0'], ['$50', '$100', '$0']])
  })
})
