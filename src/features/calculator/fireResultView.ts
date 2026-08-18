import type { FireResult } from '../../engine'

export interface CapitalRequirementRow {
  label: 'Living expenses funding' | 'Mortgage' | 'Super top-up required'
  value: number
}
export interface ResultEvent { date: string; label: string; kind: 'fire' | 'super' | 'mortgage' | 'pension' }
export interface AssetChartPoint { date: string; accessible: number; nonSuper: number }
export interface FundingChartPoint { date: string; householdSpending: number; portfolioFunding: number }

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
  mortgages: Array<{ id: string; treatment: string; projectedBalance: number }>
  retirementTiming: { fireDate: string; plannedRetirementDate: string; additionalWorkMonths: number } | null
}

const nearlyEqual = (left: number, right: number) => Math.abs(left - right) <= Math.max(1, Math.abs(right) * 1e-9)
const personLabel = (id: string, index: number) => id === 'you' ? 'You' : id === 'partner' ? 'Partner' : index === 0 ? 'You' : 'Partner'

export function buildSecondaryFireResultView(result: FireResult): SecondaryFireResultView | null {
  const requirement = result.capitalRequirementAtFire
  if (result.fireDate === null || requirement === null) return null
  const rows: CapitalRequirementRow[] = []
  if (requirement.preSuperLivingCapitalAtFireReal !== 0) rows.push({ label: 'Living expenses funding', value: requirement.preSuperLivingCapitalAtFireReal })
  if (requirement.preSuperMortgageCapitalAtFireReal !== 0) rows.push({ label: 'Mortgage', value: requirement.preSuperMortgageCapitalAtFireReal })
  if (requirement.positivePostSuperGapCapitalAtFireReal > 0) rows.push({ label: 'Super top-up required', value: requirement.positivePostSuperGapCapitalAtFireReal })

  const pensionIndex = result.projection.findIndex(({ agePensionReal }) => agePensionReal > 0)
  const agePensionStart = pensionIndex < 0 ? null : { date: result.projection[pensionIndex]!.date, alreadyReceiving: pensionIndex === 0 }
  const superAccess = Object.entries(result.superAccessByPerson).map(([id, access], index) => {
    const month = result.projection.find(({ date }) => date.slice(0, 7) === access.accessDate.slice(0, 7))
    return { id, label: personLabel(id, index), accessDate: access.accessDate, accessAge: month?.people.find(({ id: personId }) => personId === id)?.exactAge ?? null, balance: access.projectedBalanceAtAccessReal }
  })
  const events: ResultEvent[] = [{ date: result.fireDate, label: 'FIRE', kind: 'fire' }]
  superAccess.forEach((person) => events.push({ date: person.accessDate, label: `${person.label} — super accessible`, kind: 'super' }))
  if (agePensionStart !== null) events.push({ date: agePensionStart.date, label: 'Estimated Age Pension start', kind: 'pension' })
  const paidOffIndex = result.projection.findIndex((month, index, months) => month.debtBalanceReal <= 0 && index > 0 && months[index - 1]!.debtBalanceReal > 0)
  if (paidOffIndex >= 0) events.push({ date: result.projection[paidOffIndex]!.date, label: 'Mortgage paid off', kind: 'mortgage' })

  return {
    rows,
    totalRequiredAtFire: requirement.totalRequiredAccessibleCapitalAtFireReal,
    capitalRowsReconcile: nearlyEqual(rows.reduce((sum, row) => sum + row.value, 0), requirement.totalRequiredAccessibleCapitalAtFireReal),
    emergencyFund: result.ringfencedOffsetEmergencyCashAtFireReal > 0 ? result.ringfencedOffsetEmergencyCashAtFireReal : null,
    superFundingSurplus: requirement.postSuperFundingGapAtFirstAccessReal < 0 ? Math.abs(requirement.postSuperFundingGapAtFirstAccessReal) : null,
    assets: result.projection.map((month) => ({ date: month.date, accessible: month.accessibleInvestableAssetsReal, nonSuper: month.nonSuperBalanceReal })),
    funding: result.projection.map((month) => ({ date: month.date, householdSpending: (month.expensesReal + month.debtRepaymentsReal) * 12, portfolioFunding: (month.portfolioFundingRequiredReal ?? 0) * 12 })),
    events: events.sort((a, b) => a.date.localeCompare(b.date)),
    superAccess,
    agePensionStart,
    endingBalance: result.projectedEndingBalanceAtPlannedRetirementReal,
    targetEndingBalance: result.targetEndingBalanceReal,
    mortgages: (result.mortgagesAtFire ?? []).filter(({ projectedBalanceReal }) => projectedBalanceReal > 0).map((mortgage) => ({ id: mortgage.id, treatment: mortgage.treatment === 'pay_off' ? 'Pay off at retirement' : 'Continue repayments', projectedBalance: mortgage.projectedBalanceReal })),
    retirementTiming: result.additionalWorkAfterFireMonths > 0 && result.plannedRetirementDate !== null ? { fireDate: result.fireDate, plannedRetirementDate: result.plannedRetirementDate, additionalWorkMonths: result.additionalWorkAfterFireMonths } : null,
  }
}

export function formatResultMoney(value: number): string {
  return new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD', maximumFractionDigits: 0 }).format(value)
}
