import type { FireResult } from '../../engine'

export interface CapitalRequirementRow {
  label: 'Living expenses funding' | 'Mortgage' | 'Super top-up required'
  value: number
}

export interface SecondaryFireResultView {
  rows: CapitalRequirementRow[]
  totalRequiredAtFire: number
  emergencyFund: number | null
  superFundingSurplus: number | null
}

export function buildSecondaryFireResultView(
  result: FireResult,
): SecondaryFireResultView | null {
  const requirement = result.capitalRequirementAtFire
  if (result.fireDate === null || requirement === null) return null

  const rows: CapitalRequirementRow[] = []
  if (requirement.preSuperLivingCapitalAtFireReal !== 0) {
    rows.push({
      label: 'Living expenses funding',
      value: requirement.preSuperLivingCapitalAtFireReal,
    })
  }
  if (requirement.preSuperMortgageCapitalAtFireReal !== 0) {
    rows.push({
      label: 'Mortgage',
      value: requirement.preSuperMortgageCapitalAtFireReal,
    })
  }
  if (requirement.positivePostSuperGapCapitalAtFireReal > 0) {
    rows.push({
      label: 'Super top-up required',
      value: requirement.positivePostSuperGapCapitalAtFireReal,
    })
  }

  return {
    rows,
    totalRequiredAtFire: requirement.totalRequiredAccessibleCapitalAtFireReal,
    emergencyFund: result.ringfencedOffsetEmergencyCashAtFireReal > 0
      ? result.ringfencedOffsetEmergencyCashAtFireReal
      : null,
    superFundingSurplus: requirement.postSuperFundingGapAtFirstAccessReal < 0
      ? Math.abs(requirement.postSuperFundingGapAtFirstAccessReal)
      : null,
  }
}

export function formatResultMoney(value: number): string {
  return new Intl.NumberFormat('en-AU', {
    style: 'currency',
    currency: 'AUD',
    maximumFractionDigits: 0,
  }).format(value)
}
