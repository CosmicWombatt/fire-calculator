import type { RecyclingTrancheStrategy } from '../types/debtRecycling'

const LADDER_TRANCHES = [25_000, 50_000, 100_000, 200_000] as const

export function standardRecyclingTrancheTarget(
  strategy: RecyclingTrancheStrategy,
  completedEvents: number,
): number {
  if (!Number.isSafeInteger(completedEvents) || completedEvents < 0) {
    throw new RangeError('completedEvents must be a non-negative safe integer')
  }
  if (strategy.type === 'fixed') return strategy.trancheNominal
  return LADDER_TRANCHES[Math.min(completedEvents, LADDER_TRANCHES.length - 1)]!
}

export function currentRecyclingTarget(
  strategy: RecyclingTrancheStrategy,
  completedEvents: number,
  remainingPrivateDebt: number,
): number | null {
  if (!Number.isFinite(remainingPrivateDebt) || remainingPrivateDebt < 0) {
    throw new RangeError('remainingPrivateDebt must be finite and not negative')
  }
  if (remainingPrivateDebt === 0) return null
  return Math.min(
    standardRecyclingTrancheTarget(strategy, completedEvents),
    remainingPrivateDebt,
  )
}
