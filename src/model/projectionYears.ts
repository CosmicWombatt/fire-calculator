import type { ISODate } from '../types/inputs'
import type {
  LedgerAccountMonth,
  LedgerFlow,
  PersonProjection,
  ProjectionLedgerMonth,
  ProjectionMonth,
} from '../types/projection'
import type { FireResult } from '../types/result'
import { australianFinancialYearEnding } from './progressiveInvestmentTax'

export interface LedgerAccountYear {
  opening: number
  flows: Partial<Record<LedgerFlow, number>>
  // Today's dollars only: closing - opening - sum of flows.
  inflationAdjustment: number
  closing: number
}

interface PersonCashFlows {
  grossEmploymentIncome: number
  incomeTax: number
  medicareLevy: number
  netEmploymentIncome: number
  grossConcessionalContributions: number
  contributionsTax: number
  division293Tax: number
  division293PaidFromCash: number
  deductibleInterestTaxBenefit: number
  retirementOrdinaryInvestmentTax: number
}

interface HouseholdCashFlows {
  employmentIncome: number
  tax: number
  nonSuperOrdinaryInvestmentTax: number
  expenses: number
  mortgagePayments: number
  agePension: number
  householdSpending: number
  retirementPortfolioWithdrawals: number
  unfundedCashFlow: number
}

export interface ProjectionYear {
  financialYearEnding: number
  firstMonth: ISODate
  lastMonth: ISODate
  partial: boolean
  basis: 'today' | 'future'
  exactAgeAtEndByPerson: Record<string, number>
  retiredFromMonth: ISODate | null
  firstUnfundedMonth: ISODate | null
  accounts: {
    nonSuperByPerson: Record<string, LedgerAccountYear>
    superAccumulationByPerson: Record<string, LedgerAccountYear>
    superRetirementByPerson: Record<string, LedgerAccountYear>
    emergencyFund: LedgerAccountYear
    mortgageExcessOffset: LedgerAccountYear
    retirementCashReserve: LedgerAccountYear
    privateDebt: LedgerAccountYear
    deductibleDebt: LedgerAccountYear
  }
  people: Record<string, PersonCashFlows>
  household: HouseholdCashFlows
  closingTotals: {
    outsideSuper: number
    super: number
    cash: number
    mortgageDebt: number
  }
}

export interface ProjectionExportRow {
  month: ISODate
  hasRetired: boolean
  todayDollarFactor: number
  people: Record<string, PersonCashFlows & { exactAge: number }>
  household: HouseholdCashFlows
  ledger: ProjectionLedgerMonth
}

function personCashFlows(person: PersonProjection, divisor: number): PersonCashFlows {
  return {
    grossEmploymentIncome: person.grossEmploymentIncomeReal / divisor,
    incomeTax: person.incomeTaxReal / divisor,
    medicareLevy: person.medicareLevyReal / divisor,
    netEmploymentIncome: person.netEmploymentIncomeReal / divisor,
    grossConcessionalContributions: person.grossConcessionalContributionsReal / divisor,
    contributionsTax: person.contributionsTaxReal / divisor,
    division293Tax: person.division293TaxReal / divisor,
    division293PaidFromCash: person.division293PaidFromCashReal / divisor,
    deductibleInterestTaxBenefit: person.deductibleInterestTaxBenefitReal / divisor,
    retirementOrdinaryInvestmentTax: (person.retirementOrdinaryInvestmentTaxReal ?? 0) / divisor,
  }
}

function householdCashFlows(month: ProjectionMonth, divisor: number): HouseholdCashFlows {
  return {
    employmentIncome: month.householdEmploymentIncomeReal / divisor,
    tax: month.householdTaxReal / divisor,
    nonSuperOrdinaryInvestmentTax: month.nonSuperOrdinaryInvestmentTaxReal / divisor,
    expenses: month.expensesReal / divisor,
    mortgagePayments: month.debtRepaymentsReal / divisor,
    agePension: month.agePensionReal / divisor,
    householdSpending: month.householdSpendingReal / divisor,
    retirementPortfolioWithdrawals: month.retirementPortfolioWithdrawalsReal / divisor,
    unfundedCashFlow: month.unfundedCashFlowReal / divisor,
  }
}

function addCashFlows<Field extends string>(total: Record<Field, number>, month: Record<Field, number>): void {
  for (const field in total) {
    total[field] += month[field]
  }
}

