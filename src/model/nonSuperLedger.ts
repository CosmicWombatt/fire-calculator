export type NonSuperBalanceByPersonNominal = Readonly<Record<string, number>>

const RECONCILIATION_TOLERANCE = 1e-8

export function createNonSuperLedger(
  totalBalanceNominal: number,
  ownershipShareByPerson: Readonly<Record<string, number>>,
  personIds: readonly string[],
): Record<string, number> {
  assertNonNegativeFinite(totalBalanceNominal, 'totalBalanceNominal')
  const ledger: Record<string, number> = {}
  for (const personId of personIds) {
    ledger[personId] =
      totalBalanceNominal * (ownershipShareByPerson[personId] ?? 0)
  }
  return reconcileOwnedNonSuperLedger(ledger, totalBalanceNominal, personIds)
}

export function cloneNonSuperLedger(
  ledger: NonSuperBalanceByPersonNominal,
): Record<string, number> {
  return { ...ledger }
}

export function sumNonSuperLedger(
  ledger: NonSuperBalanceByPersonNominal,
): number {
  let total = 0
  for (const personId of Object.keys(ledger)) total += ledger[personId]!
  return total
}

export function addToNonSuperLedger(
  ledger: NonSuperBalanceByPersonNominal,
  additionNominal: number,
  ownershipShareByPerson: Readonly<Record<string, number>>,
  addedByPersonNominal?: Record<string, number>,
): Record<string, number> {
  assertNonNegativeFinite(additionNominal, 'additionNominal')
  const personIds = Object.keys(ledger)
  const target = sumNonSuperLedger(ledger) + additionNominal
  const updated: Record<string, number> = {}
  for (const personId of personIds) {
    const addition = additionNominal * (ownershipShareByPerson[personId] ?? 0)
    updated[personId] = ledger[personId]! + addition
    if (addedByPersonNominal !== undefined) {
      addedByPersonNominal[personId] = (addedByPersonNominal[personId] ?? 0) + addition
    }
  }
  return reconcileOwnedNonSuperLedger(updated, target, personIds)
}

export function withdrawFromNonSuperLedgerProRata(
  ledger: NonSuperBalanceByPersonNominal,
  requestedWithdrawalNominal: number,
): { balances: Record<string, number>; amountWithdrawnNominal: number } {
  assertNonNegativeFinite(requestedWithdrawalNominal, 'requestedWithdrawalNominal')
  const personIds = Object.keys(ledger)
  const openingTotal = sumNonSuperLedger(ledger)
  const amountWithdrawnNominal = Math.min(openingTotal, requestedWithdrawalNominal)
  if (amountWithdrawnNominal === 0 || openingTotal === 0) {
    return { balances: cloneNonSuperLedger(ledger), amountWithdrawnNominal: 0 }
  }
  const target = openingTotal - amountWithdrawnNominal
  const balances: Record<string, number> = {}
  for (const personId of personIds) {
    balances[personId] = target === 0
      ? 0
      : ledger[personId]! * target / openingTotal
  }
  return {
    balances: reconcileOwnedNonSuperLedger(balances, target, personIds),
    amountWithdrawnNominal,
  }
}

/**
 * Attributes an already-authoritative household return without changing it.
 * Natural owner returns are scaled to the household amount when that is safe;
 * otherwise the return is spread pro-rata across positive opening balances.
 */
export function applyHouseholdReturnToNonSuperLedger(
  ledger: NonSuperBalanceByPersonNominal,
  householdReturnNominal: number,
  monthlyEffectiveReturnByPerson: Readonly<Record<string, number>> = {},
): Record<string, number> {
  if (!Number.isFinite(householdReturnNominal)) {
    throw new RangeError('householdReturnNominal must be finite')
  }
  const personIds = Object.keys(ledger)
  const openingTotal = sumNonSuperLedger(ledger)
  if (openingTotal === 0 || householdReturnNominal === 0) {
    return cloneNonSuperLedger(ledger)
  }

  const naturalReturns: Record<string, number> = {}
  for (const personId of personIds) {
    naturalReturns[personId] = ledger[personId]! > 0
      ? ledger[personId]! * (monthlyEffectiveReturnByPerson[personId] ?? 0)
      : 0
  }
  const naturalTotal = sumNonSuperLedger(naturalReturns)
  const scale = naturalTotal === 0 ? 0 : householdReturnNominal / naturalTotal
  const canScaleNaturally =
    scale > 0 &&
    personIds.every((personId) => ledger[personId]! + naturalReturns[personId]! * scale >= 0)

  const updated: Record<string, number> = {}
  for (const personId of personIds) {
    const opening = ledger[personId]!
    const attributedReturn = canScaleNaturally
      ? naturalReturns[personId]! * scale
      : householdReturnNominal * opening / openingTotal
    updated[personId] = opening + attributedReturn
  }
  return reconcileOwnedNonSuperLedger(
    updated,
    openingTotal + householdReturnNominal,
    personIds,
  )
}

