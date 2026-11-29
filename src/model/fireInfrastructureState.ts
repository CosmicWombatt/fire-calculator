import type { FireInputs, MortgageInput } from '../types/inputs'
import { hasMeaningfulDebt, recycleDebt } from './debtRecycling'
import type { NonSuperBalanceByPersonNominal } from './nonSuperLedger'

export interface FireMortgageDebtCharacterState {
  privateDebtNominal: number
  deductibleDebtNominal: number
  linkedDeductiblePrincipalNominal: number
  linkedDeductiblePrincipalByPersonNominal: Record<string, number>
}

export interface FireNonSuperPoolState {
  balanceByPersonNominal: Record<string, number>
  openingGainLinkedMarketValueByPersonNominal: Record<string, number>
  openingEmbeddedGainRemainingByPersonNominal: Record<string, number>
}

export interface FireNonSuperState {
  ordinary: FireNonSuperPoolState
  debtRecycled: FireNonSuperPoolState
  linkedDebtRecycledMarketValueNominal: number
  linkedDeductiblePrincipalNominal: number
  linkedDeductiblePrincipalByPersonNominal: Record<string, number>
}

export function createFireMortgageDebtCharacterState(
  mortgage: MortgageInput,
): FireMortgageDebtCharacterState {
  const enabled = mortgage.debtRecycling?.enabled === true
  const deductibleDebtNominal = enabled
    ? mortgage.debtRecycling!.currentDeductibleDebt
    : 0
  const debtPersonIds = Object.keys(
    mortgage.debtRecycling?.ownershipShareByPerson ?? {},
  )
  const linkedDeductiblePrincipalByPersonNominal = Object.fromEntries(
    debtPersonIds.map((personId) => [personId, 0]),
  )
  allocate(
    linkedDeductiblePrincipalByPersonNominal,
    deductibleDebtNominal,
    mortgage.debtRecycling?.ownershipShareByPerson ?? {},
    debtPersonIds,
  )
  return {
    privateDebtNominal:
      mortgage.currentPrincipalBalance - deductibleDebtNominal,
    deductibleDebtNominal,
    linkedDeductiblePrincipalNominal: deductibleDebtNominal,
    linkedDeductiblePrincipalByPersonNominal,
  }
}

export function reconcileFireMortgageDebtCharacterState(
  state: FireMortgageDebtCharacterState,
  closingGrossDebtNominal: number,
): FireMortgageDebtCharacterState {
  const openingGross = state.privateDebtNominal + state.deductibleDebtNominal
  const factor = openingGross === 0 ? 0 : closingGrossDebtNominal / openingGross
  const deductibleDebtNominal = state.deductibleDebtNominal * factor
  const linkedDeductiblePrincipalNominal = Math.min(
    deductibleDebtNominal,
    state.linkedDeductiblePrincipalNominal * factor,
  )
  return {
    privateDebtNominal: closingGrossDebtNominal - deductibleDebtNominal,
    deductibleDebtNominal,
    linkedDeductiblePrincipalNominal,
    linkedDeductiblePrincipalByPersonNominal: scaleLinkedByPerson(
      state.linkedDeductiblePrincipalByPersonNominal,
      state.linkedDeductiblePrincipalNominal,
      linkedDeductiblePrincipalNominal,
    ),
  }
}

export function applyMortgageClosingDebtCharacter(
  opening: FireMortgageDebtCharacterState,
  closingPrivateDebtNominal: number,
  closingDeductibleDebtNominal: number,
): FireMortgageDebtCharacterState {
  const linkedFraction = opening.deductibleDebtNominal === 0
    ? 0
    : opening.linkedDeductiblePrincipalNominal /
      opening.deductibleDebtNominal
  const linkedDeductiblePrincipalNominal = Math.min(
    closingDeductibleDebtNominal,
    closingDeductibleDebtNominal * linkedFraction,
  )
  return {
    privateDebtNominal: closingPrivateDebtNominal,
    deductibleDebtNominal: closingDeductibleDebtNominal,
    linkedDeductiblePrincipalNominal,
    linkedDeductiblePrincipalByPersonNominal: scaleLinkedByPerson(
      opening.linkedDeductiblePrincipalByPersonNominal,
      opening.linkedDeductiblePrincipalNominal,
      linkedDeductiblePrincipalNominal,
    ),
  }
}

export function cloneFireMortgageDebtCharacterState(
  state: FireMortgageDebtCharacterState,
): FireMortgageDebtCharacterState {
  return {
    ...state,
    linkedDeductiblePrincipalByPersonNominal: {
      ...state.linkedDeductiblePrincipalByPersonNominal,
    },
  }
}

