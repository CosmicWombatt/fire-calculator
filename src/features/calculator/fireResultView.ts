import type { FireResult } from '../../engine'
import { roundDetailAmount, roundHeadlineAmount } from '../displayMoney'

export interface CapitalRequirementRow {
  label: 'Living costs before super is available' | 'Mortgage costs before super is available' | 'Extra capital needed after super access'
  value: number
}
interface CapitalReconciliationRow {
  label: Exclude<CapitalRequirementRow['label'], 'Living costs before super is available'>
    | 'Living costs before super is available (quick estimate)'
    | 'Adjustment from the full retirement projection'
    | 'Total investments needed at retirement'
  value: number
}
export interface ResultEvent { date: string; label: string; kind: 'fire' | 'super' | 'mortgage' | 'pension' }
export interface AssetChartPoint { date: string; accessible: number; nonSuper: number; cashReserves: number; retirementReserve: number; emergencyFund: number; excessOffset: number }
export interface FundingChartPoint { date: string; householdSpending: number; livingExpenses: number; mortgage: number; portfolioFunding: number }

export interface SecondaryFireResultView {
  rows: CapitalRequirementRow[]
  reconciliationRows: CapitalReconciliationRow[]
  totalRequiredAtFire: number | null
  capitalRowsReconcile: boolean | null
  emergencyFund: number | null
  superFundingSurplus: number | null
  assets: AssetChartPoint[]
  funding: FundingChartPoint[]
  events: ResultEvent[]
  superAccess: Array<{ id: string; label: string; accessDate: string; accessAge: number | null; balance: number | null }>
  agePensionStart: { date: string; alreadyReceiving: boolean } | null
  endingBalance: number | null
  targetEndingBalance: number
  mortgages: Array<{ id: string; treatment: string; projectedBalance: number; projectedOffset: number; emergencyFund: number; offsetAvailableForPayoff: number; remainingPayoffFromAssets: number }>
  financialIndependenceDate: string | null
  estimatedDebtRecyclingTaxBenefit: number | null
}

export const personLabel = (id: string, index: number) => id === 'you' ? 'You' : id === 'partner' ? 'Partner' : index === 0 ? 'You' : 'Partner'

function hasSolverFailure(result: FireResult): boolean {
  return result.warnings.some(({ code }) => code === 'SOLVER_FAILED_TO_BRACKET')
}

export function capitalBreakdownUnavailable(result: FireResult): boolean {
  const requirement = result.capitalRequirementAtFire
  return requirement !== null
    && hasSolverFailure(result)
    && requirement.preSuperLivingCapitalAtFireReal === 0
    && requirement.preSuperMortgageCapitalAtFireReal === 0
    && requirement.positivePostSuperGapCapitalAtFireReal === 0
    && requirement.analyticalTotalRequiredAccessibleCapitalAtFireReal === 0
}

export function solverFailureLines(result: FireResult): string[] {
  if (!hasSolverFailure(result)) return []
  const lines: string[] = []
  if (result.fireDate !== null && result.capitalRequirementAtFire === null) {
    lines.push('A reliable retirement funding requirement could not be found for these inputs.')
  }
  if (capitalBreakdownUnavailable(result)) {
    lines.push("The breakdown of this amount couldn't be calculated. The total comes from the full retirement projection.")
  }
  if (result.fireNumberTodayReal === null) {
    lines.push("Investments needed to retire today couldn't be calculated for these inputs.")
  }
  return lines
}

