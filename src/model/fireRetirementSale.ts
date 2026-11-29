import {
  cloneFireMortgageDebtCharacterState,
  cloneFireNonSuperState,
  fireNonSuperBalanceByPerson,
  reconcileFireNonSuperStateToLedger,
  sumFireNonSuperState,
  type FireMortgageDebtCharacterState,
  type FireNonSuperState,
} from './fireInfrastructureState'
import { withdrawFromNonSuperLedgerProRata } from './nonSuperLedger'
import type { RetirementInvestmentTaxState } from './retirementInvestmentTaxShadow'

export interface FireRetirementSaleState {
  nonSuper: FireNonSuperState
  debtById: Readonly<Record<string, FireMortgageDebtCharacterState>>
  taxState?: RetirementInvestmentTaxState
}

export interface FireRetirementSalePlan {
  requestedNetCashNominal: number
  grossSaleNominal: number
  netCashProducedNominal: number
  saleTaxFundingShortfallNominal: number
  unfundedNetCashNominal: number
  totalExternalFundingNeedNominal: number
  sourceExhausted: boolean
  saleByPersonNominal: Readonly<Record<string, number>>
  ordinarySaleByPersonNominal: Readonly<Record<string, number>>
  debtRecycledSaleByPersonNominal: Readonly<Record<string, number>>
  openingCohortSoldByPersonNominal: Readonly<Record<string, number>>
  realisedOpeningEmbeddedGainByPersonNominal: Readonly<Record<string, number>>
  linkedPrincipalReleasedByPersonNominal: Readonly<Record<string, number>>
  incrementalSaleTaxNominal: number
  incrementalSaleTaxByPersonNominal: Readonly<Record<string, number>>
  openingFingerprint: string
  closingState: FireRetirementSaleState
}

/** MODEL §17.1 attributes the tax actually paid out of pooled sale proceeds. */
export function allocateSaleTaxPaidByPerson(
  sale: Pick<FireRetirementSalePlan, 'saleByPersonNominal' | 'incrementalSaleTaxByPersonNominal'>,
  taxPaidNominal: number,
): Readonly<Record<string, number>> {
  const paidByPerson: Record<string, number> = Object.create(null)
  const grossProceeds = Object.entries(sale.saleByPersonNominal)
  let paidFromOwnProceeds = 0
  let remainingProceeds = 0
  for (const [id, gross] of grossProceeds) {
    const ownTaxPaid = Math.min(gross, sale.incrementalSaleTaxByPersonNominal[id] ?? 0)
    paidByPerson[id] = ownTaxPaid
    paidFromOwnProceeds += ownTaxPaid
    remainingProceeds += gross - ownTaxPaid
  }

  // A household Medicare adjustment can raise tax for an owner who sold nothing.
  const pooledTax = taxPaidNominal - paidFromOwnProceeds
  if (pooledTax > 0 && remainingProceeds > 0) {
    const fraction = Math.min(1, pooledTax / remainingProceeds)
    for (const [id, gross] of grossProceeds) {
      const ownTaxPaid = paidByPerson[id]!
      paidByPerson[id] = ownTaxPaid + (gross - ownTaxPaid) * fraction
    }
  }
  return paidByPerson
}

const planOrigins = new WeakMap<FireRetirementSalePlan, FireRetirementSaleState>()
let nextPlanId = 1