export function createZeroFireNonSuperState(
  personIds: readonly string[],
): FireNonSuperState {
  return {
    ordinary: emptyPool(personIds),
    debtRecycled: emptyPool(personIds),
    linkedDebtRecycledMarketValueNominal: 0,
    linkedDeductiblePrincipalNominal: 0,
    linkedDeductiblePrincipalByPersonNominal: Object.fromEntries(
      personIds.map((id) => [id, 0]),
    ),
  }
}

export function createFireNonSuperState(
  inputs: FireInputs,
  authoritativeOpeningTotalNominal = inputs.nonSuper.balance,
): FireNonSuperState {
  const personIds = inputs.people.map(({ id }) => id)
  const ordinary = emptyPool(personIds)
  const debtRecycled = emptyPool(personIds)
  const linkedDeductiblePrincipalByPersonNominal = Object.fromEntries(
    personIds.map((id) => [id, 0]),
  )
  const enabledConfigs = inputs.debts
    .map((debt) => debt.debtRecycling)
    .filter((config) => config?.enabled === true)
  const openingDebtRecycled = enabledConfigs.reduce(
    (sum, config) => sum + config!.currentDebtRecycledInvestmentsBalance,
    0,
  )
  const openingOrdinary = inputs.nonSuper.balance - openingDebtRecycled
  allocate(ordinary.balanceByPersonNominal, openingOrdinary, inputs.nonSuper.ownershipShareByPerson, personIds)
  for (const config of enabledConfigs) {
    allocate(
      debtRecycled.balanceByPersonNominal,
      config!.currentDebtRecycledInvestmentsBalance,
      config!.ownershipShareByPerson,
      personIds,
    )
    allocate(
      linkedDeductiblePrincipalByPersonNominal,
      config!.currentDeductibleDebt,
      config!.ownershipShareByPerson,
      personIds,
    )
  }

  const gain = inputs.nonSuper.currentUnrealisedCapitalGain ?? 0
  const ordinaryGain = inputs.nonSuper.balance === 0
    ? 0
    : gain * openingOrdinary / inputs.nonSuper.balance
  const debtRecycledGain = gain - ordinaryGain
  allocate(ordinary.openingGainLinkedMarketValueByPersonNominal, openingOrdinary, inputs.nonSuper.ownershipShareByPerson, personIds)
  allocate(ordinary.openingEmbeddedGainRemainingByPersonNominal, ordinaryGain, inputs.nonSuper.ownershipShareByPerson, personIds)
  for (const config of enabledConfigs) {
    const poolValue = config!.currentDebtRecycledInvestmentsBalance
    const poolGain = openingDebtRecycled === 0
      ? 0
      : debtRecycledGain * poolValue / openingDebtRecycled
    allocate(debtRecycled.openingGainLinkedMarketValueByPersonNominal, poolValue, config!.ownershipShareByPerson, personIds)
    allocate(debtRecycled.openingEmbeddedGainRemainingByPersonNominal, poolGain, config!.ownershipShareByPerson, personIds)
  }

  // This allocates a fallback starting balance. Accumulation invests opening offset separately.
  const extraOrdinary = authoritativeOpeningTotalNominal - inputs.nonSuper.balance
  allocate(ordinary.balanceByPersonNominal, extraOrdinary, inputs.nonSuper.ownershipShareByPerson, personIds)
  return finalizeState({
    ordinary,
    debtRecycled,
    linkedDebtRecycledMarketValueNominal: openingDebtRecycled,
    linkedDeductiblePrincipalNominal: inputs.debts.reduce(
      (sum, debt) => sum + (debt.debtRecycling?.enabled === true
        ? debt.debtRecycling.currentDeductibleDebt
        : 0),
      0,
    ),
    linkedDeductiblePrincipalByPersonNominal,
  })
}

export function cloneFireNonSuperState(state: FireNonSuperState): FireNonSuperState {
  return {
    ordinary: clonePool(state.ordinary),
    debtRecycled: clonePool(state.debtRecycled),
    linkedDebtRecycledMarketValueNominal:
      state.linkedDebtRecycledMarketValueNominal,
    linkedDeductiblePrincipalNominal: state.linkedDeductiblePrincipalNominal,
    linkedDeductiblePrincipalByPersonNominal: {
      ...state.linkedDeductiblePrincipalByPersonNominal,
    },
  }
}