function buildYearAccounts(
  months: ProjectionMonth[],
  basis: ProjectionYear['basis'],
  previous: ProjectionYear['accounts'] | undefined,
): ProjectionYear['accounts'] {
  const first = months[0]!
  const last = months.at(-1)!
  const inTodayDollars = basis === 'today'

  function account(
    select: (ledger: ProjectionLedgerMonth) => LedgerAccountMonth,
    previousClosing?: number,
  ): LedgerAccountYear {
    const opening = inTodayDollars
      ? previousClosing ?? select(first.ledger).openingNominal
      : select(first.ledger).openingNominal
    const flows: LedgerAccountYear['flows'] = {}
    for (const month of months) {
      const { flowsNominal } = select(month.ledger)
      const factor = inTodayDollars ? month.todayDollarFactor : 1
      for (const line of Object.keys(flowsNominal) as LedgerFlow[]) {
        flows[line] = (flows[line] ?? 0) + flowsNominal[line]! * factor
      }
    }
    const closing = select(last.ledger).closingNominal * (inTodayDollars ? last.todayDollarFactor : 1)
    const inflationAdjustment = inTodayDollars
      ? closing - opening - Object.values(flows).reduce((sum, flow) => sum + flow, 0)
      : 0
    return { opening, flows, inflationAdjustment, closing }
  }

  function byPerson(key: 'nonSuperByPerson' | 'superAccumulationByPerson' | 'superRetirementByPerson') {
    return Object.fromEntries(Object.keys(first.ledger[key]).map((id) => [
      id, account((ledger) => ledger[key][id]!, previous?.[key][id]?.closing),
    ]))
  }

  return {
    nonSuperByPerson: byPerson('nonSuperByPerson'),
    superAccumulationByPerson: byPerson('superAccumulationByPerson'),
    superRetirementByPerson: byPerson('superRetirementByPerson'),
    emergencyFund: account((ledger) => ledger.emergencyFund, previous?.emergencyFund.closing),
    mortgageExcessOffset: account((ledger) => ledger.mortgageExcessOffset, previous?.mortgageExcessOffset.closing),
    retirementCashReserve: account((ledger) => ledger.retirementCashReserve, previous?.retirementCashReserve.closing),
    privateDebt: account((ledger) => ledger.privateDebt, previous?.privateDebt.closing),
    deductibleDebt: account((ledger) => ledger.deductibleDebt, previous?.deductibleDebt.closing),
  }
}

export function buildProjectionYears(result: FireResult, basis: ProjectionYear['basis']): ProjectionYear[] {
  const monthsByYear = new Map<number, ProjectionMonth[]>()
  for (const month of result.projection) {
    const year = australianFinancialYearEnding(month.date)
    const months = monthsByYear.get(year)
    if (months === undefined) monthsByYear.set(year, [month])
    else months.push(month)
  }
  const rows: ProjectionYear[] = []
  const cashDivisor = (month: ProjectionMonth) => basis === 'future' ? month.todayDollarFactor : 1
  for (const [financialYearEnding, months] of monthsByYear) {
    const first = months[0]!
    const last = months.at(-1)!
    const household = householdCashFlows(first, cashDivisor(first))
    const people = new Map<string, PersonCashFlows>()

    for (const [index, month] of months.entries()) {
      const divisor = cashDivisor(month)
      if (index > 0) addCashFlows(household, householdCashFlows(month, divisor))
      for (const person of month.people) {
        const amounts = personCashFlows(person, divisor)
        const total = people.get(person.id)
        if (total === undefined) people.set(person.id, amounts)
        else addCashFlows(total, amounts)
      }
    }

    const accounts = buildYearAccounts(months, basis, rows.at(-1)?.accounts)
    const { nonSuperByPerson, superAccumulationByPerson, superRetirementByPerson,
      emergencyFund, mortgageExcessOffset, retirementCashReserve, privateDebt, deductibleDebt } = accounts
    const closingTotals = {
      outsideSuper: Object.values(nonSuperByPerson).reduce((sum, { closing }) => sum + closing, 0),
      super: Object.entries(superAccumulationByPerson).reduce((sum, [id, { closing }]) =>
        sum + (closing + superRetirementByPerson[id]!.closing), 0),
      cash: emergencyFund.closing + mortgageExcessOffset.closing + retirementCashReserve.closing,
      mortgageDebt: privateDebt.closing + deductibleDebt.closing,
    }

    rows.push({
      financialYearEnding,
      firstMonth: first.date,
      lastMonth: last.date,
      partial: months.length < 12,
      basis,
      exactAgeAtEndByPerson: Object.fromEntries(last.people.map(({ id, exactAge }) => [id, exactAge])),
      retiredFromMonth: months.some(({ date }) => date === result.fireDate) ? result.fireDate : null,
      firstUnfundedMonth: months.some(({ date }) => date === result.firstUnfundedMonthInProjection)
        ? result.firstUnfundedMonthInProjection : null,
      accounts,
      people: Object.fromEntries(people),
      household,
      closingTotals,
    })
  }
  return rows
}

export function buildProjectionExport(result: FireResult): ProjectionExportRow[] {
  return result.projection.map((month) => {
    const { date, hasRetired, todayDollarFactor, ledger } = month
    return {
      month: date,
      hasRetired,
      todayDollarFactor,
      people: Object.fromEntries(month.people.map((person) => [
        person.id,
        { exactAge: person.exactAge, ...personCashFlows(person, todayDollarFactor) },
      ])),
      household: householdCashFlows(month, todayDollarFactor),
      ledger,
    }
  })
}