export function planFireRetirementNonSuperSale(
  state: FireRetirementSaleState,
  requestedNetCashNominal: number,
  ownerPersonId?: string,
  evaluateTax?: (
    realisedGainByPersonNominal: Readonly<Record<string, number>>,
  ) => {
    incrementalTaxNominal: number
    incrementalTaxByPersonNominal: Readonly<Record<string, number>>
    closingTaxState?: RetirementInvestmentTaxState
  },
): FireRetirementSalePlan {
  if (!Number.isFinite(requestedNetCashNominal) || requestedNetCashNominal < 0) {
    throw new RangeError('requested retirement cash must be finite and non-negative')
  }
  const availableByPerson = fireNonSuperBalanceByPerson(state.nonSuper)
  const available = ownerPersonId === undefined
    ? Object.values(availableByPerson).reduce((sum, value) => sum + value, 0)
    : availableByPerson[ownerPersonId] ?? 0
  const openingGain = Object.values(
    state.nonSuper.ordinary.openingEmbeddedGainRemainingByPersonNominal,
  ).reduce((sum, value) => sum + value, 0) + Object.values(
    state.nonSuper.debtRecycled.openingEmbeddedGainRemainingByPersonNominal,
  ).reduce((sum, value) => sum + value, 0)
  const finish = (grossPlan: FireRetirementSalePlan): FireRetirementSalePlan => {
    const tax = openingGain === 0 || evaluateTax === undefined
      ? {
          incrementalTaxNominal: 0,
          incrementalTaxByPersonNominal: Object.fromEntries(
            Object.keys(availableByPerson).map((id) => [id, 0]),
          ),
          closingTaxState: state.taxState,
        }
      : evaluateTax(grossPlan.realisedOpeningEmbeddedGainByPersonNominal)
    const netCashProducedNominal = Math.max(
      0,
      grossPlan.grossSaleNominal - tax.incrementalTaxNominal,
    )
    const saleTaxFundingShortfallNominal = Math.max(
      0,
      tax.incrementalTaxNominal - grossPlan.grossSaleNominal,
    )
    const unfundedNetCashNominal = Math.max(
      0,
      requestedNetCashNominal - netCashProducedNominal,
    )
    const plan = {
      ...grossPlan,
      requestedNetCashNominal,
      netCashProducedNominal,
      saleTaxFundingShortfallNominal,
      unfundedNetCashNominal,
      totalExternalFundingNeedNominal:
        unfundedNetCashNominal + saleTaxFundingShortfallNominal,
      incrementalSaleTaxNominal: tax.incrementalTaxNominal,
      incrementalSaleTaxByPersonNominal:
        tax.incrementalTaxByPersonNominal,
      closingState: {
        ...grossPlan.closingState,
        ...(tax.closingTaxState === undefined
          ? {}
          : { taxState: tax.closingTaxState }),
      },
    }
    planOrigins.set(plan, state)
    return plan
  }
  if (openingGain === 0 || evaluateTax === undefined || requestedNetCashNominal === 0) {
    return finish(planGrossFireRetirementNonSuperSale(
      state,
      Math.min(requestedNetCashNominal, available),
      ownerPersonId,
    ))
  }
  const fullPlan = planGrossFireRetirementNonSuperSale(state, available, ownerPersonId)
  const fullTax = evaluateTax(fullPlan.realisedOpeningEmbeddedGainByPersonNominal)
  const fullNet = Math.max(0, available - fullTax.incrementalTaxNominal)
  if (fullNet <= requestedNetCashNominal) return finish(fullPlan)
  let lower = Math.min(requestedNetCashNominal, available)
  let upper = available
  for (let iteration = 0; iteration < 80 && upper - lower > 1e-8; iteration += 1) {
    const midpoint = (lower + upper) / 2
    const trial = planGrossFireRetirementNonSuperSale(state, midpoint, ownerPersonId)
    const tax = evaluateTax(trial.realisedOpeningEmbeddedGainByPersonNominal)
    if (midpoint - tax.incrementalTaxNominal >= requestedNetCashNominal) {
      upper = midpoint
    } else {
      lower = midpoint
    }
  }
  return finish(planGrossFireRetirementNonSuperSale(state, upper, ownerPersonId))
}