export function addUnlinkedToFireNonSuperPool(
  state: FireNonSuperState,
  poolName: 'ordinary' | 'debtRecycled',
  amountNominal: number,
  ownershipShareByPerson: Readonly<Record<string, number>>,
  addedByPersonNominal?: Record<string, number>,
): FireNonSuperState {
  if (!Number.isFinite(amountNominal) || amountNominal < 0) {
    throw new RangeError('non-super addition must be finite and non-negative')
  }
  const result = cloneFireNonSuperState(state)
  allocate(
    result[poolName].balanceByPersonNominal,
    amountNominal,
    ownershipShareByPerson,
    Object.keys(result[poolName].balanceByPersonNominal),
    addedByPersonNominal,
  )
  return finalizeState(result)
}

export interface FireRecyclingTransition {
  debtState: FireMortgageDebtCharacterState
  nonSuperState: FireNonSuperState
  recycledAmountNominal: number
  directRemainderNominal: number
}

export function calculateWorkingDebtRecycling(
  debtState: Pick<FireMortgageDebtCharacterState, 'privateDebtNominal' | 'deductibleDebtNominal'>,
  eligibleAdditionNominal: number,
) {
  if (!hasMeaningfulDebt(debtState.privateDebtNominal)) {
    return {
      recycledAmountNominal: 0,
      privateDebtNominal: debtState.privateDebtNominal,
      deductibleDebtNominal: debtState.deductibleDebtNominal,
    }
  }

  const recycledAmountNominal = Math.min(eligibleAdditionNominal, debtState.privateDebtNominal)
  const transition = recycleDebt({
    privateDebt: debtState.privateDebtNominal,
    deductibleDebt: debtState.deductibleDebtNominal,
    offset: 0,
  }, recycledAmountNominal)
  return {
    recycledAmountNominal,
    privateDebtNominal: transition.debtState.privateDebt,
    deductibleDebtNominal: transition.debtState.deductibleDebt,
  }
}

/** Converts debt character and invests one eligible cash amount exactly once. */
export function recycleEligibleWorkingCash(
  debtState: FireMortgageDebtCharacterState,
  nonSuperState: FireNonSuperState,
  eligibleAdditionNominal: number,
  debtRecyclingOwnership: Readonly<Record<string, number>>,
  ordinaryOwnership: Readonly<Record<string, number>>,
  addedByPersonNominal?: Record<string, number>,
): FireRecyclingTransition {
  if (!Number.isFinite(eligibleAdditionNominal) || eligibleAdditionNominal < 0) {
    throw new RangeError('eligible working addition must be finite and non-negative')
  }
  const { recycledAmountNominal, privateDebtNominal, deductibleDebtNominal } =
    calculateWorkingDebtRecycling(debtState, eligibleAdditionNominal)
  const directRemainderNominal =
    eligibleAdditionNominal - recycledAmountNominal
  const nextDebtState = {
    privateDebtNominal,
    deductibleDebtNominal,
    linkedDeductiblePrincipalNominal:
      debtState.linkedDeductiblePrincipalNominal + recycledAmountNominal,
    linkedDeductiblePrincipalByPersonNominal: {
      ...debtState.linkedDeductiblePrincipalByPersonNominal,
    },
  }
  allocate(
    nextDebtState.linkedDeductiblePrincipalByPersonNominal,
    recycledAmountNominal,
    debtRecyclingOwnership,
    Object.keys(debtRecyclingOwnership),
  )
  let nextNonSuperState = addUnlinkedToFireNonSuperPool(
    nonSuperState,
    'debtRecycled',
    recycledAmountNominal,
    debtRecyclingOwnership,
    addedByPersonNominal,
  )
  nextNonSuperState = addUnlinkedToFireNonSuperPool(
    nextNonSuperState,
    'ordinary',
    directRemainderNominal,
    ordinaryOwnership,
    addedByPersonNominal,
  )
  allocate(
    nextNonSuperState.linkedDeductiblePrincipalByPersonNominal,
    recycledAmountNominal,
    debtRecyclingOwnership,
    Object.keys(nextNonSuperState.linkedDeductiblePrincipalByPersonNominal),
  )
  nextNonSuperState.linkedDeductiblePrincipalNominal = sumRecord(
    nextNonSuperState.linkedDeductiblePrincipalByPersonNominal,
  )
  return {
    debtState: nextDebtState,
    nonSuperState: nextNonSuperState,
    recycledAmountNominal,
    directRemainderNominal,
  }
}

