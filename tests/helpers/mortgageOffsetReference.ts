// Hand reference H1: forward mortgage projection with the modelled offset
// (decision D19(a), MODEL §23.4).
//
// Written straight from MODEL §4.1–§4.3, §5.5, §12.1, §12.2, §12.3 (`pay_off`
// transition only), §12.5 and §13.4, without reading the engine or any other
// production code. Imports nothing from `src/`.
//
// Covers, for ONE mortgage, month by month from the first projected month:
// - opening offset allocation at model start (§12.2 "Initial strategy treatment"):
//   prioritise offset, invest directly, and the opening debt-recycling route
//   of current excess offset through private debt;
// - interest at annualInterestRate / 12 on principal less useful offset (§12.1);
// - NDD-first offset ordering and the private/deductible principal split when
//   debt recycling is enabled (§12.1), from a given opening deductible debt;
// - end-of-month scheduled repayment, capped final repayment, payoff month,
//   zero-debt tolerance and the monthly fee (§12.1);
// - month-end release of retained excess offset above useful capacity and the
//   allocation of a caller-supplied positive working surplus to offset up to
//   that capacity (§12.2 "Useful offset capacity", §13.4);
// - the `pay_off` start-of-month transition at a caller-chosen month (§12.3),
//   reporting the remaining payoff that accessible assets must fund.
//
// Deliberately left out (they need state this reference does not hold):
// - recycling transactions after model start (§13.1 continuous recycling) and
//   retirement-drawdown reclassification of deductible debt (§13.5);
// - funding sources of the remaining `pay_off` amount, accessibility-period
//   classification (§12.4) and anything about super, tax or the FIRE search;
// - negative working surplus (§13.4: funded from non-super, never offset);
// - multiple mortgages, dates and calendar months (months are numbered 1..n
//   from projectionStartDate, §4.1); fee and interest values are nominal.
//
// All values are unrounded (§4.8).

/** Shared zero-debt tolerance (MODEL §12.1, DEBT_RECYCLING §23.1). */
export const ZERO_DEBT_TOLERANCE = 0.0000001

export interface MortgageOffsetReferenceInput {
  /** currentPrincipalBalance (§5.5), gross: private + deductible. */
  principal: number
  annualInterestRate: number
  scheduledMonthlyRepaymentExcludingFees: number
  annualFees: number
  /** currentOffsetBalance at the as-of date, including the Emergency fund. */
  currentOffsetBalance: number
  /** minimumRingfencedOffsetBalance (the Emergency fund). */
  emergencyFund: number
  prioritiseOffsetDuringAccumulation: boolean
  /** When present and enabled, debt recycling is on for this mortgage. */
  debtRecycling?: { enabled: boolean; currentDeductibleDebt: number }
  /**
   * Positive working cash surplus available at each month-end (§13.4), as a
   * constant or per month (index 0 = month 1; missing entries are 0). Only
   * allowed with prioritiseOffsetDuringAccumulation, since the other routes
   * (direct investing, continuous recycling) are outside this reference.
   */
  monthlyPositiveWorkingSurplus?: number | readonly number[]
  /** 1-based month whose opening applies the `pay_off` transition (§12.3). */
  payOffAtStartOfMonth?: number
  months: number
}

export interface MortgageOffsetReferenceOpening {
  /** openingOffsetBalance after the §12.2 initial strategy treatment. */
  openingOffsetBalance: number
  /** Current excess offset moved to ordinary/direct non-super at model start. */
  openingToOrdinaryNonSuper: number
  /** openingRecycleAmount (debt recycling enabled only). */
  openingRecycledAmount: number
  openingPrivateDebt: number
  openingDeductibleDebt: number
}

export interface MortgageOffsetReferenceMonth {
  month: number
  // Opening state, before start-of-month transitions.
  openingPrincipal: number
  openingOffsetBalance: number
  // `pay_off` start-of-month transition (§12.3); zero in other months.
  payoffFromOffset: number
  remainingMortgagePayoff: number
  // State after start-of-month transitions; interest accrues on this.
  principalAfterTransition: number
  privateDebtAfterTransition: number
  deductibleDebtAfterTransition: number
  offsetAfterTransition: number
  usefulOffset: number
  offsetAgainstPrivate: number
  offsetAgainstDeductible: number
  interestBearingBalance: number
  interest: number
  privateInterest: number
  deductibleInterest: number
  // End-of-month debt payment.
  scheduledRepayment: number
  cashRepaymentExcludingFees: number
  principalPaid: number
  /** §12.1 DR split baseline after the final-month cap; 0 without DR. */
  baselinePrincipalPaid: number
  privatePrincipalReduction: number
  deductiblePrincipalReduction: number
  fee: number
  closingPrincipal: number
  closingPrivateDebt: number
  closingDeductibleDebt: number
  // End-of-month offset movements (§12.2, §13.4).
  releasedExcessOffset: number
  surplusToOffset: number
  surplusToNonSuper: number
  closingOffsetBalance: number
  closingExcessOffset: number
}

