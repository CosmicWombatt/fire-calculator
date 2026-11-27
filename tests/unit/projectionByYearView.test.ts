import { beforeAll, describe, expect, it } from 'vitest'

import { calculateFirePlan } from '../../src/engine'
import { exampleInputs } from '../../src/features/calculator/exampleInputs'
import { buildProjectionByYearView } from '../../src/features/calculator/projectionByYearView'
import { formatWholeDollars } from '../../src/features/displayMoney'
import { buildProjectionYears, type LedgerAccountYear, type ProjectionYear } from '../../src/model/projectionYears'
import type { LedgerFlow } from '../../src/types/projection'

let result: ReturnType<typeof calculateFirePlan>

beforeAll(() => {
  result = calculateFirePlan(exampleInputs)
})

describe('Projection by year view', () => {
  it.each(['today', 'future'] as const)('selects and formats engine values in %s dollars', (basis) => {
    const years = buildProjectionYears(result, basis)
    const view = buildProjectionByYearView(years, result.projection[0]!.people)
    expect(view.tables.map(({ caption }) => caption)).toEqual([
      'Income and tax', 'Spending',
      'You: Investments outside super', 'You: Super (accumulation)', 'You: Super (retirement phase)',
      'Partner: Investments outside super', 'Partner: Super (accumulation)', 'Partner: Super (retirement phase)',
      'Emergency cash kept aside', 'Mortgage: private debt',
    ])
    for (const table of view.tables) {
      expect(table.rows).toHaveLength(years.length)
      expect(table.rows[0]!.year).toBe('2026–27 (from Aug 2026)')
      expect(table.rows[0]!.ages).toBe('You 42 · Partner 40')
      expect(table.rows.at(-1)!.year).toBe('2081–82 (to Apr 2082)')
      expect(result.fireDate).not.toBeNull()
      const fireMonth = new Intl.DateTimeFormat('en-AU', {
        month: 'short', year: 'numeric', timeZone: 'UTC',
      }).format(new Date(result.fireDate!)).replace(/^Sept /, 'Sep ')
      expect(table.rows.flatMap(({ markers }) => markers)).toEqual([`Estimated retirement: ${fireMonth}`])
    }
    expect(view.unfundedHelp).toBeNull()
    const income = view.tables[0]!
    const spending = view.tables[1]!
    for (const index of [0, Math.floor(years.length / 2), years.length - 1]) {
      const { people: { you, partner }, household, accounts } = years[index]!
      expect(income.rows[index]!.cells).toEqual([
        you!.grossEmploymentIncome, you!.incomeTax, you!.medicareLevy, you!.division293Tax, you!.netEmploymentIncome,
        partner!.grossEmploymentIncome, partner!.incomeTax, partner!.medicareLevy, partner!.division293Tax, partner!.netEmploymentIncome,
        household.agePension, household.nonSuperOrdinaryInvestmentTax,
      ].map(formatWholeDollars))
      expect(spending.rows[index]!.cells).toEqual([
        household.expenses, household.mortgagePayments, household.householdSpending,
        household.retirementPortfolioWithdrawals, household.unfundedCashFlow,
      ].map(formatWholeDollars))
      const investmentsFlows = {
        'Investment return': 'investmentReturn',
        'Savings invested': 'surplusInvested',
        'Investment tax or refund': 'investmentTax',
        'Sold to fund spending': 'soldForSpending',
      } satisfies Record<string, LedgerFlow>
      const accumulationFlows = {
        'Investment return': 'investmentReturn',
        'Contributions': 'contributions',
        'Contributions tax': 'contributionsTax',
        'Moved to retirement phase': 'phaseTransfer',
      } satisfies Record<string, LedgerFlow>
      for (const { table, account, flows } of [
        { table: view.tables[2]!, account: accounts.nonSuperByPerson.you!, flows: investmentsFlows },
        { table: view.tables[3]!, account: accounts.superAccumulationByPerson.you!, flows: accumulationFlows },
      ]) {
        expect(table.columns).toEqual([
          'Opening', ...Object.keys(flows),
          ...(basis === 'today' ? ['Inflation adjustment'] : []),
          'Closing',
        ])
        expect(table.rows[index]!.cells).toEqual([
          account.opening, ...Object.values(flows).map((flow) => account.flows[flow] ?? 0),
          ...(basis === 'today' ? [account.inflationAdjustment] : []),
          account.closing,
        ].map(formatWholeDollars))
      }
    }
  })

  it('marks the unfunded month and selects account-specific labels using unrounded values', () => {
    const zero: LedgerAccountYear = { opening: 0, flows: {}, inflationAdjustment: 0, closing: 0 }
    const year: ProjectionYear = {
      financialYearEnding: 2059, firstMonth: '2058-07-01', lastMonth: '2059-06-01', partial: false, basis: 'future',
      exactAgeAtEndByPerson: { you: 62.9 }, retiredFromMonth: null, firstUnfundedMonth: '2058-08-01',
      accounts: {
        nonSuperByPerson: { you: zero },
        superAccumulationByPerson: { you: { ...zero, flows: { phaseTransfer: -0.1 } } },
        superRetirementByPerson: { you: { ...zero, flows: { phaseTransfer: 0.1 } } },
        emergencyFund: zero, mortgageExcessOffset: zero, retirementCashReserve: zero,
        privateDebt: { ...zero, flows: { reclassified: 1, recycled: -1 } },
        deductibleDebt: { ...zero, flows: { reclassified: -1, recycled: 1 } },
      },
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
    const view = buildProjectionByYearView([year], [{ id: 'you' }])
    expect(view.unfundedHelp).toBe("From this month, the projection can't fund every cost. Later rows assume the shortfall stays unpaid.")
    for (const table of view.tables) {
      expect(table.rows[0]).toMatchObject({ ages: 'Age 62', markers: ['First unfunded month: Aug 2058'] })
    }
    expect(view.tables.slice(2).map(({ caption, columns }) => [caption, columns])).toEqual([
      ['You: Super (accumulation)', ['Opening', 'Moved to retirement phase', 'Closing']],
      ['You: Super (retirement phase)', ['Opening', 'Moved from accumulation', 'Closing']],
      ['Mortgage: private debt', ['Opening', 'Converted to deductible', 'Converted from deductible', 'Closing']],
      ['Mortgage: deductible debt', ['Opening', 'Converted from private', 'Converted back to private', 'Closing']],
    ])
  })
})