/** Carries opening units with their pool while preserving the authoritative owner return. */
export function applyAuthoritativeReturnToFireNonSuperState(
  state: FireNonSuperState,
  openingByPerson: NonSuperBalanceByPersonNominal,
  closingByPerson: NonSuperBalanceByPersonNominal,
): FireNonSuperState {
  const result = cloneFireNonSuperState(state)
  for (const personId of Object.keys(openingByPerson)) {
    const opening = openingByPerson[personId] ?? 0
    const delta = (closingByPerson[personId] ?? 0) - opening
    if (delta === 0 || opening === 0) continue
    for (const pool of [result.ordinary, result.debtRecycled]) {
      const poolOpening = pool.balanceByPersonNominal[personId] ?? 0
      if (poolOpening === 0) continue
      const poolDelta = delta * poolOpening / opening
      pool.balanceByPersonNominal[personId] = poolOpening + poolDelta
      pool.openingGainLinkedMarketValueByPersonNominal[personId] =
        (pool.openingGainLinkedMarketValueByPersonNominal[personId] ?? 0) *
        (poolOpening + poolDelta) / poolOpening
    }
  }
  return finalizeState(result)
}

/**
 * Reconciles non-return transactions to the authoritative person ledger.
 * Positive differences are new/unlinked ordinary money. Negative differences
 * are pro-rata sales across that owner's pools and opening/unlinked holdings.
 */
export function reconcileFireNonSuperStateToLedger(
  state: FireNonSuperState,
  targetByPerson: NonSuperBalanceByPersonNominal,
): FireNonSuperState {
  const result = cloneFireNonSuperState(state)
  for (const personId of Object.keys(targetByPerson)) {
    const current = personTotal(result, personId)
    const target = targetByPerson[personId] ?? 0
    const difference = target - current
    if (difference > 0) {
      result.ordinary.balanceByPersonNominal[personId] =
        (result.ordinary.balanceByPersonNominal[personId] ?? 0) + difference
    } else if (difference < 0 && current > 0) {
      const remainingFraction = Math.max(0, target / current)
      const openingDr = result.debtRecycled.balanceByPersonNominal[personId] ?? 0
      for (const pool of [result.ordinary, result.debtRecycled]) {
        reducePoolOwnerProRata(pool, personId, remainingFraction)
      }
      const closingDr = result.debtRecycled.balanceByPersonNominal[personId] ?? 0
      const linkedUnitRemainingFraction = openingDr === 0
        ? 1
        : Math.max(0, Math.min(1, closingDr / openingDr))
      result.linkedDeductiblePrincipalByPersonNominal[personId] =
        (result.linkedDeductiblePrincipalByPersonNominal[personId] ?? 0) *
        linkedUnitRemainingFraction
    }
  }
  return finalizeState(result)
}

export interface LinkedDrDisposalResult {
  state: FireNonSuperState
  grossSaleNominal: number
  fractionLinkedUnitsSold: number
  principalReleasedNominal: number
}

export interface OpeningEmbeddedGainDisposalResult {
  state: FireNonSuperState
  grossSaleNominal: number
  openingCohortSoldNominal: number
  realisedOpeningEmbeddedGainNominal: number
}

/**
 * Sells gross market value from one person's pool and reports only the gain
 * that was embedded at model start. Future growth is deliberately excluded.
 */
export function disposeFirePoolGross(
  state: FireNonSuperState,
  poolName: 'ordinary' | 'debtRecycled',
  personId: string,
  grossSaleNominal: number,
): OpeningEmbeddedGainDisposalResult {
  if (!Number.isFinite(grossSaleNominal) || grossSaleNominal < 0) {
    throw new RangeError('gross pool sale must be finite and non-negative')
  }
  const result = cloneFireNonSuperState(state)
  const pool = result[poolName]
  const openingPoolMarket = pool.balanceByPersonNominal[personId] ?? 0
  const actualSale = Math.min(openingPoolMarket, grossSaleNominal)
  const saleFraction = openingPoolMarket === 0
    ? 0
    : Math.min(1, actualSale / openingPoolMarket)
  const openingCohort =
    pool.openingGainLinkedMarketValueByPersonNominal[personId] ?? 0
  const openingGain =
    pool.openingEmbeddedGainRemainingByPersonNominal[personId] ?? 0
  const openingCohortSoldNominal = openingCohort * saleFraction
  const realisedOpeningEmbeddedGainNominal = openingGain * saleFraction
  reducePoolOwnerProRata(pool, personId, 1 - saleFraction)
  if (poolName === 'debtRecycled') {
    result.linkedDeductiblePrincipalByPersonNominal[personId] =
      (result.linkedDeductiblePrincipalByPersonNominal[personId] ?? 0) *
      (1 - saleFraction)
  }
  return {
    state: finalizeState(result),
    grossSaleNominal: actualSale,
    openingCohortSoldNominal,
    realisedOpeningEmbeddedGainNominal,
  }
}

