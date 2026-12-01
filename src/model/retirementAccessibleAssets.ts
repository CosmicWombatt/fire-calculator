import { sumNonSuperLedger } from './nonSuperLedger'
import type { RetirementSimulationMonth } from './retirementSimulation'

export function closingAccessibleAssetsNominal(month: RetirementSimulationMonth): number {
  const accessibleSuper = month.people.reduce((sum, person) =>
    sum + (person.superAccessibleForEndOfMonth
      ? person.closingAccumulationSuperBalanceNominal + person.closingRetirementPhaseSuperBalanceNominal
      : 0),
  0)
  return sumNonSuperLedger(month.closingNonSuperBalanceByPersonNominal) +
    accessibleSuper +
    month.closingRetirementCashReserveNominal
}
