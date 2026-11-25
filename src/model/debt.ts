import type { MortgageInput } from '../types/inputs'
import type { MortgageDebtState } from '../types/debtRecycling'
import { normalizeDebtBalance } from './debtRecycling'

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
  offsetAgainstPrivate: number
  offsetAgainstDeductible: number
  privateInterest: number
  deductibleInterest: number
  grossInterestWithoutOffset: number
  baselinePrincipalPaid: number
  additionalPrivatePrincipalPaid: number
  additionalDeductiblePrincipalPaid: number
  privatePrincipalPaid: number
  deductiblePrincipalPaid: number
  closingDebtState: MortgageDebtState
  closingGrossDebt: number
}

export interface DebtMortgageCalculationOptions {
  /** Standalone DR retains its existing private-only offset contract. */
  offsetAllocation?: 'private_only' | 'private_then_deductible'
  /** FIRE matches offset-created acceleration to the debt character benefited. */
  offsetPrincipalAcceleration?: 'private_only' | 'matched_character'
  /** Debt character after any same-month reclassification, with gross debt preserved. */
  debtStateBeforeRepayment?: Pick<MortgageDebtState, 'privateDebt' | 'deductibleDebt'>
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

/**
 * Derives the remaining continuous amortisation term used by the standalone
 * Debt Recycling rate-sensitivity interaction. The mortgage engine itself
 * remains driven by the entered balance, rate and repayment.
 */
export function deriveMortgageAmortisationTermMonths(
  principal: number,
  annualInterestRate: number,
  monthlyRepayment: number,
): number {
  requireFinite(principal, 'principal')
  requireFinite(annualInterestRate, 'annualInterestRate')
  requireFinite(monthlyRepayment, 'monthlyRepayment')
  if (principal <= 0) throw new RangeError('principal must be greater than zero')
  if (annualInterestRate < 0) {
    throw new RangeError('annualInterestRate must not be negative')
  }
  if (monthlyRepayment <= 0) {
    throw new RangeError('monthlyRepayment must be greater than zero')
  }

  const monthlyRate = annualInterestRate / 12
  if (monthlyRepayment <= principal * monthlyRate) {
    throw new RangeError('monthlyRepayment must amortise the mortgage')
  }
  const termMonths = monthlyRate === 0
    ? principal / monthlyRepayment
    : -Math.log1p(-(principal * monthlyRate) / monthlyRepayment) /
      Math.log1p(monthlyRate)
  if (!Number.isFinite(termMonths) || termMonths <= 0) {
    throw new RangeError('mortgage amortisation term must be finite and positive')
  }
  return termMonths
}

export function calculateMortgageRepaymentForTerm(
  principal: number,
  annualInterestRate: number,
  termMonths: number,
): number {
  requireFinite(principal, 'principal')
  requireFinite(annualInterestRate, 'annualInterestRate')
  requireFinite(termMonths, 'termMonths')
  if (principal <= 0) throw new RangeError('principal must be greater than zero')
  if (annualInterestRate < 0) {
    throw new RangeError('annualInterestRate must not be negative')
  }
  if (termMonths <= 0) throw new RangeError('termMonths must be greater than zero')

  const monthlyRate = annualInterestRate / 12
  const calculatedRepayment = monthlyRate === 0
    ? principal / termMonths
    : principal * monthlyRate /
      -Math.expm1(-termMonths * Math.log1p(monthlyRate))
  // Bias an algebraically exact payment upward by one floating-point step so
  // iterative month-boundary amortisation cannot leave a microscopic balance
  // and move an otherwise exact payoff into the following month.
  const repayment = calculatedRepayment * (1 + Number.EPSILON)
  if (!Number.isFinite(repayment) || repayment <= principal * monthlyRate) {
    throw new RangeError('calculated repayment must amortise the mortgage')
  }
  return repayment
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

export function allocateOpeningMortgageOffset(mortgage: MortgageInput) {
  const emergencyFund = mortgage.minimumRingfencedOffsetBalance
  const targetOffset = Math.max(emergencyFund, mortgage.currentPrincipalBalance)
  const prioritisesOffset = mortgage.prioritiseOffsetDuringAccumulation &&
    mortgage.debtRecycling?.enabled !== true
  const retainedOffset = prioritisesOffset
    ? Math.min(mortgage.currentOffsetBalance, targetOffset)
    : emergencyFund
  const retainedExcessOffset = Math.max(0, retainedOffset - emergencyFund)

  return {
    retainedExcessOffset,
    openingOffset: emergencyFund + retainedExcessOffset,
    cashForInvestment: mortgage.currentOffsetBalance - retainedOffset,
  }
}

export function releaseExcessMortgageOffset(
  excessOffset: number,
  emergencyFund: number,
  closingPrincipalBalance: number,
) {
  const usefulExcessOffset = Math.max(0, closingPrincipalBalance - emergencyFund)
  const retainedExcessOffset = Math.min(excessOffset, usefulExcessOffset)
  return {
    retainedExcessOffset,
    releasedExcessOffset: excessOffset - retainedExcessOffset,
  }
}

export function calculateDebtMortgageInterest(
  openingDebtState: MortgageDebtState,
  annualInterestRate: number,
  offsetAllocation: DebtMortgageCalculationOptions['offsetAllocation'],
) {
  const monthlyLoanRate = annualInterestRate / 12
  const offsetAgainstPrivate = Math.min(
    openingDebtState.privateDebt,
    openingDebtState.offset,
  )
  const offsetAgainstDeductible =
    offsetAllocation === 'private_then_deductible'
      ? Math.min(
          openingDebtState.deductibleDebt,
          Math.max(0, openingDebtState.offset - offsetAgainstPrivate),
        )
      : 0
  const interestBearingBalance =
    openingDebtState.privateDebt - offsetAgainstPrivate +
    openingDebtState.deductibleDebt - offsetAgainstDeductible
  const privateInterest =
    (openingDebtState.privateDebt - offsetAgainstPrivate) * monthlyLoanRate
  const deductibleInterest =
    (openingDebtState.deductibleDebt - offsetAgainstDeductible) * monthlyLoanRate
  return {
    monthlyLoanRate,
    offsetAgainstPrivate,
    offsetAgainstDeductible,
    interestBearingBalance,
    privateInterest,
    deductibleInterest,
    interest: privateInterest + deductibleInterest,
  }
}

export function calculateDebtMortgageMonth(
  mortgage: MortgageInput,
  openingDebtState: MortgageDebtState,
  options: DebtMortgageCalculationOptions = {},
): DebtMortgageMonthResult {
  requireNonNegative(openingDebtState.privateDebt, 'privateDebt')
  requireNonNegative(openingDebtState.deductibleDebt, 'deductibleDebt')
  requireNonNegative(openingDebtState.offset, 'offset')

  const openingGrossDebt =
    openingDebtState.privateDebt + openingDebtState.deductibleDebt
  validateMortgage(mortgage, openingGrossDebt)
  const debtBeforeRepayment = options.debtStateBeforeRepayment ?? openingDebtState
  if (options.debtStateBeforeRepayment !== undefined) {
    requireNonNegative(debtBeforeRepayment.privateDebt, 'private debt before repayment')
    requireNonNegative(debtBeforeRepayment.deductibleDebt, 'deductible debt before repayment')
    const grossBeforeRepayment = debtBeforeRepayment.privateDebt + debtBeforeRepayment.deductibleDebt
    // Reclassification preserves gross debt up to floating-point precision.
    if (Math.abs(grossBeforeRepayment - openingGrossDebt) > 8 * Number.EPSILON * openingGrossDebt) {
      throw new RangeError('reclassification must preserve gross mortgage debt')
    }
  }

  const {
    monthlyLoanRate,
    offsetAgainstPrivate,
    offsetAgainstDeductible,
    interestBearingBalance,
    privateInterest,
    deductibleInterest,
    interest,
  } = calculateDebtMortgageInterest(
    openingDebtState,
    mortgage.annualInterestRate,
    options.offsetAllocation,
  )
  const usefulOffset = offsetAgainstPrivate + offsetAgainstDeductible
  const grossInterestWithoutOffset = openingGrossDebt * monthlyLoanRate

  if (openingGrossDebt === 0) {
    const base = repaidMortgageResult(openingGrossDebt, monthlyLoanRate)
    return {
      ...base,
      openingDebtState: { ...openingDebtState },
      openingGrossDebt,
      usefulOffset,
      offsetAgainstPrivate,
      offsetAgainstDeductible,
      privateInterest,
      deductibleInterest,
      grossInterestWithoutOffset,
      baselinePrincipalPaid: 0,
      additionalPrivatePrincipalPaid: 0,
      additionalDeductiblePrincipalPaid: 0,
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
  let privatePrincipalPaid =
    baselinePrincipalPaid * (debtBeforeRepayment.privateDebt / openingGrossDebt)
  let deductiblePrincipalPaid =
    baselinePrincipalPaid *
    (debtBeforeRepayment.deductibleDebt / openingGrossDebt)
  const privateOffsetInterestSaving = Math.max(
    0,
    offsetAgainstPrivate * monthlyLoanRate,
  )
  const deductibleOffsetInterestSaving =
    Math.max(0, offsetAgainstDeductible * monthlyLoanRate)
  let remainingAcceleration = principalPaid - baselinePrincipalPaid
  const requestedPrivateAcceleration =
    options.offsetPrincipalAcceleration === 'matched_character'
      ? privateOffsetInterestSaving
      : remainingAcceleration
  const additionalPrivatePrincipalPaid = Math.min(
    debtBeforeRepayment.privateDebt - privatePrincipalPaid,
    remainingAcceleration,
    requestedPrivateAcceleration,
  )
  privatePrincipalPaid += additionalPrivatePrincipalPaid
  remainingAcceleration -= additionalPrivatePrincipalPaid
  const requestedDeductibleAcceleration =
    options.offsetPrincipalAcceleration === 'matched_character'
      ? deductibleOffsetInterestSaving
      : 0
  const additionalDeductiblePrincipalPaid = Math.min(
    debtBeforeRepayment.deductibleDebt - deductiblePrincipalPaid,
    remainingAcceleration,
    requestedDeductibleAcceleration,
  )
  deductiblePrincipalPaid += additionalDeductiblePrincipalPaid
  remainingAcceleration -= additionalDeductiblePrincipalPaid
  // Final-payment/component caps may leave a microscopic or capped residual.
  // Allocate it only to remaining principal so character totals equal gross.
  const residualPrivatePaid = Math.min(
    debtBeforeRepayment.privateDebt - privatePrincipalPaid,
    remainingAcceleration,
  )
  privatePrincipalPaid += residualPrivatePaid
  remainingAcceleration -= residualPrivatePaid
  deductiblePrincipalPaid += Math.min(
    debtBeforeRepayment.deductibleDebt - deductiblePrincipalPaid,
    remainingAcceleration,
  )
  // A residual within the shared zero-debt tolerance is floating-point
  // residue from the pro rata split, so the loan is repaid (MODEL §12.1).
  const closingPrivateDebt = normalizeDebtBalance(Math.max(
    0,
    debtBeforeRepayment.privateDebt - privatePrincipalPaid,
  ))
  const closingDeductibleDebt = normalizeDebtBalance(Math.max(
    0,
    debtBeforeRepayment.deductibleDebt - deductiblePrincipalPaid,
  ))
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
    additionalDeductiblePrincipalPaid,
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
    offsetAgainstPrivate,
    offsetAgainstDeductible,
    privateInterest,
    deductibleInterest,
    grossInterestWithoutOffset,
    baselinePrincipalPaid,
    additionalPrivatePrincipalPaid,
    additionalDeductiblePrincipalPaid,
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
