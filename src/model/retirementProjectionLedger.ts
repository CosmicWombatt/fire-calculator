import type { LedgerAccountMonth, LedgerFlow, ProjectionLedgerMonth } from '../types/projection'
import { allocateSaleTaxPaidByPerson, type FireRetirementSalePlan } from './fireRetirementSale'
import type { FireMortgageDebtCharacterState } from './fireInfrastructureState'
import { sumNonSuperLedger } from './nonSuperLedger'
import type { RetirementSimulationMonth } from './retirementSimulation'
import type { AccountWithdrawal } from './withdrawalPolicy'
import { ledgerAccount } from './workingProjectionLedger'

type Flows = LedgerAccountMonth['flowsNominal']
type FlowsByPerson = Record<string, Flows>

const nonSuperPurpose = {
  spending: 'soldForSpending',
  mortgagePayoff: 'soldForMortgagePayoff',
  reserve: 'soldForReserve',
  tax: 'investmentTax',
} as const

const superPurpose = {
  spending: 'withdrawnForSpending',
  mortgagePayoff: 'withdrawnForMortgagePayoff',
  tax: 'withdrawnForTax',
} as const

export type RetirementSalePurpose = keyof typeof nonSuperPurpose

export interface RetirementProjectionFlows {
  nonSuperByPerson: FlowsByPerson
  superAccumulationByPerson: FlowsByPerson
  superRetirementByPerson: FlowsByPerson
  privateDebt: Flows
  deductibleDebt: Flows
  openingPrivateDebtNominal: number
  openingDeductibleDebtNominal: number
  openingReserveNominal: number
  reserveCarvedNominal: number
}

export function createRetirementProjectionFlows(
  personIds: readonly string[],
  debtCharacters: Iterable<FireMortgageDebtCharacterState>,
  openingReserveNominal: number,
): RetirementProjectionFlows {
  const byPerson = (): FlowsByPerson => Object.fromEntries(personIds.map((id) => [id, {}]))
  let openingPrivateDebtNominal = 0
  let openingDeductibleDebtNominal = 0
  for (const debt of debtCharacters) {
    openingPrivateDebtNominal += debt.privateDebtNominal
    openingDeductibleDebtNominal += debt.deductibleDebtNominal
  }
  return {
    nonSuperByPerson: byPerson(),
    superAccumulationByPerson: byPerson(),
    superRetirementByPerson: byPerson(),
    privateDebt: {},
    deductibleDebt: {},
    openingPrivateDebtNominal,
    openingDeductibleDebtNominal,
    openingReserveNominal,
    reserveCarvedNominal: 0,
  }
}

export function addLedgerFlow(flows: Flows, line: LedgerFlow, amount: number): void {
  if (amount !== 0) flows[line] = (flows[line] ?? 0) + amount
}

export function recordRetirementSale(
  flows: RetirementProjectionFlows,
  sale: FireRetirementSalePlan,
  purpose: RetirementSalePurpose,
): void {
  const taxByPerson = allocateSaleTaxPaidByPerson(
    sale,
    sale.incrementalSaleTaxNominal - sale.saleTaxFundingShortfallNominal,
  )
  for (const [id, gross] of Object.entries(sale.saleByPersonNominal)) {
    const taxPaid = taxByPerson[id]!
    addLedgerFlow(flows.nonSuperByPerson[id]!, 'investmentTax', -taxPaid)
    addLedgerFlow(flows.nonSuperByPerson[id]!, nonSuperPurpose[purpose], -(gross - taxPaid))
  }
  const reclassified = sumNonSuperLedger(sale.linkedPrincipalReleasedByPersonNominal)
  addLedgerFlow(flows.privateDebt, 'reclassified', reclassified)
  addLedgerFlow(flows.deductibleDebt, 'reclassified', -reclassified)
}