/** Applies debt-purpose release from a gross DR market-value sale. */
export function disposeLinkedDebtRecycledInvestment(
  state: FireNonSuperState,
  personId: string,
  grossSaleNominal: number,
): LinkedDrDisposalResult {
  if (!Number.isFinite(grossSaleNominal) || grossSaleNominal < 0) {
    throw new RangeError('gross DR sale must be finite and non-negative')
  }
  const result = cloneFireNonSuperState(state)
  const openingMarket =
    result.debtRecycled.balanceByPersonNominal[personId] ?? 0
  const actualSale = Math.min(openingMarket, grossSaleNominal)
  const fractionLinkedUnitsSold = openingMarket === 0
    ? 0
    : Math.min(1, actualSale / openingMarket)
  const openingPrincipal =
    result.linkedDeductiblePrincipalByPersonNominal[personId] ?? 0
  const principalReleasedNominal =
    openingPrincipal * fractionLinkedUnitsSold
  reducePoolOwnerProRata(
    result.debtRecycled,
    personId,
    1 - fractionLinkedUnitsSold,
  )
  result.linkedDeductiblePrincipalByPersonNominal[personId] =
    openingPrincipal - principalReleasedNominal
  return {
    state: finalizeState(result),
    grossSaleNominal: actualSale,
    fractionLinkedUnitsSold,
    principalReleasedNominal,
  }
}

export function sumFireNonSuperState(state: FireNonSuperState): number {
  return sumRecord(state.ordinary.balanceByPersonNominal) +
    sumRecord(state.debtRecycled.balanceByPersonNominal)
}

export function fireNonSuperBalanceByPerson(
  state: FireNonSuperState,
): Record<string, number> {
  const personIds = new Set([
    ...Object.keys(state.ordinary.balanceByPersonNominal),
    ...Object.keys(state.debtRecycled.balanceByPersonNominal),
  ])
  return Object.fromEntries([...personIds].map((personId) => [
    personId,
    personTotal(state, personId),
  ]))
}

function reducePoolOwnerProRata(
  pool: FireNonSuperPoolState,
  personId: string,
  remainingFraction: number,
): void {
  const openingBalance = pool.balanceByPersonNominal[personId] ?? 0
  const linkedOpening = pool.openingGainLinkedMarketValueByPersonNominal[personId] ?? 0
  const sold = openingBalance * (1 - remainingFraction)
  const linkedSold = openingBalance === 0 ? 0 : sold * linkedOpening / openingBalance
  const linkedUnitFraction = linkedOpening === 0 ? 0 : Math.min(1, linkedSold / linkedOpening)
  pool.balanceByPersonNominal[personId] = openingBalance * remainingFraction
  pool.openingGainLinkedMarketValueByPersonNominal[personId] =
    linkedOpening * (1 - linkedUnitFraction)
  pool.openingEmbeddedGainRemainingByPersonNominal[personId] =
    (pool.openingEmbeddedGainRemainingByPersonNominal[personId] ?? 0) *
    (1 - linkedUnitFraction)
}

function finalizeState(state: FireNonSuperState): FireNonSuperState {
  state.linkedDebtRecycledMarketValueNominal =
    sumRecord(state.debtRecycled.balanceByPersonNominal)
  state.linkedDeductiblePrincipalNominal = sumRecord(
    state.linkedDeductiblePrincipalByPersonNominal,
  )
  return state
}

export function setFireLinkedDeductiblePrincipal(
  state: FireNonSuperState,
  totalNominal: number,
): FireNonSuperState {
  const result = cloneFireNonSuperState(state)
  const opening = sumRecord(result.linkedDeductiblePrincipalByPersonNominal)
  const factor = opening === 0 ? 0 : Math.max(0, totalNominal) / opening
  for (const personId of Object.keys(result.linkedDeductiblePrincipalByPersonNominal)) {
    result.linkedDeductiblePrincipalByPersonNominal[personId] *= factor
  }
  result.linkedDeductiblePrincipalNominal = Math.max(0, totalNominal)
  return result
}

