import type { FireResult } from '../../engine'

export interface CapitalRequirementRow {
  label: 'Living costs before super is available' | 'Mortgage costs before super is available' | 'Extra capital needed after super access' | 'Projection and tax adjustment'
  value: number
}
export interface ResultEvent { date: string; label: string; kind: 'fire' | 'super' | 'mortgage' | 'pension' }
export interface AssetChartPoint { date: string; accessible: number; nonSuper: number; cashReserves: number; retirementReserve: number; emergencyFund: number; excessOffset: number }
export interface FundingChartPoint { date: string; householdSpending: number; livingExpenses: number; mortgage: number; portfolioFunding: number }

export interface SecondaryFireResultView {
  rows: CapitalRequirementRow[]
  totalRequiredAtFire: number
  capitalRowsReconcile: boolean
  emergencyFund: number | null
  superFundingSurplus: number | null
  assets: AssetChartPoint[]
  funding: FundingChartPoint[]
  events: ResultEvent[]
  superAccess: Array<{ id: string; label: string; accessDate: string; accessAge: number | null; balance: number }>
  agePensionStart: { date: string; alreadyReceiving: boolean } | null
  endingBalance: number | null
  targetEndingBalance: number
  mortgages: Array<{ id: string; treatment: string; projectedBalance: number; projectedOffset: number; emergencyFund: number; offsetAvailableForPayoff: number; remainingPayoffFromAssets: number }>
  financialIndependenceDate: string | null
}

const nearlyEqual = (left: number, right: number) => Math.abs(left - right) <= Math.max(1, Math.abs(right) * 1e-9)
const personLabel = (id: string, index: number) => id === 'you' ? 'You' : id === 'partner' ? 'Partner' : index === 0 ? 'You' : 'Partner'

export function buildSecondaryFireResultView(result: FireResult): SecondaryFireResultView | null {
  const requirement = result.capitalRequirementAtFire
  if (result.fireDate === null || requirement === null) return null
  const rows: CapitalRequirementRow[] = []
  if (requirement.preSuperLivingCapitalAtFireReal !== 0) rows.push({ label: 'Living costs before super is available', value: requirement.preSuperLivingCapitalAtFireReal })
  if (requirement.preSuperMortgageCapitalAtFireReal !== 0) rows.push({ label: 'Mortgage costs before super is available', value: requirement.preSuperMortgageCapitalAtFireReal })
  if (requirement.positivePostSuperGapCapitalAtFireReal > 0) rows.push({ label: 'Extra capital needed after super access', value: requirement.positivePostSuperGapCapitalAtFireReal })
  rows.push({
    label: 'Projection and tax adjustment',
    value: requirement.simulationAdjustmentReal,
  })

  const pensionIndex = result.projection.findIndex(({ agePensionReal }) => agePensionReal > 0)
  const agePensionStart = pensionIndex < 0 ? null : { date: result.projection[pensionIndex]!.date, alreadyReceiving: pensionIndex === 0 }
  const superAccess = Object.entries(result.superAccessByPerson).map(([id, access], index) => {
    const month = result.projection.find(({ date }) => date.slice(0, 7) === access.accessDate.slice(0, 7))
    return { id, label: personLabel(id, index), accessDate: access.accessDate, accessAge: month?.people.find(({ id: personId }) => personId === id)?.exactAge ?? null, balance: access.projectedBalanceAtAccessReal }
  })
  const events: ResultEvent[] = [{ date: result.fireDate, label: 'FIRE', kind: 'fire' }]
  superAccess.forEach((person) => events.push({ date: person.accessDate, label: `${person.label} — super accessible`, kind: 'super' }))
  if (agePensionStart !== null) events.push({ date: agePensionStart.date, label: 'Estimated first Age Pension payment', kind: 'pension' })
  const paidOffIndex = result.projection.findIndex((month, index, months) => month.debtBalanceReal <= 0 && index > 0 && months[index - 1]!.debtBalanceReal > 0)
  if (paidOffIndex >= 0) events.push({ date: result.projection[paidOffIndex]!.date, label: 'Mortgage paid off', kind: 'mortgage' })

  return {
    rows,
    totalRequiredAtFire: requirement.totalRequiredAccessibleCapitalAtFireReal,
    capitalRowsReconcile: nearlyEqual(rows.reduce((sum, row) => sum + row.value, 0), requirement.totalRequiredAccessibleCapitalAtFireReal),
    emergencyFund: result.ringfencedOffsetEmergencyCashAtFireReal > 0 ? result.ringfencedOffsetEmergencyCashAtFireReal : null,
    superFundingSurplus: requirement.postSuperFundingGapAtFirstAccessReal < 0 ? Math.abs(requirement.postSuperFundingGapAtFirstAccessReal) : null,
    assets: result.projection.map((month) => ({ date: month.date, accessible: month.accessibleInvestableAssetsReal, nonSuper: month.nonSuperBalanceReal, cashReserves: month.cashReservesReal, retirementReserve: month.retirementCashReserveReal, emergencyFund: month.ringfencedOffsetEmergencyCashReal, excessOffset: month.mortgageExcessOffsetReal })),
    funding: result.projection.filter((month) => month.date >= result.fireDate!).map((month) => ({ date: month.date, householdSpending: month.householdSpendingReal * 12, livingExpenses: month.expensesReal * 12, mortgage: month.debtRepaymentsReal * 12, portfolioFunding: month.retirementPortfolioWithdrawalsReal * 12 })),
    events: events.sort((a, b) => a.date.localeCompare(b.date)),
    superAccess,
    agePensionStart,
    endingBalance: result.projectedEndingBalanceAtFireReal,
    targetEndingBalance: result.targetEndingBalanceReal,
    mortgages: (result.mortgagesAtFire ?? []).filter(({ projectedBalanceReal }) => projectedBalanceReal > 0).map((mortgage) => ({ id: mortgage.id, treatment: mortgage.treatment === 'pay_off' ? 'Pay off when you retire' : 'Continue repayments', projectedBalance: mortgage.projectedBalanceReal, projectedOffset: mortgage.mortgageOffsetBalanceReal, emergencyFund: mortgage.ringfencedOffsetEmergencyCashReal, offsetAvailableForPayoff: mortgage.offsetAvailableForPayoffReal, remainingPayoffFromAssets: mortgage.remainingPayoffFromAccessibleAssetsReal })),
    financialIndependenceDate: result.financialIndependenceDate !== result.fireDate ? result.financialIndependenceDate : null,
  }
}

export function formatResultMoney(value: number): string {
  return new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD', maximumFractionDigits: 0 }).format(value)
}
