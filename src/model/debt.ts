import type { MortgageInput } from '../types/inputs'
import type { MortgageDebtState } from '../types/debtRecycling'

export interface MortgageMonthResult {
  openingPrincipalBalance: number
  monthlyLoanRate: number
  interestBearingBalance: number
  interest: number
  cashRepaymentExcludingFees: number
  principalPaid: number
  fees: number
  totalCashOutflow: number
  closingPrincipalBalance: number
  isRepaid: boolean
}

export interface MortgageInterestInput {
  openingPrincipalBalance: number
  annualInterestRate: number
  minimumRingfencedOffsetBalance: number
}

export interface MortgageInterestResult {
  monthlyLoanRate: number
  interestBearingBalance: number
  interest: number
}

export interface DebtMortgageMonthResult extends MortgageMonthResult {
  openingDebtState: MortgageDebtState
  openingGrossDebt: number
  usefulOffset: number
  privateInterest: number
  deductibleInterest: number
  grossInterestWithoutOffset: number
  baselinePrincipalPaid: number
  additionalPrivatePrincipalPaid: number
  privatePrincipalPaid: number
  deductiblePrincipalPaid: number
  closingDebtState: MortgageDebtState
  closingGrossDebt: number
}

function requireFinite(value: number, name: string): void {
  if (!Number.isFinite(value)) {
    throw new RangeError(`${name} must be finite`)
  }
}

function requireNonNegative(value: number, name: string): void {
  requireFinite(value, name)

  if (value < 0) {
    throw new RangeError(`${name} must not be negative`)
  }
}

function validateMortgage(
  mortgage: MortgageInput,
  openingPrincipalBalance: number,
): void {
  requireNonNegative(openingPrincipalBalance, 'openingPrincipalBalance')
  requireNonNegative(mortgage.annualFees, 'annualFees')
  requireNonNegative(
    mortgage.minimumRingfencedOffsetBalance,
    'minimumRingfencedOffsetBalance',
  )
  requireFinite(mortgage.annualInterestRate, 'annualInterestRate')
  requireFinite(
    mortgage.scheduledMonthlyRepaymentExcludingFees,
    'scheduledMonthlyRepaymentExcludingFees',
  )

  if (mortgage.annualInterestRate <= -1) {
    throw new RangeError('annualInterestRate must be greater than -1')
  }

  if (mortgage.scheduledMonthlyRepaymentExcludingFees <= 0) {
    throw new RangeError(
      'scheduledMonthlyRepaymentExcludingFees must be greater than zero',
    )
  }
}

function repaidMortgageResult(
  openingPrincipalBalance: number,
  monthlyLoanRate: number,
): MortgageMonthResult {
  return {
    openingPrincipalBalance,
    monthlyLoanRate,
    interestBearingBalance: 0,
    interest: 0,
    cashRepaymentExcludingFees: 0,
    principalPaid: 0,
    fees: 0,
    totalCashOutflow: 0,
    closingPrincipalBalance: 0,
    isRepaid: true,
  }
}

export function calculateMonthlyMortgageInterest(
  input: MortgageInterestInput,
): MortgageInterestResult {
  requireNonNegative(
    input.openingPrincipalBalance,
    'openingPrincipalBalance',
  )
  requireNonNegative(
    input.minimumRingfencedOffsetBalance,
    'minimumRingfencedOffsetBalance',
  )
  requireFinite(input.annualInterestRate, 'annualInterestRate')

  if (input.annualInterestRate <= -1) {
    throw new RangeError('annualInterestRate must be greater than -1')
  }

  const monthlyLoanRate = input.annualInterestRate / 12
  const interestBearingBalance = Math.max(
    0,
    input.openingPrincipalBalance - input.minimumRingfencedOffsetBalance,
  )
  const interest = interestBearingBalance * monthlyLoanRate

  requireFinite(interest, 'interest')

  return { monthlyLoanRate, interestBearingBalance, interest }
}

export function calculateMortgageMonth(
  mortgage: MortgageInput,
  openingPrincipalBalance = mortgage.currentPrincipalBalance,
  additionalOffsetBalance = 0,
): MortgageMonthResult {
  return calculateDebtMortgageMonth(mortgage, {
    privateDebt: openingPrincipalBalance,
    deductibleDebt: 0,
    offset:
      mortgage.minimumRingfencedOffsetBalance + additionalOffsetBalance,
  })
}

