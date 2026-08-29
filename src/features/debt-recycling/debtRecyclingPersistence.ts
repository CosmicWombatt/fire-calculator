import {
  defaultDebtRecyclingDraft,
  type DebtRecyclingDraft,
} from './debtRecyclingDraft'

export const DEBT_RECYCLING_STORAGE_KEY = 'fire-calculator:debt-recycling-scenario'

const choices = {
  relationshipStatus: ['single', 'couple'],
  directOwnership: ['you', 'partner', 'joint50'],
  debtRecyclingOwnership: ['you', 'partner', 'joint50'],
  trancheStrategy: ['25000', '50000', '100000', '200000', 'ladder'],
} as const

export function serializeDebtRecyclingDraft(draft: DebtRecyclingDraft): string {
  return JSON.stringify({ version: 2, draft })
}

export function hydrateDebtRecyclingDraft(serialized: string | null): DebtRecyclingDraft {
  if (serialized === null) return defaultDebtRecyclingDraft
  try {
    const parsed: unknown = JSON.parse(serialized)
    if (typeof parsed !== 'object' || parsed === null || !('version' in parsed) || !('draft' in parsed)) return defaultDebtRecyclingDraft
    const record = parsed as { version: unknown; draft: unknown }
    if (![1, 2].includes(record.version as number) || typeof record.draft !== 'object' || record.draft === null) return defaultDebtRecyclingDraft
    const draft = record.draft as Record<string, unknown>
    const stringFields = [
      'yourTaxableIncome', 'partnerTaxableIncome', 'currentLoanBalance',
      'annualInterestRatePercent', 'monthlyRepayment', 'currentOffsetBalance',
      'monthlyExcessCash', 'expectedInvestmentReturnPercent',
      'incomeReturnSharePercent', 'frankingCreditRatePercent', 'inflationPercent',
    ] as const
    if (!stringFields.every((field) => typeof draft[field] === 'string')) return defaultDebtRecyclingDraft
    if (!Object.entries(choices).every(([field, values]) => values.includes(draft[field] as never))) return defaultDebtRecyclingDraft
    const { realisationStrategy: _obsolete, ...compatibleDraft } = draft
    return compatibleDraft as unknown as DebtRecyclingDraft
  } catch {
    return defaultDebtRecyclingDraft
  }
}

export function loadDebtRecyclingDraft(): DebtRecyclingDraft {
  if (typeof localStorage === 'undefined') return defaultDebtRecyclingDraft
  return hydrateDebtRecyclingDraft(localStorage.getItem(DEBT_RECYCLING_STORAGE_KEY))
}

export function hasSavedDebtRecyclingDraft(): boolean {
  return typeof localStorage !== 'undefined' && localStorage.getItem(DEBT_RECYCLING_STORAGE_KEY) !== null
}

export function saveDebtRecyclingDraft(draft: DebtRecyclingDraft): void {
  localStorage.setItem(DEBT_RECYCLING_STORAGE_KEY, serializeDebtRecyclingDraft(draft))
}

export function clearDebtRecyclingDraft(): void {
  localStorage.removeItem(DEBT_RECYCLING_STORAGE_KEY)
}
