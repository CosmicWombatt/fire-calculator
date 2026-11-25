import type { FireInputs } from '../types/inputs'
import {
  cloneFireNonSuperState,
  createFireNonSuperState,
  fireNonSuperBalanceByPerson,
  reconcileFireNonSuperStateToLedger,
  sumFireNonSuperState,
  type FireNonSuperPoolState,
  type FireNonSuperState,
} from './fireInfrastructureState'
import {
  cloneNonSuperLedger,
  reconcileNonSuperLedger,
  type NonSuperBalanceByPersonNominal,
} from './nonSuperLedger'
import {
  cloneRetirementStartingState,
  type RetirementStartingState,
} from './retirementSimulation'

/** Builds one coherent, non-mutating hypothetical retirement-start portfolio. */
export function buildAuthoritativeCapitalTrialState(args: {
  inputs: FireInputs
  candidateState: RetirementStartingState
  trialNonSuperNominal: number
}): RetirementStartingState {
  const { inputs, candidateState, trialNonSuperNominal } = args
  if (!Number.isFinite(trialNonSuperNominal) || trialNonSuperNominal < 0) {
    throw new RangeError('trial accessible capital must be finite and non-negative')
  }
  const candidate = cloneRetirementStartingState(candidateState)
  const actualTotal = candidate.nonSuperInvestmentsBalanceNominal
  const candidateLedger = candidate.nonSuperBalanceByPersonNominal === undefined
    ? allocateByOwnership(actualTotal, inputs.nonSuper.ownershipShareByPerson)
    : cloneNonSuperLedger(candidate.nonSuperBalanceByPersonNominal)
  const actualFireState = candidate.fireNonSuperState === undefined
    ? reconcileFireNonSuperStateToLedger(
        createFireNonSuperState(inputs, actualTotal),
        candidateLedger,
      )
    : cloneFireNonSuperState(candidate.fireNonSuperState)
  const debtRecyclingEnabled = inputs.debts.some(
    ({ debtRecycling }) => debtRecycling?.enabled === true,
  ) || actualFireState.linkedDebtRecycledMarketValueNominal > 0 ||
    actualFireState.linkedDeductiblePrincipalNominal > 0
  const remainingOpeningGain = sumRecordFields(
    actualFireState,
    'openingEmbeddedGainRemainingByPersonNominal',
  )

  if (trialNonSuperNominal === actualTotal) {
    return {
      ...candidate,
      nonSuperInvestmentsBalanceNominal: trialNonSuperNominal,
      nonSuperBalanceByPersonNominal: candidateLedger,
      fireNonSuperState: actualFireState,
    }
  }

  let trialFireState = actualTotal > 0 &&
      (!debtRecyclingEnabled || trialNonSuperNominal <= actualTotal)
    ? scaleDown(actualFireState, trialNonSuperNominal / actualTotal)
    : addOrdinaryTrialCapital(
        actualFireState,
        trialNonSuperNominal - actualTotal,
        actualTotal,
        inputs.nonSuper.futureAdditionsOwnershipShareByPerson,
      )
  const trialLedger = debtRecyclingEnabled
    ? reconcileNonSuperLedger(
        fireNonSuperBalanceByPerson(trialFireState),
        trialNonSuperNominal,
        inputs.people.map(({ id }) => id),
      )
    : allocateByOwnership(
        trialNonSuperNominal,
        actualTotal === 0
          ? inputs.nonSuper.futureAdditionsOwnershipShareByPerson
          : Object.fromEntries(inputs.people.map(({ id }) => [
              id,
              (candidateLedger[id] ?? 0) / actualTotal,
            ])),
      )
  if (!debtRecyclingEnabled) {
    trialFireState = reconcileFireNonSuperStateToLedger(
      trialNonSuperNominal <= actualTotal || remainingOpeningGain === 0
        ? actualFireState
        : trialFireState,
      trialLedger,
    )
  }
  const trialDebts = candidate.debts.map((debt) => {
    if (
      !debtRecyclingEnabled ||
      trialNonSuperNominal > actualTotal ||
      actualTotal === 0 ||
      debt.debtCharacterState === undefined
    ) return debt
    const scale = trialNonSuperNominal / actualTotal
    const opening = debt.debtCharacterState
    const linkedClosing = opening.linkedDeductiblePrincipalNominal * scale
    const released = opening.linkedDeductiblePrincipalNominal - linkedClosing
    return {
      ...debt,
      debtCharacterState: {
        privateDebtNominal: opening.privateDebtNominal + released,
        deductibleDebtNominal: opening.deductibleDebtNominal - released,
        linkedDeductiblePrincipalNominal: linkedClosing,
        linkedDeductiblePrincipalByPersonNominal: Object.fromEntries(
          Object.entries(
            opening.linkedDeductiblePrincipalByPersonNominal,
          ).map(([personId, value]) => [personId, value * scale]),
        ),
      },
    }
  })
  const fireTotal = sumFireNonSuperState(trialFireState)
  if (Math.abs(fireTotal - trialNonSuperNominal) > 1e-7) {
    throw new RangeError('capital trial FIRE state does not reconcile to trial total')
  }
  return {
    ...candidate,
    nonSuperInvestmentsBalanceNominal: trialNonSuperNominal,
    nonSuperBalanceByPersonNominal: trialLedger,
    fireNonSuperState: trialFireState,
    debts: trialDebts,
  }
}

