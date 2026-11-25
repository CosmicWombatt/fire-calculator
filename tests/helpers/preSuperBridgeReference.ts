// Hand reference for the pre-super bridge (helper H2, ROADMAP D19(a); MODEL §23.1
// "residual-capital projection to first access versus an explicit month-by-month
// bridge simulation (§14.4)").
// Written from MODEL §4.1–4.4, §5.4, §10.1–10.3, §12.3–12.4 and §14.1–14.4 without
// reading the engine.
//
// What it covers:
// - the first-access point (§14.1) from per-person access months, and the
//   accessibility periods 1–3 for a one- or two-person household (§10.3, §14.1);
// - an explicit month-by-month simulation of accessible non-super capital from the
//   candidate month to the first-access point, following the month ordering of
//   §4.2: opening `pay_off` transition, then the month's return, then the
//   end-of-month living and mortgage cash flows;
// - the residual capital at the first-access point (after the access month's
//   return, before its cash flows; §14.1, §14.4), in nominal and as-of real dollars;
// - the analytical pre-super living PV (§14.2), the pre-super mortgage component
//   (§14.3), the optimistic pre-super bound, and the residual projected forward
//   from (opening capital − bound) through the same return schedule, which must
//   equal the simulated residual.
//
// Validity for engine comparisons: compare with the engine only when
// `allMonthsFunded` is true. Under §14.10 any unfunded month makes the candidate
// infeasible, so the signed (possibly negative) balance carried after an unfunded
// month has no spec meaning; it is kept only so the PV identity holds exactly.
//
// Simplifications and exclusions:
// - Tax is out. The caller supplies the analytical after-tax effective annual
//   return directly (the §7.9 schedule); a test scenario that compares with the
//   engine must pick one where that return is known (e.g. growth-only, no income,
//   no franking, zero CGT drag, or zero return). No progressive tax settlement.
// - The mortgage is a given nominal monthly cash-flow schedule (scheduled
//   repayments and fees net of any useful-offset release, §14.3) plus an optional
//   remaining `pay_off` amount already net of excess offset (§12.3). The reference
//   does not project principal, interest, offset or the Emergency fund.
// - Living costs are one monthly amount in as-of-date dollars escalated by
//   (1 + inflation)^(elapsed whole months / 12) (§4.4, §5.4 with
//   inflationMultiplier 1), or an explicit nominal schedule.
// - Super balances, the post-access problem (§14.4 gap and solver), Age Pension,
//   the retirement cash reserve, SOR paths, debt recycling, person ownership of
//   non-super, and the ending-balance target are all out.
// - The bridge stops at the first-access point. Period 2 (one person accessible)
//   is reported as a month range only; its funding is post-access.

export type MonthInstant = 'start_of_month' | 'end_of_month'

export interface FirstAccessibleSuperPoint {
  /** Month index relative to the candidate month (0 = candidate month). */
  monthIndex: number
  instant: MonthInstant
  returnPeriodsFromCandidateStart: number
}

export interface PreSuperBridgeInput {
  /** Accessible non-super capital at the opening of the candidate month (nominal). */
  openingCapital: number
  /**
   * For each person, the index (relative to the candidate month, 0 = candidate
   * month) of the calendar month containing their exact super-access date.
   * Negative means the access date is on or before the first day of the candidate
   * month. Access dates are month-ends (§10.1), so an index >= 0 means access at
   * that month's end.
   */
  accessMonthIndexByPerson: number[]
  /** Months from the candidate month through projectionEndDate inclusive. */
  projectionMonths: number
  /**
   * Analytical after-tax effective annual non-super return: one constant, or one
   * annual rate per month from the candidate month (must cover every month used).
   */
  annualReturn: number | number[]
  /** Annual inflation used for living-cost escalation and real reporting. */
  inflation: number
  /**
   * Whole calendar months from the first day of the month containing asOfDate to
   * the candidate month (§4.4). This is not counted from the first projection
   * month (§4.1), which is the following month when asOfDate is not a first day.
   */
  monthsFromAsOfToCandidate: number
  /**
   * Living cost per month. `real` is in as-of-date dollars and is escalated with
   * inflation; `monthlyAsOf` already includes any `retirementMultiplier` and the
   * annual ÷ 12 split (§5.4), and assumes inflationMultiplier 1; `nominal` is an explicit schedule indexed from the candidate month.
   */
  living: { kind: 'real'; monthlyAsOf: number } | { kind: 'nominal'; schedule: number[] }
  /** Nominal mortgage cash flow at each month end, from the candidate month. Missing entries are 0. */
  mortgageSchedule?: number[]
  /** Remaining `pay_off` amount at the candidate opening, after excess offset (§12.3). */
  remainingPayoff?: number
}