function planGrossFireRetirementNonSuperSale(
  state: FireRetirementSaleState,
  grossSaleNominal: number,
  ownerPersonId?: string,
): FireRetirementSalePlan {
  const opening = state
  const openingByPerson = fireNonSuperBalanceByPerson(opening.nonSuper)
  const withdrawal = ownerPersonId === undefined
    ? withdrawFromNonSuperLedgerProRata(openingByPerson, grossSaleNominal)
    : (() => {
        const amountWithdrawnNominal = Math.min(
          openingByPerson[ownerPersonId] ?? 0,
          grossSaleNominal,
        )
        return {
          balances: {
            ...openingByPerson,
            [ownerPersonId]:
              (openingByPerson[ownerPersonId] ?? 0) - amountWithdrawnNominal,
          },
          amountWithdrawnNominal,
        }
      })()
  const personIds = Object.keys(openingByPerson)
  const simpleOrdinaryState =
    opening.nonSuper.linkedDebtRecycledMarketValueNominal === 0 &&
    opening.nonSuper.linkedDeductiblePrincipalNominal === 0 &&
    personIds.every((id) =>
      (opening.nonSuper.ordinary.openingGainLinkedMarketValueByPersonNominal[id] ?? 0) === 0 &&
      (opening.nonSuper.ordinary.openingEmbeddedGainRemainingByPersonNominal[id] ?? 0) === 0)
  const closingNonSuper = simpleOrdinaryState
    ? (() => {
        const result = cloneFireNonSuperState(opening.nonSuper)
        result.ordinary.balanceByPersonNominal = { ...withdrawal.balances }
        return result
      })()
    : reconcileFireNonSuperStateToLedger(opening.nonSuper, withdrawal.balances)
  const difference = (select: (s: FireNonSuperState, id: string) => number) =>
    Object.fromEntries(personIds.map((id) => [id, Math.max(0,
      select(opening.nonSuper, id) - select(closingNonSuper, id),
    )]))
  const ordinary = difference((s, id) => s.ordinary.balanceByPersonNominal[id] ?? 0)
  const dr = difference((s, id) => s.debtRecycled.balanceByPersonNominal[id] ?? 0)
  const cohort = difference((s, id) =>
    (s.ordinary.openingGainLinkedMarketValueByPersonNominal[id] ?? 0) +
    (s.debtRecycled.openingGainLinkedMarketValueByPersonNominal[id] ?? 0))
  const gain = difference((s, id) =>
    (s.ordinary.openingEmbeddedGainRemainingByPersonNominal[id] ?? 0) +
    (s.debtRecycled.openingEmbeddedGainRemainingByPersonNominal[id] ?? 0))
  const principal = difference((s, id) =>
    s.linkedDeductiblePrincipalByPersonNominal[id] ?? 0)
  const debtById = Object.fromEntries(Object.entries(opening.debtById).map(
    ([id, debt]) => [id, cloneFireMortgageDebtCharacterState(debt)],
  ))
  for (const personId of personIds) {
    let remainingRelease = principal[personId] ?? 0
    const eligible = Object.entries(debtById).filter(([, debt]) =>
      (debt.linkedDeductiblePrincipalByPersonNominal[personId] ?? 0) > 0)
    const totalPersonLinked = eligible.reduce(
      (sum, [, debt]) => sum +
        (debt.linkedDeductiblePrincipalByPersonNominal[personId] ?? 0),
      0,
    )
    eligible.forEach(([id, debt], index) => {
      const personLinked =
        debt.linkedDeductiblePrincipalByPersonNominal[personId] ?? 0
      const amount = index === eligible.length - 1
        ? remainingRelease
        : totalPersonLinked === 0
          ? 0
          : (principal[personId] ?? 0) * personLinked / totalPersonLinked
      const linkedByPerson = {
        ...debt.linkedDeductiblePrincipalByPersonNominal,
        [personId]: personLinked - amount,
      }
      debtById[id] = {
        privateDebtNominal: debt.privateDebtNominal + amount,
        deductibleDebtNominal: debt.deductibleDebtNominal - amount,
        linkedDeductiblePrincipalNominal:
          debt.linkedDeductiblePrincipalNominal - amount,
        linkedDeductiblePrincipalByPersonNominal: linkedByPerson,
      }
      remainingRelease -= amount
    })
    if (Math.abs(remainingRelease) > 1e-7) {
      throw new RangeError(
        `released linked principal exceeds debt linkage for ${personId}`,
      )
    }
  }
  const plan: FireRetirementSalePlan = {
    requestedNetCashNominal: grossSaleNominal,
    grossSaleNominal: withdrawal.amountWithdrawnNominal,
    netCashProducedNominal: withdrawal.amountWithdrawnNominal,
    saleTaxFundingShortfallNominal: 0,
    unfundedNetCashNominal: grossSaleNominal - withdrawal.amountWithdrawnNominal,
    totalExternalFundingNeedNominal:
      grossSaleNominal - withdrawal.amountWithdrawnNominal,
    sourceExhausted:
      withdrawal.amountWithdrawnNominal >=
        sumFireNonSuperState(opening.nonSuper) - 1e-8,
    saleByPersonNominal: difference((s, id) =>
      (s.ordinary.balanceByPersonNominal[id] ?? 0) +
      (s.debtRecycled.balanceByPersonNominal[id] ?? 0)),
    ordinarySaleByPersonNominal: ordinary,
    debtRecycledSaleByPersonNominal: dr,
    openingCohortSoldByPersonNominal: cohort,
    realisedOpeningEmbeddedGainByPersonNominal: gain,
    linkedPrincipalReleasedByPersonNominal: principal,
    incrementalSaleTaxNominal: 0,
    incrementalSaleTaxByPersonNominal: Object.fromEntries(
      personIds.map((id) => [id, 0]),
    ),
    openingFingerprint: `fire-retirement-sale-${nextPlanId++}`,
    closingState: { nonSuper: closingNonSuper, debtById },
  }
  return plan
}

export function commitFireRetirementNonSuperSale(
  current: FireRetirementSaleState,
  plan: FireRetirementSalePlan,
): FireRetirementSaleState {
  const origin = planOrigins.get(plan)
  if (
    origin === undefined ||
    current.nonSuper !== origin.nonSuper ||
    current.taxState !== origin.taxState ||
    !sameDebtStateReferences(current.debtById, origin.debtById)
  ) {
    throw new RangeError('retirement sale plan does not match current state')
  }
  return plan.closingState
}

function sameDebtStateReferences(
  current: Readonly<Record<string, FireMortgageDebtCharacterState>>,
  opening: Readonly<Record<string, FireMortgageDebtCharacterState>>,
): boolean {
  const ids = Object.keys(opening)
  return ids.length === Object.keys(current).length &&
    ids.every((id) => current[id] === opening[id])
}