export function calculateDebtMortgageMonth(
  mortgage: MortgageInput,
  openingDebtState: MortgageDebtState,
): DebtMortgageMonthResult {
  requireNonNegative(openingDebtState.privateDebt, 'privateDebt')
  requireNonNegative(openingDebtState.deductibleDebt, 'deductibleDebt')
  requireNonNegative(openingDebtState.offset, 'offset')

  const openingGrossDebt =
    openingDebtState.privateDebt + openingDebtState.deductibleDebt
  validateMortgage(mortgage, openingGrossDebt)

  const monthlyLoanRate = mortgage.annualInterestRate / 12
  const usefulOffset = Math.min(
    openingDebtState.privateDebt,
    openingDebtState.offset,
  )
  const interestBearingBalance =
    openingDebtState.privateDebt - usefulOffset +
    openingDebtState.deductibleDebt
  const privateInterest =
    (openingDebtState.privateDebt - usefulOffset) * monthlyLoanRate
  const deductibleInterest =
    openingDebtState.deductibleDebt * monthlyLoanRate
  const interest = privateInterest + deductibleInterest
  const grossInterestWithoutOffset = openingGrossDebt * monthlyLoanRate

  if (openingGrossDebt === 0) {
    const base = repaidMortgageResult(openingGrossDebt, monthlyLoanRate)
    return {
      ...base,
      openingDebtState: { ...openingDebtState },
      openingGrossDebt,
      usefulOffset,
      privateInterest,
      deductibleInterest,
      grossInterestWithoutOffset,
      baselinePrincipalPaid: 0,
      additionalPrivatePrincipalPaid: 0,
      privatePrincipalPaid: 0,
      deductiblePrincipalPaid: 0,
      closingDebtState: { ...openingDebtState },
      closingGrossDebt: 0,
    }
  }

  if (mortgage.scheduledMonthlyRepaymentExcludingFees < interest) {
    throw new RangeError(
      'scheduled monthly repayment does not cover mortgage interest',
    )
  }

  const cashRepaymentExcludingFees = Math.min(
    mortgage.scheduledMonthlyRepaymentExcludingFees,
    openingGrossDebt + interest,
  )
  const principalPaid = cashRepaymentExcludingFees - interest
  const scheduledBaselinePrincipal = Math.max(
    0,
    mortgage.scheduledMonthlyRepaymentExcludingFees -
      grossInterestWithoutOffset,
  )
  const baselinePrincipalPaid = Math.min(
    principalPaid,
    scheduledBaselinePrincipal,
  )
  const privateBaselinePrincipalPaid =
    baselinePrincipalPaid * (openingDebtState.privateDebt / openingGrossDebt)
  const deductiblePrincipalPaid =
    baselinePrincipalPaid *
    (openingDebtState.deductibleDebt / openingGrossDebt)
  const additionalPrivatePrincipalPaid = Math.min(
    openingDebtState.privateDebt - privateBaselinePrincipalPaid,
    principalPaid - baselinePrincipalPaid,
  )
  const privatePrincipalPaid =
    privateBaselinePrincipalPaid + additionalPrivatePrincipalPaid
  const closingPrivateDebt = Math.max(
    0,
    openingDebtState.privateDebt - privatePrincipalPaid,
  )
  const closingDeductibleDebt = Math.max(
    0,
    openingDebtState.deductibleDebt - deductiblePrincipalPaid,
  )
  const closingGrossDebt = closingPrivateDebt + closingDeductibleDebt
  const fees = mortgage.annualFees / 12
  const totalCashOutflow = cashRepaymentExcludingFees + fees

  for (const [name, value] of Object.entries({
    monthlyLoanRate,
    interestBearingBalance,
    privateInterest,
    deductibleInterest,
    interest,
    grossInterestWithoutOffset,
    cashRepaymentExcludingFees,
    principalPaid,
    baselinePrincipalPaid,
    additionalPrivatePrincipalPaid,
    privatePrincipalPaid,
    deductiblePrincipalPaid,
    closingPrivateDebt,
    closingDeductibleDebt,
    closingGrossDebt,
    fees,
    totalCashOutflow,
  })) {
    requireFinite(value, name)
  }

  return {
    openingPrincipalBalance: openingGrossDebt,
    monthlyLoanRate,
    interestBearingBalance,
    interest,
    cashRepaymentExcludingFees,
    principalPaid,
    fees,
    totalCashOutflow,
    closingPrincipalBalance: closingGrossDebt,
    isRepaid: closingGrossDebt === 0,
    openingDebtState: { ...openingDebtState },
    openingGrossDebt,
    usefulOffset,
    privateInterest,
    deductibleInterest,
    grossInterestWithoutOffset,
    baselinePrincipalPaid,
    additionalPrivatePrincipalPaid,
    privatePrincipalPaid,
    deductiblePrincipalPaid,
    closingDebtState: {
      privateDebt: closingPrivateDebt,
      deductibleDebt: closingDeductibleDebt,
      offset: openingDebtState.offset,
    },
    closingGrossDebt,
  }
}