export interface PreSuperBridgeMonth {
  monthIndex: number
  opening: number
  payoff: number
  afterTransition: number
  monthlyReturn: number
  returnAmount: number
  living: number
  mortgage: number
  closing: number
  /** False when the payoff or the month's cash flows take accessible capital below zero. */
  funded: boolean
}

export interface AccessibilityPeriod {
  /** First month index of the period (inclusive). */
  startMonthIndex: number
  /** Month index after the last month of the period (exclusive). */
  endMonthIndex: number
}

export interface PreSuperBridgeResult {
  /** null when the first-access point is after projectionEndDate (§14.1). */
  firstAccessPoint: FirstAccessibleSuperPoint | null
  /** One period per person plus one (persons + 1), clamped to the horizon; coincident access months give empty periods (§14.1). */
  periods: AccessibilityPeriod[]
  trace: PreSuperBridgeMonth[]
  /**
   * Simulated accessible capital at the first-access point (after the access
   * month's return and before its cash flows), or after the last projected
   * month's cash flows when first access is after projectionEndDate.
   */
  residualNominal: number
  residualReal: number
  /** Month whose as-of deflator applies to the residual. */
  residualValuationMonthIndex: number
  analyticalPreSuperLivingCapitalAtFire: number
  analyticalPreSuperMortgageCapitalAtFire: number
  optimisticPreSuperBound: number
  /** The bound in as-of real dollars, deflated from the candidate month (§14.7). */
  optimisticPreSuperBoundReal: number
  /** (openingCapital − bound) compounded through the return schedule to the residual point. */
  projectedResidualNominal: number
  allMonthsFunded: boolean
}

function monthlyReturnAt(annualReturn: number | number[], monthIndex: number): number {
  const annual = typeof annualReturn === 'number' ? annualReturn : annualReturn[monthIndex]
  if (annual === undefined) throw new Error(`annualReturn missing for month ${monthIndex}`)
  // §4.4, §7.9.10: never annual / 12.
  return Math.pow(1 + annual, 1 / 12) - 1
}

/** §14.1: first-access point from the earliest person access. */
export function firstAccessiblePoint(
  accessMonthIndexByPerson: number[],
  projectionMonths: number,
): FirstAccessibleSuperPoint | null {
  if (accessMonthIndexByPerson.length === 0) throw new Error('at least one person required')
  const earliest = Math.min(...accessMonthIndexByPerson)
  if (earliest < 0) {
    return { monthIndex: 0, instant: 'start_of_month', returnPeriodsFromCandidateStart: 0 }
  }
  // §14.1: after projectionEndDate the whole horizon is pre-super.
  if (earliest >= projectionMonths) return null
  // §14.1: whole months from the candidate month to the access month, plus one.
  return { monthIndex: earliest, instant: 'end_of_month', returnPeriodsFromCandidateStart: earliest + 1 }
}

/**
 * §14.1, §10.3: one boundary per person, sorted; period k runs from the (k−1)th
 * person's access month to the kth person's.
 * People accessing in the same calendar month become accessible together. A
 * person accessible at the opening (negative index) starts their period at 0.
 * Cash flows in a person's access month are end-of-month, so that month belongs
 * to the later period (§4.3).
 */
export function accessibilityPeriods(
  accessMonthIndexByPerson: number[],
  projectionMonths: number,
): AccessibilityPeriod[] {
  const clamp = (m: number) => Math.min(Math.max(m, 0), projectionMonths)
  const boundaries = [...accessMonthIndexByPerson].sort((a, b) => a - b).map(clamp)
  // SPEC-AMBIGUITY: §14.1 says people accessing in the same month "become accessible
  // at the same point" but still draws one period per person. We keep one period per
  // person (n + 1 periods) and let coincident boundaries produce empty periods.
  const edges = [0, ...boundaries, projectionMonths]
  const periods: AccessibilityPeriod[] = []
  for (let k = 0; k + 1 < edges.length; k++) {
    periods.push({ startMonthIndex: edges[k], endMonthIndex: edges[k + 1] })
  }
  return periods
}

