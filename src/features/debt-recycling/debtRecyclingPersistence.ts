import { readSaved, removeSaved, writeSaved } from '../savedDraftStorage'
import {
  defaultDebtRecyclingDraft,
  type DebtRecyclingDraft,
} from './debtRecyclingDraft'

export const DEBT_RECYCLING_STORAGE_KEY = 'fire-calculator:debt-recycling-scenario'

export interface HydratedDebtRecyclingDraft {
  draft: DebtRecyclingDraft
  fallbackReason?: 'unreadable'
}

export interface DebtRecyclingDraftLoadState extends HydratedDebtRecyclingDraft {
  storage: 'available' | 'unavailable'
  saved: boolean
}

const choices = {
  relationshipStatus: ['single', 'couple'],
  directOwnership: ['you', 'partner', 'joint50'],
  debtRecyclingOwnership: ['you', 'partner', 'joint50'],
  trancheStrategy: ['25000', '50000', '100000', '200000', 'ladder'],
} as const

export function serializeDebtRecyclingDraft(draft: DebtRecyclingDraft): string {
  return JSON.stringify({ version: 2, draft })
}

export function hydrateDebtRecyclingDraftState(serialized: string | null): HydratedDebtRecyclingDraft {
  if (serialized === null) return { draft: defaultDebtRecyclingDraft }
  const unreadable: HydratedDebtRecyclingDraft = { draft: defaultDebtRecyclingDraft, fallbackReason: 'unreadable' }
  try {
    const parsed: unknown = JSON.parse(serialized)
    if (typeof parsed !== 'object' || parsed === null || !('version' in parsed) || !('draft' in parsed)) return unreadable
    if ((parsed.version !== 1 && parsed.version !== 2) || typeof parsed.draft !== 'object' || parsed.draft === null) return unreadable
    const draft = parsed.draft as Record<string, unknown>
    const stringFields = [
      'yourTaxableIncome', 'partnerTaxableIncome', 'currentLoanBalance',
      'annualInterestRatePercent', 'monthlyRepayment', 'currentOffsetBalance',
      'monthlyExcessCash', 'expectedInvestmentReturnPercent',
      'incomeReturnSharePercent', 'frankingCreditRatePercent', 'inflationPercent',
    ] as const
    if (!stringFields.every((field) => typeof draft[field] === 'string')) return unreadable
    if (!Object.entries(choices).every(([field, values]) => values.includes(draft[field] as never))) return unreadable
    const fields = [...stringFields, ...Object.keys(choices)]
    const restored = Object.fromEntries(fields.map((field) => [field, draft[field]])) as unknown as DebtRecyclingDraft
    return { draft: restored }
  } catch {
    return unreadable
  }
}

export function hydrateDebtRecyclingDraft(serialized: string | null): DebtRecyclingDraft {
  return hydrateDebtRecyclingDraftState(serialized).draft
}

export function loadDebtRecyclingDraft(): DebtRecyclingDraft {
  return loadDebtRecyclingDraftLoadState().draft
}

export function loadDebtRecyclingDraftLoadState(): DebtRecyclingDraftLoadState {
  const read = readSaved(DEBT_RECYCLING_STORAGE_KEY)
  if (!read.ok) {
    return { draft: defaultDebtRecyclingDraft, storage: 'unavailable', saved: false }
  }
  return {
    ...hydrateDebtRecyclingDraftState(read.value),
    storage: 'available',
    saved: read.value !== null,
  }
}

export function hasSavedDebtRecyclingDraft(): boolean {
  const read = readSaved(DEBT_RECYCLING_STORAGE_KEY)
  return read.ok && read.value !== null
}

export function saveDebtRecyclingDraft(draft: DebtRecyclingDraft): boolean {
  return writeSaved(DEBT_RECYCLING_STORAGE_KEY, serializeDebtRecyclingDraft(draft))
}

export function clearDebtRecyclingDraft(): boolean {
  return removeSaved(DEBT_RECYCLING_STORAGE_KEY)
}
