export type NonSuperBalanceByPersonNominal = Readonly<Record<string, number>>

const RECONCILIATION_TOLERANCE = 1e-8

export function createNonSuperLedger(
  totalBalanceNominal: number,
  ownershipShareByPerson: Readonly<Record<string, number>>,
  personIds: readonly string[],
): Record<string, number> {
  assertNonNegativeFinite(totalBalanceNominal, 'totalBalanceNominal')
  const ledger = Object.fromEntries(personIds.map((personId) => [
    personId,
    totalBalanceNominal * (ownershipShareByPerson[personId] ?? 0),
  ]))
  return reconcileNonSuperLedger(ledger, totalBalanceNominal, personIds)
}

export function cloneNonSuperLedger(
  ledger: NonSuperBalanceByPersonNominal,
): Record<string, number> {
  return { ...ledger }
}

export function sumNonSuperLedger(
  ledger: NonSuperBalanceByPersonNominal,
): number {
  return Object.values(ledger).reduce((sum, balance) => sum + balance, 0)
}

export function addToNonSuperLedger(
  ledger: NonSuperBalanceByPersonNominal,
  additionNominal: number,
  ownershipShareByPerson: Readonly<Record<string, number>>,
): Record<string, number> {
  assertNonNegativeFinite(additionNominal, 'additionNominal')
  const personIds = Object.keys(ledger)
  const target = sumNonSuperLedger(ledger) + additionNominal
  const updated = Object.fromEntries(personIds.map((personId) => [
    personId,
    ledger[personId]! + additionNominal * (ownershipShareByPerson[personId] ?? 0),
  ]))
  return reconcileNonSuperLedger(updated, target, personIds)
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
  const balances = target === 0
    ? Object.fromEntries(personIds.map((personId) => [personId, 0]))
    : Object.fromEntries(personIds.map((personId) => [
        personId,
        ledger[personId]! * target / openingTotal,
      ]))
  return {
    balances: reconcileNonSuperLedger(balances, target, personIds),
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

  const naturalReturns = Object.fromEntries(personIds.map((personId) => [
    personId,
    ledger[personId]! > 0
      ? ledger[personId]! * (monthlyEffectiveReturnByPerson[personId] ?? 0)
      : 0,
  ]))
  const naturalTotal = sumNonSuperLedger(naturalReturns)
  const scale = naturalTotal === 0 ? 0 : householdReturnNominal / naturalTotal
  const canScaleNaturally =
    scale > 0 &&
    personIds.every((personId) => ledger[personId]! + naturalReturns[personId]! * scale >= 0)

  const updated = Object.fromEntries(personIds.map((personId) => {
    const opening = ledger[personId]!
    const attributedReturn = canScaleNaturally
      ? naturalReturns[personId]! * scale
      : householdReturnNominal * opening / openingTotal
    return [personId, opening + attributedReturn]
  }))
  return reconcileNonSuperLedger(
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
  const returnByPersonNominal = Object.fromEntries(personIds.map((personId) => {
    const monthlyReturn = monthlyEffectiveReturnByPerson[personId]
    if (monthlyReturn === undefined || !Number.isFinite(monthlyReturn)) {
      throw new RangeError(`Missing finite monthly return for person ${personId}`)
    }
    const amount = ledger[personId]! * monthlyReturn
    if (ledger[personId]! + amount < 0) {
      throw new RangeError(`monthly return would make ${personId} non-super negative`)
    }
    return [personId, amount]
  }))
  const totalReturnNominal = sumNonSuperLedger(returnByPersonNominal)
  const target = sumNonSuperLedger(ledger) + totalReturnNominal
  const balances = Object.fromEntries(personIds.map((personId) => [
    personId,
    ledger[personId]! + returnByPersonNominal[personId]!,
  ]))
  return {
    balances: reconcileNonSuperLedger(balances, target, personIds),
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
  const result = Object.fromEntries(personIds.map((personId) => {
    const rawBalance = ledger[personId] ?? 0
    const tolerance = RECONCILIATION_TOLERANCE * Math.max(1, expectedTotalNominal)
    const balance = rawBalance < 0 && rawBalance >= -tolerance ? 0 : rawBalance
    assertNonNegativeFinite(balance, `nonSuperBalanceByPersonNominal.${personId}`)
    return [personId, balance]
  }))
  const difference = expectedTotalNominal - sumNonSuperLedger(result)
  const tolerance = RECONCILIATION_TOLERANCE * Math.max(1, expectedTotalNominal)
  if (Math.abs(difference) > tolerance) {
    throw new RangeError(`person-attributed non-super balances do not reconcile: expected ${expectedTotalNominal}, actual ${sumNonSuperLedger(result)}`)
  }
  if (expectedTotalNominal === 0) {
    return Object.fromEntries(personIds.map((personId) => [personId, 0]))
  }
  if (difference !== 0 && personIds.length > 0) {
    const recipient = [...personIds].sort((left, right) => result[right]! - result[left]!)[0]!
    result[recipient] += difference
  }
  return result
}

function assertNonNegativeFinite(value: number, name: string): void {
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError(`${name} must be a finite non-negative number`)
  }
}