function scaleDown(state: FireNonSuperState, scale: number): FireNonSuperState {
  const result = cloneFireNonSuperState(state)
  scalePool(result.ordinary, scale)
  scalePool(result.debtRecycled, scale)
  scaleRecord(result.linkedDeductiblePrincipalByPersonNominal, scale)
  result.linkedDebtRecycledMarketValueNominal *= scale
  result.linkedDeductiblePrincipalNominal *= scale
  return result
}

function addOrdinaryTrialCapital(
  state: FireNonSuperState,
  extra: number,
  actualTotal: number,
  ownership: Readonly<Record<string, number>>,
): FireNonSuperState {
  const result = cloneFireNonSuperState(state)
  if (extra <= 0) return result
  const linkedRatio = actualTotal === 0
    ? 0
    : sumRecordFields(state, 'openingGainLinkedMarketValueByPersonNominal') /
      actualTotal
  const gainRatio = actualTotal === 0
    ? 0
    : sumRecordFields(state, 'openingEmbeddedGainRemainingByPersonNominal') /
      actualTotal
  addAllocated(result.ordinary.balanceByPersonNominal, extra, ownership)
  addAllocated(
    result.ordinary.openingGainLinkedMarketValueByPersonNominal,
    extra * linkedRatio,
    ownership,
  )
  addAllocated(
    result.ordinary.openingEmbeddedGainRemainingByPersonNominal,
    extra * gainRatio,
    ownership,
  )
  return result
}

function scalePool(pool: FireNonSuperPoolState, scale: number): void {
  scaleRecord(pool.balanceByPersonNominal, scale)
  scaleRecord(pool.openingGainLinkedMarketValueByPersonNominal, scale)
  scaleRecord(pool.openingEmbeddedGainRemainingByPersonNominal, scale)
}

function scaleRecord(record: Record<string, number>, scale: number): void {
  for (const personId of Object.keys(record)) record[personId] *= scale
}

function addAllocated(
  record: Record<string, number>,
  amount: number,
  ownership: Readonly<Record<string, number>>,
): void {
  const allocated = allocateByOwnership(amount, ownership)
  for (const [personId, value] of Object.entries(allocated)) {
    record[personId] = (record[personId] ?? 0) + value
  }
}

function allocateByOwnership(
  total: number,
  ownership: Readonly<Record<string, number>>,
): NonSuperBalanceByPersonNominal {
  const entries = Object.entries(ownership)
  if (entries.length === 0) throw new RangeError('capital ownership must not be empty')
  let assigned = 0
  return Object.fromEntries(entries.map(([personId, share], index) => {
    const value = index === entries.length - 1
      ? total - assigned
      : total * share
    assigned += value
    return [personId, value]
  }))
}

function sumRecordFields(
  state: FireNonSuperState,
  field: 'openingGainLinkedMarketValueByPersonNominal' |
    'openingEmbeddedGainRemainingByPersonNominal',
): number {
  return [state.ordinary, state.debtRecycled].reduce(
    (total, pool) => total + Object.values(pool[field]).reduce(
      (sum, value) => sum + value,
      0,
    ),
    0,
  )
}