/** Applies each owner's return directly to that owner's evolving balance. */
export function applyPersonReturnsToNonSuperLedger(
  ledger: NonSuperBalanceByPersonNominal,
  monthlyEffectiveReturnByPerson: Readonly<Record<string, number>>,
): {
  balances: Record<string, number>
  returnByPersonNominal: Record<string, number>
  totalReturnNominal: number
} {
  const personIds = Object.keys(ledger)
  const returnByPersonNominal: Record<string, number> = {}
  let totalReturnNominal = 0
  let openingTotal = 0
  const balances: Record<string, number> = {}
  for (const personId of personIds) {
    const monthlyReturn = monthlyEffectiveReturnByPerson[personId]
    if (monthlyReturn === undefined || !Number.isFinite(monthlyReturn)) {
      throw new RangeError(`Missing finite monthly return for person ${personId}`)
    }
    const amount = ledger[personId]! * monthlyReturn
    if (ledger[personId]! + amount < 0) {
      throw new RangeError(`monthly return would make ${personId} non-super negative`)
    }
    returnByPersonNominal[personId] = amount
    totalReturnNominal += amount
    openingTotal += ledger[personId]!
    balances[personId] = ledger[personId]! + amount
  }
  const target = openingTotal + totalReturnNominal
  return {
    balances: reconcileOwnedNonSuperLedger(balances, target, personIds),
    returnByPersonNominal,
    totalReturnNominal,
  }
}

export function reconcileNonSuperLedger(
  ledger: NonSuperBalanceByPersonNominal,
  expectedTotalNominal: number,
  personIds: readonly string[] = Object.keys(ledger),
): Record<string, number> {
  assertNonNegativeFinite(expectedTotalNominal, 'expectedTotalNominal')
  const result: Record<string, number> = {}
  for (const personId of personIds) {
    result[personId] = ledger[personId] ?? 0
  }
  return reconcileOwnedNonSuperLedger(result, expectedTotalNominal, personIds)
}

function reconcileOwnedNonSuperLedger(
  result: Record<string, number>,
  expectedTotalNominal: number,
  personIds: readonly string[],
): Record<string, number> {
  let actualTotal = 0
  const tolerance = RECONCILIATION_TOLERANCE * Math.max(1, expectedTotalNominal)
  for (const personId of personIds) {
    const rawBalance = result[personId] ?? 0
    const balance = rawBalance < 0 && rawBalance >= -tolerance ? 0 : rawBalance
    assertNonNegativeFinite(balance, `nonSuperBalanceByPersonNominal.${personId}`)
    result[personId] = balance
    actualTotal += balance
  }
  const difference = expectedTotalNominal - actualTotal
  if (Math.abs(difference) > tolerance) {
    throw new RangeError(`person-attributed non-super balances do not reconcile: expected ${expectedTotalNominal}, actual ${sumNonSuperLedger(result)}`)
  }
  if (expectedTotalNominal === 0) {
    for (const personId of personIds) result[personId] = 0
    return result
  }
  if (difference !== 0 && personIds.length > 0) {
    let recipient = personIds[0]!
    for (let index = 1; index < personIds.length; index += 1) {
      const personId = personIds[index]!
      if (result[personId]! > result[recipient]!) recipient = personId
    }
    result[recipient] += difference
  }
  return result
}

function assertNonNegativeFinite(value: number, name: string): void {
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError(`${name} must be a finite non-negative number`)
  }
}