export function setFireLinkedDeductiblePrincipalFromDebts(
  state: FireNonSuperState,
  debts: readonly FireMortgageDebtCharacterState[],
): FireNonSuperState {
  return setFireLinkedDeductiblePrincipalFromSources(
    state,
    debts,
    (debt) => debt,
  )
}

export function setFireLinkedDeductiblePrincipalFromDebtMonths(
  state: FireNonSuperState,
  debts: readonly {
    closingDebtCharacterState: FireMortgageDebtCharacterState
  }[],
): FireNonSuperState {
  return setFireLinkedDeductiblePrincipalFromSources(
    state,
    debts,
    (debt) => debt.closingDebtCharacterState,
  )
}

function setFireLinkedDeductiblePrincipalFromSources<T>(
  state: FireNonSuperState,
  debts: readonly T[],
  select: (debt: T) => FireMortgageDebtCharacterState,
): FireNonSuperState {
  const result = cloneFireNonSuperState(state)
  const linkedByPerson = result.linkedDeductiblePrincipalByPersonNominal
  for (const personId of Object.keys(linkedByPerson)) linkedByPerson[personId] = 0
  let total = 0
  for (const source of debts) {
    const debt = select(source)
    total += debt.linkedDeductiblePrincipalNominal
    for (const personId of Object.keys(
      debt.linkedDeductiblePrincipalByPersonNominal,
    )) {
      linkedByPerson[personId] =
        (linkedByPerson[personId] ?? 0) +
        (debt.linkedDeductiblePrincipalByPersonNominal[personId] ?? 0)
    }
  }
  result.linkedDeductiblePrincipalNominal = total
  return result
}

function emptyPool(personIds: readonly string[]): FireNonSuperPoolState {
  const zeroes = () => Object.fromEntries(personIds.map((id) => [id, 0]))
  return {
    balanceByPersonNominal: zeroes(),
    openingGainLinkedMarketValueByPersonNominal: zeroes(),
    openingEmbeddedGainRemainingByPersonNominal: zeroes(),
  }
}

function clonePool(pool: FireNonSuperPoolState): FireNonSuperPoolState {
  return {
    balanceByPersonNominal: { ...pool.balanceByPersonNominal },
    openingGainLinkedMarketValueByPersonNominal: {
      ...pool.openingGainLinkedMarketValueByPersonNominal,
    },
    openingEmbeddedGainRemainingByPersonNominal: {
      ...pool.openingEmbeddedGainRemainingByPersonNominal,
    },
  }
}

function allocate(
  target: Record<string, number>,
  amount: number,
  shares: Readonly<Record<string, number>>,
  personIds: readonly string[],
  addedByPersonNominal?: Record<string, number>,
): void {
  let assigned = 0
  personIds.forEach((personId, index) => {
    const value = index === personIds.length - 1
      ? amount - assigned
      : amount * (shares[personId] ?? 0)
    target[personId] = (target[personId] ?? 0) + value
    if (addedByPersonNominal !== undefined) {
      addedByPersonNominal[personId] = (addedByPersonNominal[personId] ?? 0) + value
    }
    assigned += value
  })
}

function personTotal(state: FireNonSuperState, personId: string): number {
  return (state.ordinary.balanceByPersonNominal[personId] ?? 0) +
    (state.debtRecycled.balanceByPersonNominal[personId] ?? 0)
}

function sumRecord(record: Readonly<Record<string, number>>): number {
  return Object.values(record).reduce((sum, value) => sum + value, 0)
}

function scaleLinkedByPerson(
  openingByPerson: Readonly<Record<string, number>>,
  openingTotal: number,
  closingTotal: number,
): Record<string, number> {
  const entries = Object.entries(openingByPerson)
  const positiveOpeningTotal = entries.reduce(
    (sum, [, value]) => sum + Math.max(0, value),
    0,
  )
  if (entries.length === 0 || openingTotal <= 0 || positiveOpeningTotal === 0) {
    return Object.fromEntries(entries.map(([personId]) => [personId, 0]))
  }
  const target = Math.max(0, closingTotal)
  const lastPositiveIndex = entries.findLastIndex(([, value]) => value > 0)
  let assigned = 0
  return Object.fromEntries(entries.map(([personId, value], index) => {
    if (value <= 0) return [personId, 0]
    const closing = index === lastPositiveIndex
      ? Math.max(0, target - assigned)
      : Math.max(
          0,
          Math.min(target - assigned, target * value / positiveOpeningTotal),
        )
    assigned += closing
    return [personId, closing]
  }))
}
