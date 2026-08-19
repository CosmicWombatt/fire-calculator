import type { MortgageInput } from '../types/inputs'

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
  validateMortgage(mortgage, openingPrincipalBalance)

  const { monthlyLoanRate, interestBearingBalance, interest } =
    calculateMonthlyMortgageInterest({
      openingPrincipalBalance,
      annualInterestRate: mortgage.annualInterestRate,
      minimumRingfencedOffsetBalance:
        mortgage.minimumRingfencedOffsetBalance + additionalOffsetBalance,
    })

  if (openingPrincipalBalance === 0) {
    return repaidMortgageResult(openingPrincipalBalance, monthlyLoanRate)
  }

  if (mortgage.scheduledMonthlyRepaymentExcludingFees < interest) {
    throw new RangeError(
      'scheduled monthly repayment does not cover mortgage interest',
    )
  }

  const cashRepaymentExcludingFees = Math.min(
    mortgage.scheduledMonthlyRepaymentExcludingFees,
    openingPrincipalBalance + interest,
  )
  const principalPaid = cashRepaymentExcludingFees - interest
  const closingPrincipalBalance = Math.max(
    0,
    openingPrincipalBalance - principalPaid,
  )
  const fees = mortgage.annualFees / 12
  const totalCashOutflow = cashRepaymentExcludingFees + fees

  for (const [name, value] of Object.entries({
    monthlyLoanRate,
    interestBearingBalance,
    interest,
    cashRepaymentExcludingFees,
    principalPaid,
    closingPrincipalBalance,
    fees,
    totalCashOutflow,
  })) {
    requireFinite(value, name)
  }

  return {
    openingPrincipalBalance,
    monthlyLoanRate,
    interestBearingBalance,
    interest,
    cashRepaymentExcludingFees,
    principalPaid,
    fees,
    totalCashOutflow,
    closingPrincipalBalance,
    isRepaid: closingPrincipalBalance === 0,
  }
}