export function recordRetirementFallback(
  flows: RetirementProjectionFlows,
  withdrawals: readonly AccountWithdrawal[],
  nonSuperWithdrawnByPerson: Readonly<Record<string, number>>,
  saleTaxRequired: number,
  purpose: keyof typeof superPurpose,
): void {
  let remainingTax = saleTaxRequired
  for (const withdrawal of withdrawals) {
    const taxPaid = Math.min(remainingTax, withdrawal.amount)
    remainingTax -= taxPaid
    if (withdrawal.accountType === 'non_super') {
      const taxFraction = taxPaid / withdrawal.amount
      for (const [id, gross] of Object.entries(nonSuperWithdrawnByPerson)) {
        const personTax = gross * taxFraction
        addLedgerFlow(flows.nonSuperByPerson[id]!, 'investmentTax', -personTax)
        addLedgerFlow(flows.nonSuperByPerson[id]!, nonSuperPurpose[purpose], -(gross - personTax))
      }
    } else if (withdrawal.accountType === 'retirement_phase_super' || withdrawal.accountType === 'accessible_accumulation_super') {
      const byPerson = withdrawal.accountType === 'retirement_phase_super'
        ? flows.superRetirementByPerson
        : flows.superAccumulationByPerson
      const personFlows = byPerson[withdrawal.personId!]!
      addLedgerFlow(personFlows, 'withdrawnForTax', -taxPaid)
      addLedgerFlow(personFlows, superPurpose[purpose], -(withdrawal.amount - taxPaid))
    }
  }
}

export function buildRetirementProjectionLedger(month: RetirementSimulationMonth): ProjectionLedgerMonth {
  const flows = month.projectionFlows
  if (flows === undefined) throw new Error('Retirement projection flows were not recorded')
  const nonSuperByPerson = Object.fromEntries(month.people.map(({ personId: id }) => [id, ledgerAccount(
    month.openingNonSuperBalanceByPersonNominal[id]!,
    { investmentReturn: month.nonSuperInvestmentReturnByPersonNominal[id], ...flows.nonSuperByPerson[id] },
    month.closingNonSuperBalanceByPersonNominal[id]!,
  )]))
  const superAccumulationByPerson = Object.fromEntries(month.people.map((person) => [person.personId, ledgerAccount(
    person.openingAccumulationSuperBalanceNominal,
    { investmentReturn: person.accumulationReturnNominal, ...flows.superAccumulationByPerson[person.personId] },
    person.closingAccumulationSuperBalanceNominal,
  )]))
  const superRetirementByPerson = Object.fromEntries(month.people.map((person) => [person.personId, ledgerAccount(
    person.openingRetirementPhaseSuperBalanceNominal,
    { investmentReturn: person.retirementPhaseReturnNominal, ...flows.superRetirementByPerson[person.personId] },
    person.closingRetirementPhaseSuperBalanceNominal,
  )]))

  let openingExcessOffset = 0
  let closingPrivateDebt = 0
  let closingDeductibleDebt = 0
  for (const debt of month.debts) {
    openingExcessOffset += debt.openingMortgageExcessOffsetNominal
    closingPrivateDebt += debt.closingDebtCharacterState.privateDebtNominal
    closingDeductibleDebt += debt.closingDebtCharacterState.deductibleDebtNominal
  }
  const emergency = month.ringfencedOffsetEmergencyCashNominal
  return {
    nonSuperByPerson,
    superAccumulationByPerson,
    superRetirementByPerson,
    emergencyFund: ledgerAccount(emergency, {}, emergency),
    mortgageExcessOffset: ledgerAccount(openingExcessOffset, {
      released: -month.releasedExcessOffsetNominal,
      usedForMortgagePayoff: (flows.privateDebt.paidOffFromOffset ?? 0) + (flows.deductibleDebt.paidOffFromOffset ?? 0),
    }, month.mortgageExcessOffsetNominal),
    retirementCashReserve: ledgerAccount(flows.openingReserveNominal, {
      carved: flows.reserveCarvedNominal,
    }, month.closingRetirementCashReserveNominal),
    privateDebt: ledgerAccount(flows.openingPrivateDebtNominal, { ...flows.privateDebt }, closingPrivateDebt),
    deductibleDebt: ledgerAccount(flows.openingDeductibleDebtNominal, { ...flows.deductibleDebt }, closingDeductibleDebt),
  }
}
