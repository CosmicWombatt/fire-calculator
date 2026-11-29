import type { LedgerAccountMonth, ProjectionLedgerMonth } from '../types/projection'
import type { WorkingAccumulationMonth } from './accumulate'

export function ledgerAccount(
  openingNominal: number,
  flowsNominal: LedgerAccountMonth['flowsNominal'],
  closingNominal: number,
): LedgerAccountMonth {
  for (const line of Object.keys(flowsNominal) as Array<keyof typeof flowsNominal>) {
    if (flowsNominal[line] === 0) delete flowsNominal[line]
  }
  return { openingNominal, flowsNominal, closingNominal }
}

export function buildWorkingProjectionLedger(month: WorkingAccumulationMonth): ProjectionLedgerMonth {
  const nonSuperByPerson = Object.fromEntries(month.people.map(({ id }) => {
    const tax = month.workingOpeningCgtPaidByPersonNominal?.[id] ?? 0
    const grossSale = month.workingNonSuperSale?.saleByPersonNominal[id] ?? 0
    return [id, ledgerAccount(
      month.openingNonSuperBalanceByPersonNominal[id]!,
      {
        investmentReturn: month.nonSuperInvestmentReturnByPersonNominal?.[id] ?? 0,
        surplusInvested: month.surplusInvestedByPersonNominal?.[id] ?? 0,
        excessOffsetReleased: month.releasedExcessOffsetByPersonNominal?.[id] ?? 0,
        investmentTax: -tax,
        soldForSpending: -(grossSale - tax),
      },
      month.closingNonSuperBalanceByPersonNominal[id]!,
    )]
  }))
  const superAccumulationByPerson = Object.fromEntries(month.people.map((person) => [
    person.id,
    ledgerAccount(person.openingSuperBalanceNominal, {
      investmentReturn: person.superInvestmentReturnNominal,
      contributions: person.monthlyGrossConcessionalContributionsNominal,
      contributionsTax: -person.monthlyStandardContributionsTaxNominal,
      division293: person.division293PaymentSource === 'super' ? -person.monthlyDivision293TaxNominal : 0,
    }, person.closingSuperBalanceNominal),
  ]))
  const superRetirementByPerson = Object.fromEntries(month.people.map(({ id }) => [id, ledgerAccount(0, {}, 0)]))

  let openingPrivate = 0
  let closingPrivate = 0
  let privateInterest = 0
  let privateRepayment = 0
  let openingDeductible = 0
  let closingDeductible = 0
  let deductibleInterest = 0
  let deductibleRepayment = 0
  for (const debt of month.debts) {
    openingPrivate += debt.openingDebtCharacterState?.privateDebtNominal ?? debt.openingPrincipalBalanceNominal
    closingPrivate += debt.closingDebtCharacterState?.privateDebtNominal ?? debt.closingPrincipalBalanceNominal
    openingDeductible += debt.openingDebtCharacterState?.deductibleDebtNominal ?? 0
    closingDeductible += debt.closingDebtCharacterState?.deductibleDebtNominal ?? 0
    const privateInterestForDebt = debt.privateInterestNominal ?? debt.interestNominal
    const deductibleInterestForDebt = debt.deductibleInterestNominal ?? 0
    privateInterest += privateInterestForDebt
    deductibleInterest += deductibleInterestForDebt
    privateRepayment += debt.privatePrincipalPaidNominal === undefined
      ? debt.repaymentExcludingFeesNominal
      : debt.privatePrincipalPaidNominal + privateInterestForDebt
    deductibleRepayment += (debt.deductiblePrincipalPaidNominal ?? 0) + deductibleInterestForDebt
  }
  const recycled = month.workingRecycledNominal ?? 0
  const reclassified = month.workingLinkedPrincipalReleasedNominal ?? 0

  return {
    nonSuperByPerson,
    superAccumulationByPerson,
    superRetirementByPerson,
    emergencyFund: ledgerAccount(month.ringfencedOffsetEmergencyCashNominal, {}, month.ringfencedOffsetEmergencyCashNominal),
    mortgageExcessOffset: ledgerAccount(month.openingMortgageExcessOffsetNominal, {
      surplusRetained: month.workingOffsetAllocationNominal ?? 0,
      released: -(month.releasedExcessOffsetNominal ?? 0),
    }, month.closingMortgageExcessOffsetNominal),
    retirementCashReserve: ledgerAccount(0, {}, 0),
    privateDebt: ledgerAccount(openingPrivate, {
      interest: privateInterest,
      repayment: -privateRepayment,
      recycled: -recycled,
      reclassified,
    }, closingPrivate),
    deductibleDebt: ledgerAccount(openingDeductible, {
      interest: deductibleInterest,
      repayment: -deductibleRepayment,
      recycled,
      reclassified: -reclassified,
    }, closingDeductible),
  }
}