export function preSuperBridgeReference(input: PreSuperBridgeInput): PreSuperBridgeResult {
  const {
    openingCapital,
    accessMonthIndexByPerson,
    projectionMonths,
    annualReturn,
    inflation,
    monthsFromAsOfToCandidate,
    living,
    mortgageSchedule = [],
    remainingPayoff = 0,
  } = input

  const point = firstAccessiblePoint(accessMonthIndexByPerson, projectionMonths)
  const periods = accessibilityPeriods(accessMonthIndexByPerson, projectionMonths)

  // §4.4: elapsed whole calendar months from the as-of month.
  const deflator = (monthIndex: number) =>
    Math.pow(1 + inflation, (monthsFromAsOfToCandidate + monthIndex) / 12)

  const livingAt = (m: number): number => {
    if (living.kind === 'real') return living.monthlyAsOf * deflator(m)
    const v = living.schedule[m]
    if (v === undefined) throw new Error(`living schedule missing for month ${m}`)
    return v
  }
  const mortgageAt = (m: number): number => mortgageSchedule[m] ?? 0

  // §14.2: end-of-month cash flows from the candidate month up to, not including,
  // the first-access month; none for start_of_month; through projectionEndDate when
  // first access is after it.
  const preSuperCashFlowMonths =
    point === null ? projectionMonths : point.instant === 'start_of_month' ? 0 : point.monthIndex

  // §12.3, §12.4, §14.3: the payoff is pre-super only when no super is accessible
  // at the opening instant. With start_of_month access it is post-access.
  const payoff = point !== null && point.instant === 'start_of_month' ? 0 : remainingPayoff

  // Return periods simulated: up to and including the access month's return
  // (§14.1), or every projected month when access is after the horizon.
  const returnPeriods = point === null ? projectionMonths : point.returnPeriodsFromCandidateStart

  const trace: PreSuperBridgeMonth[] = []
  let balance = openingCapital
  let livingPv = 0
  let mortgagePv = 0
  let growth = 1 // product of (1 + monthly return) through the current month
  let allFunded = true

  for (let m = 0; m < returnPeriods; m++) {
    const opening = balance
    // §4.2: start-of-month transitions occur first, only in the candidate month.
    const monthPayoff = m === 0 ? payoff : 0
    const afterTransition = opening - monthPayoff
    // SPEC-AMBIGUITY: §15.1 calls a shortfall accessible assets cannot fund an
    // unfunded month, but does not say what the balance is afterwards. The
    // reference keeps a signed balance (so the linear PV identity holds exactly)
    // and flags the month as unfunded.
    let funded = !(monthPayoff > 0 && afterTransition < 0)
    // §4.2: returns accrue on the balance remaining after the transitions.
    const r = monthlyReturnAt(annualReturn, m)
    const returnAmount = afterTransition * r
    growth *= 1 + r
    const inBridge = m < preSuperCashFlowMonths
    // §14.1, §4.3: the access month's end-of-month cash flows can use super, so
    // they are not part of the bridge.
    const livingFlow = inBridge ? livingAt(m) : 0
    const mortgageFlow = inBridge ? mortgageAt(m) : 0
    const closing = afterTransition + returnAmount - livingFlow - mortgageFlow
    if (inBridge && closing < 0) funded = false
    if (!funded) allFunded = false
    // §14.2–14.3: discount end-of-month cash flows through the return schedule,
    // including this month's return.
    livingPv += livingFlow / growth
    mortgagePv += mortgageFlow / growth
    trace.push({
      monthIndex: m,
      opening,
      payoff: monthPayoff,
      afterTransition,
      monthlyReturn: r,
      returnAmount,
      living: livingFlow,
      mortgage: mortgageFlow,
      closing,
      funded,
    })
    balance = closing
  }

  // §14.3: the opening payoff is at the candidate date, not discounted.
  const mortgageCapital = payoff + mortgagePv
  const bound = livingPv + mortgageCapital
  const residualValuationMonthIndex =
    point === null ? projectionMonths - 1 : point.monthIndex

  return {
    firstAccessPoint: point,
    periods,
    trace,
    residualNominal: balance,
    // §4.4, §14.7: real value deflated from the residual's month.
    residualReal: balance / deflator(Math.max(residualValuationMonthIndex, 0)),
    residualValuationMonthIndex,
    analyticalPreSuperLivingCapitalAtFire: livingPv,
    analyticalPreSuperMortgageCapitalAtFire: mortgageCapital,
    optimisticPreSuperBound: bound,
    optimisticPreSuperBoundReal: bound / deflator(0),
    projectedResidualNominal: (openingCapital - bound) * growth,
    allMonthsFunded: allFunded,
  }
}