export interface MortgageOffsetReferenceResult {
  opening: MortgageOffsetReferenceOpening
  months: MortgageOffsetReferenceMonth[]
  /** Month in which principal reaches zero, or null if still open. */
  payoffMonth: number | null
  payoffBy: 'scheduled_repayment' | 'pay_off' | null
  totalInterest: number
  totalDeductibleInterest: number
  totalFees: number
  totalReleasedExcessOffset: number
}

const zeroIfResidue = (x: number) => (x <= ZERO_DEBT_TOLERANCE ? 0 : x)

export function mortgageOffsetReference(
  input: MortgageOffsetReferenceInput,
): MortgageOffsetReferenceResult {
  const drEnabled = input.debtRecycling?.enabled === true
  const ef = input.emergencyFund
  if (!(input.currentOffsetBalance >= ef && ef >= 0)) {
    throw new Error('§5.5: currentOffsetBalance >= minimumRingfencedOffsetBalance >= 0')
  }
  if (input.annualFees < 0) throw new Error('§5.5: annualFees >= 0')
  // §19 input validation of the §5.5 mortgage fields.
  if (!(input.principal > 0)) throw new Error('§5.5: currentPrincipalBalance > 0')
  if (!(input.scheduledMonthlyRepaymentExcludingFees > 0)) {
    throw new Error('§5.5: scheduledMonthlyRepaymentExcludingFees > 0')
  }
  const enteredDeductible = input.debtRecycling?.currentDeductibleDebt ?? 0
  if (drEnabled && !(enteredDeductible >= 0 && enteredDeductible <= input.principal)) {
    throw new Error('§5.5: 0 <= currentDeductibleDebt <= currentPrincipalBalance')
  }
  if (!drEnabled && enteredDeductible !== 0) {
    throw new Error('§5.5: currentDeductibleDebt = 0 when debt recycling is disabled')
  }
  if (drEnabled && input.prioritiseOffsetDuringAccumulation) {
    throw new Error('§5.5: debt recycling is incompatible with prioritise offset')
  }
  if (input.monthlyPositiveWorkingSurplus !== undefined && !input.prioritiseOffsetDuringAccumulation) {
    throw new Error('reference: working surplus is modelled only under prioritise offset')
  }

  // §12.1: the division by 12 is intentional; no compounding conversion.
  const monthlyLoanRate = input.annualInterestRate / 12
  const repayment = input.scheduledMonthlyRepaymentExcludingFees
  const monthlyFee = input.annualFees / 12

  // §5.5: without debt recycling all principal is private debt.
  let deductible = drEnabled ? input.debtRecycling!.currentDeductibleDebt : 0
  let privateDebt = input.principal - deductible

  // §12.2 "Initial strategy treatment".
  const currentExcessOffset = input.currentOffsetBalance - ef
  let offset: number
  let openingToOrdinaryNonSuper = 0
  let openingRecycledAmount = 0
  if (input.prioritiseOffsetDuringAccumulation) {
    const target = Math.max(ef, input.principal)
    offset = Math.min(input.currentOffsetBalance, target)
    openingToOrdinaryNonSuper = Math.max(0, input.currentOffsetBalance - target)
  } else if (!drEnabled) {
    offset = ef
    openingToOrdinaryNonSuper = currentExcessOffset
  } else {
    openingRecycledAmount = Math.min(currentExcessOffset, privateDebt)
    privateDebt -= openingRecycledAmount
    deductible += openingRecycledAmount
    openingToOrdinaryNonSuper = currentExcessOffset - openingRecycledAmount
    offset = ef
  }
  const opening: MortgageOffsetReferenceOpening = {
    openingOffsetBalance: offset,
    openingToOrdinaryNonSuper,
    openingRecycledAmount,
    openingPrivateDebt: privateDebt,
    openingDeductibleDebt: deductible,
  }

  const surplusFor = (month: number): number => {
    const s = input.monthlyPositiveWorkingSurplus
    if (s === undefined) return 0
    const v = typeof s === 'number' ? s : (s[month - 1] ?? 0)
    if (v < 0) throw new Error('reference: only positive working surplus is modelled')
    return v
  }

  const rows: MortgageOffsetReferenceMonth[] = []
  let payoffMonth: number | null = null
  let payoffBy: MortgageOffsetReferenceResult['payoffBy'] = null
  let totalInterest = 0
  let totalDeductibleInterest = 0
  let totalFees = 0
  let totalReleasedExcessOffset = 0

  for (let month = 1; month <= input.months; month++) {
    const openingPrincipal = privateDebt + deductible
    const openingOffsetBalance = offset

    // §4.2 / §12.3: `pay_off` is a start-of-month transition at the opening of
    // the first retired month. Only offset above the Emergency fund is used.
    let payoffFromOffset = 0
    let remainingMortgagePayoff = 0
    if (input.payOffAtStartOfMonth === month && openingPrincipal > 0) {
      const offsetAvailableForPayoff = Math.max(0, offset - ef)
      payoffFromOffset = Math.min(offsetAvailableForPayoff, openingPrincipal)
      remainingMortgagePayoff = openingPrincipal - payoffFromOffset
      // §12.3: excess offset "becomes zero" after payoff. No excess is left
      // over: offset above the Emergency fund exists only under prioritise
      // offset, where the §12.2 month-end release keeps offset <= max(EF,
      // principal), so offset - EF <= principal. The throw asserts that.
      if (offsetAvailableForPayoff - payoffFromOffset > ZERO_DEBT_TOLERANCE) {
        throw new Error('reference: excess offset above principal at pay_off')
      }
      privateDebt = 0
      deductible = 0
      offset = ef
      payoffMonth = month
      payoffBy = 'pay_off'
    }

    // §12.1 / §4.2: interest accrues on the debt after start-of-month
    // transitions, against the opening offset. Offset applies to private debt
    // first, then deductible debt (NDD-first). Without debt recycling this
    // reduces to usefulOpeningOffset = min(principal, offset).
    const P = privateDebt
    const D = deductible
    const G = P + D
    const offsetAgainstPrivate = Math.min(P, offset)
    const remainingOffset = Math.max(0, offset - offsetAgainstPrivate)
    const offsetAgainstDeductible = Math.min(D, remainingOffset)
    const usefulOffset = offsetAgainstPrivate + offsetAgainstDeductible
    const privateInterest = Math.max(0, P - offsetAgainstPrivate) * monthlyLoanRate
    const deductibleInterest = Math.max(0, D - offsetAgainstDeductible) * monthlyLoanRate
    const interest = privateInterest + deductibleInterest
    const interestBearingBalance = Math.max(0, G - usefulOffset)

    let cashRepaymentExcludingFees = 0
    let principalPaid = 0
    let privateReduction = 0
    let deductibleReduction = 0
    let fee = 0
    let scheduledRepayment = 0
    let baselinePrincipalPaid = 0

    if (G > 0) {
      // §5.5 validation: repayment must exceed the first projected month's
      // interest. §12.1: a later month whose interest exceeds the repayment
      // stops with an error. In this reference that later check (and a later
      // interest == repayment) is unreachable: once month 1 pays principal,
      // principal strictly falls, and offset only falls through a §12.2
      // release that leaves the loan fully offset, so interest never rises
      // above month 1's. It is kept as an assertion and not tested.
      if (month === 1 && !(repayment > interest)) {
        throw new Error('§5.5: repayment does not exceed first month interest')
      }
      if (interest > repayment) {
        throw new Error(`§12.1: month ${month} interest exceeds the scheduled repayment`)
      }
      scheduledRepayment = repayment
      // §12.1: final repayment reduced to principal plus interest.
      cashRepaymentExcludingFees = Math.min(repayment, G + interest)
      principalPaid = cashRepaymentExcludingFees - interest
      // §12.1: fee in every month that opens with principal above zero.
      // In a `pay_off` month the transition zeroes principal first, so no fee:
      // this follows §12.3, where interest and repayment stop "for that
      // retirement month", and fees stop alongside them.
      fee = monthlyFee

      if (D > 0 || drEnabled) {
        // §12.1 debt-recycling principal split.
        const grossInterestWithoutOffset = G * monthlyLoanRate
        // §12.1: cap the baseline at the principal actually paid every month
        // (binds in the final repayment month), then allocate it pro rata
        // across the debt as it stands after any start-of-month transition
        // (no mid-month reclassification is modelled here).
        baselinePrincipalPaid = Math.min(Math.max(0, repayment - grossInterestWithoutOffset), principalPaid)
        privateReduction = (baselinePrincipalPaid * P) / G
        deductibleReduction = (baselinePrincipalPaid * D) / G
        const notYetAllocated = () => Math.max(0, principalPaid - privateReduction - deductibleReduction)
        // Then the private-offset saving, then the deductible-offset saving,
        // each capped at the principal paid not yet allocated and at the
        // component's remaining debt. The savings can exceed what is left when
        // the repayment covers interest after offset but not before it
        // (baseline 0); the private saving then takes priority.
        const privateOffsetInterestSaving = offsetAgainstPrivate * monthlyLoanRate
        const deductibleOffsetInterestSaving = offsetAgainstDeductible * monthlyLoanRate
        privateReduction += Math.min(privateOffsetInterestSaving, notYetAllocated(), P - privateReduction)
        deductibleReduction += Math.min(deductibleOffsetInterestSaving, notYetAllocated(), D - deductibleReduction)
        // Residual rule: principal paid the caps leave unallocated goes to
        // remaining private debt first, then to remaining deductible debt.
        const unallocated = notYetAllocated()
        const extraPrivate = Math.min(Math.max(0, P - privateReduction), unallocated)
        privateReduction += extraPrivate
        deductibleReduction += Math.min(Math.max(0, D - deductibleReduction), unallocated - extraPrivate)
      } else {
        privateReduction = principalPaid
      }
      privateDebt = zeroIfResidue(P - privateReduction)
      deductible = zeroIfResidue(D - deductibleReduction)
      if (zeroIfResidue(privateDebt + deductible) === 0) {
        privateDebt = 0
        deductible = 0
      }
      if (privateDebt + deductible === 0 && payoffMonth === null) {
        payoffMonth = month
        payoffBy = 'scheduled_repayment'
      }
    }
    const closingPrincipal = privateDebt + deductible

    // §12.2 useful offset capacity: release above target at month-end, after
    // the scheduled principal movement (prioritise offset only). Never below
    // the Emergency fund.
    let releasedExcessOffset = 0
    let surplusToOffset = 0
    let surplusToNonSuper = 0
    if (input.prioritiseOffsetDuringAccumulation) {
      const target = Math.max(ef, closingPrincipal)
      if (offset > target) {
        releasedExcessOffset = offset - target
        offset = target
      }
      // §13.4: then fill remaining capacity from positive working surplus.
      // After payoff (scheduled or `pay_off`) target = EF = offset, so capacity
      // is 0 and any surplus supplied goes entirely to non-super; §13.4 is
      // about the working period, so a caller would not normally supply one.
      const surplus = surplusFor(month)
      surplusToOffset = Math.min(surplus, target - offset)
      surplusToNonSuper = surplus - surplusToOffset
      offset += surplusToOffset
    }

    totalInterest += interest
    totalDeductibleInterest += deductibleInterest
    totalFees += fee
    totalReleasedExcessOffset += releasedExcessOffset

    rows.push({
      month,
      openingPrincipal,
      openingOffsetBalance,
      payoffFromOffset,
      remainingMortgagePayoff,
      principalAfterTransition: G,
      privateDebtAfterTransition: P,
      deductibleDebtAfterTransition: D,
      offsetAfterTransition: openingOffsetBalance - payoffFromOffset,
      usefulOffset,
      offsetAgainstPrivate,
      offsetAgainstDeductible,
      interestBearingBalance,
      interest,
      privateInterest,
      deductibleInterest,
      scheduledRepayment,
      cashRepaymentExcludingFees,
      principalPaid,
      baselinePrincipalPaid,
      privatePrincipalReduction: privateReduction,
      deductiblePrincipalReduction: deductibleReduction,
      fee,
      closingPrincipal,
      closingPrivateDebt: privateDebt,
      closingDeductibleDebt: deductible,
      releasedExcessOffset,
      surplusToOffset,
      surplusToNonSuper,
      closingOffsetBalance: offset,
      closingExcessOffset: Math.max(0, offset - ef),
    })
  }

  return {
    opening,
    months: rows,
    payoffMonth,
    payoffBy,
    totalInterest,
    totalDeductibleInterest,
    totalFees,
    totalReleasedExcessOffset,
  }
}