export function buildSecondaryFireResultView(result: FireResult): SecondaryFireResultView | null {
  const { fireDate } = result
  if (fireDate === null) return null

  const requirement = result.capitalRequirementAtFire
  const displayedTotal = requirement === null ? null : roundHeadlineAmount(requirement.totalRequiredAccessibleCapitalAtFireReal)
  const rows: CapitalRequirementRow[] = []
  const reconciliationRows: CapitalReconciliationRow[] = []
  let capitalRowsReconcile: boolean | null = null
  let superFundingSurplus: number | null = null
  if (requirement !== null && displayedTotal !== null && !capitalBreakdownUnavailable(result)) {
    const displayedMortgage = roundDetailAmount(requirement.preSuperMortgageCapitalAtFireReal)
    const displayedPostSuper = roundDetailAmount(requirement.positivePostSuperGapCapitalAtFireReal)
    const displayedLiving = displayedTotal - displayedMortgage - displayedPostSuper
    rows.push({ label: 'Living costs before super is available', value: displayedLiving })
    if (displayedMortgage !== 0) rows.push({ label: 'Mortgage costs before super is available', value: displayedMortgage })
    if (displayedPostSuper > 0) rows.push({ label: 'Extra capital needed after super access', value: displayedPostSuper })
    capitalRowsReconcile = rows.reduce((sum, row) => sum + row.value, 0) === displayedTotal

    const quickEstimateLiving = roundDetailAmount(requirement.preSuperLivingCapitalAtFireReal)
    reconciliationRows.push({ label: 'Living costs before super is available (quick estimate)', value: quickEstimateLiving })
    for (const row of rows) {
      if (row.label !== 'Living costs before super is available') {
        reconciliationRows.push({ label: row.label, value: row.value })
      }
    }
    const quickEstimate = reconciliationRows.reduce((sum, row) => sum + row.value, 0)
    reconciliationRows.push(
      { label: 'Adjustment from the full retirement projection', value: displayedTotal - quickEstimate },
      { label: 'Total investments needed at retirement', value: displayedTotal },
    )

    if (requirement.postSuperFundingGapAtFirstAccessReal < 0) {
      superFundingSurplus = Math.abs(requirement.postSuperFundingGapAtFirstAccessReal)
    }
  }

  const pensionIndex = result.projection.findIndex(({ agePensionReal }) => agePensionReal > 0)
  const agePensionStart = pensionIndex < 0 ? null : { date: result.projection[pensionIndex]!.date, alreadyReceiving: pensionIndex === 0 }
  const superAccess = Object.entries(result.superAccessByPerson).map(([id, access], index) => {
    const month = result.projection.find(({ date }) => date.slice(0, 7) === access.accessDate.slice(0, 7))
    return { id, label: personLabel(id, index), accessDate: access.accessDate, accessAge: month?.people.find(({ id: personId }) => personId === id)?.exactAge ?? null, balance: access.projectedBalanceAtAccessReal }
  })
  const events: ResultEvent[] = [{ date: fireDate, label: 'FIRE', kind: 'fire' }]
  superAccess.forEach((person) => events.push({ date: person.accessDate, label: `${person.label} — super accessible`, kind: 'super' }))
  if (agePensionStart !== null) events.push({ date: agePensionStart.date, label: 'Estimated first Age Pension payment', kind: 'pension' })
  const paidOffAtFirstFireMonth = fireDate.slice(0, 7) === result.projection[0]?.date.slice(0, 7)
    && result.mortgagesAtFire?.some(({ projectedBalanceReal }) => projectedBalanceReal > 0)
  const paidOffIndex = result.projection.findIndex((month, index, months) => month.debtBalanceReal <= 0 && (
    index === 0 ? month.debtRepaymentsReal > 0 || paidOffAtFirstFireMonth : months[index - 1]!.debtBalanceReal > 0
  ))
  if (paidOffIndex >= 0) events.push({ date: result.projection[paidOffIndex]!.date, label: 'Mortgage paid off', kind: 'mortgage' })

  return {
    rows,
    reconciliationRows,
    totalRequiredAtFire: displayedTotal,
    capitalRowsReconcile,
    emergencyFund: result.ringfencedOffsetEmergencyCashAtFireReal > 0 ? result.ringfencedOffsetEmergencyCashAtFireReal : null,
    superFundingSurplus,
    assets: result.projection.map((month) => ({ date: month.date, accessible: month.accessibleInvestableAssetsReal, nonSuper: month.nonSuperBalanceReal, cashReserves: month.cashReservesReal, retirementReserve: month.retirementCashReserveReal, emergencyFund: month.ringfencedOffsetEmergencyCashReal, excessOffset: month.mortgageExcessOffsetReal })),
    funding: result.projection.filter((month) => month.date >= fireDate).map((month) => ({ date: month.date, householdSpending: month.householdSpendingReal * 12, livingExpenses: month.expensesReal * 12, mortgage: month.debtRepaymentsReal * 12, portfolioFunding: month.retirementPortfolioWithdrawalsReal * 12 })),
    events: events.sort((a, b) => a.date.localeCompare(b.date)),
    superAccess,
    agePensionStart,
    endingBalance: result.projectedEndingBalanceAtFireReal,
    targetEndingBalance: result.targetEndingBalanceReal,
    mortgages: (result.mortgagesAtFire ?? []).filter(({ projectedBalanceReal }) => projectedBalanceReal > 0).map((mortgage) => ({ id: mortgage.id, treatment: mortgage.treatment === 'pay_off' ? 'Pay off when you retire' : 'Continue repayments', projectedBalance: mortgage.projectedBalanceReal, projectedOffset: mortgage.mortgageOffsetBalanceReal, emergencyFund: mortgage.ringfencedOffsetEmergencyCashReal, offsetAvailableForPayoff: mortgage.offsetAvailableForPayoffReal, remainingPayoffFromAssets: mortgage.remainingPayoffFromAccessibleAssetsReal })),
    financialIndependenceDate: result.financialIndependenceDate !== result.fireDate ? result.financialIndependenceDate : null,
    estimatedDebtRecyclingTaxBenefit:
      result.estimatedDebtRecyclingTaxBenefitToFireReal ?? null,
  }
}
