// Hand reference H3: the normal retirement simulation's monthly cash flows.
// Written straight from docs/MODEL.md §2.6, §4.1–4.4, §4.6, §4.8, §5.4, §6,
// §6.2.2–6.2.4, §7.9.1, §7.9.4, §7.9.6, §7.9.8–7.9.10, §10, §11, §13.2, §14.1,
// §14.10 and §15.1–15.4 without
// reading the engine (ROADMAP decision D19(a)). Only rule data from src/rules
// is imported.
//
// Covers one simplified household, chosen so every tax effect is zero or a
// fixed fund-level rate and the reference stays small and exact:
// - a single person, retired from `fireMonth` to `projectionEndMonth`
//   inclusive (§6: the projection end month is processed in full);
// - non-super held by that person, super held in one account that starts in
//   accumulation phase at `fireMonth`;
// - incomeReturnShare = 0 and frankingCreditRate = 0, so there is no ordinary
//   investment income and the progressive FY settlement (§7.9.6) is zero in
//   every month;
// - the non-super future-CGT drag of §7.9.4 at the zero non-investment
//   income context: max(0, R − inflation) × (max(0%, minimum CGT rate) + 0%
//   Medicare), with the whole return treated as capital;
// - super accumulation return R − 10% × max(0, R) (§7.9.8 with no income
//   component) and retirement-phase return R (§7.9.9, no franking);
// - one living expense with inflationMultiplier 1 and no start/end dates;
// - an optional retirement cash reserve split at the opening of `fireMonth`
//   (§6.2.3), held outside returns and never drawn on the normal path (§15.3);
// - retirement-phase commencement at max(fireDate, access date) with a
//   caller-supplied transfer balance cap for that date (§11);
// - the fixed withdrawal order of §15.2: non-super, then retirement-phase
//   super, then accessible accumulation super;
// - the feasibility test of §14.10.
//
// After a shortfall: §14.10 defines feasibility, not the balances that follow
// an unfunded month. The reference keeps simulating with the drained
// balances, but engine comparisons are valid only up to and including
// `firstUnfundedMonth`. When the reserve split cannot be funded (§6.2.3), the
// split is an unfunded cash flow (§14.10): `firstUnfundedMonth` is the FIRE
// month, no months are traced, and a comparison covers only
// `firstUnfundedMonth`, `reserveFunded` and `feasible`.
//
// `superAccessDate` is the §10.1 preservation-age date only, not the §18
// `superAccessByPerson.accessDate`. The §18 date is first modelled access with
// retirement at fireDate (§10.2), so for FIRE after preservation age it is the
// FIRE date; this reference also does not model the unrestricted-access age.
//
// Leaves out: couples, mortgages and the Emergency fund/offset, debt
// recycling, Age Pension (the caller must choose a household that receives
// none), employment and any non-employment income, ordinary investment income,
// franking and progressive tax (zero here, §7.9.6), the opening
// embedded gain (§7.9.4A), SOR paths and the reserve trigger (§6.1, §6.2.5),
// the projected transfer balance cap itself (§11 indexation), multiple or
// dated expenses, and minimum pension drawdowns, which MODEL.md §15.4 says are
// not modelled at all: retirement-phase super is drawn only as needed.

import { superRules2026_27 } from '../../src/rules/super/2026-27'
import { residentIncomeTaxRules2026_27 } from '../../src/rules/tax/2026-27'

export interface RetirementCashFlowReferenceInput {
  /** First day of the as-of month; escalation counts whole months from here (§4.4). */
  asOfMonth: string
  /** First day of the first retired month (fireDate, §4.1). */
  fireMonth: string
  /** First day of the final projected month (projectionEndDate, §6). */
  projectionEndMonth: string
  /** ISO date of birth; sets the preservation-age access date (§10.1). */
  dateOfBirth: string
  /** Accessible non-super at the opening of fireMonth, before the reserve split. */
  openingNonSuper: number
  /** Super at the opening of fireMonth, all in accumulation phase. */
  openingSuper: number
  /** Annual living expense in as-of-date dollars (§4.6, §5.4). */
  annualLivingExpenseToday: number
  /** §5.4 retirementMultiplier; applies in every simulated month (all retired). */
  retirementMultiplier: number
  inflation: number
  /** After-fee, before-tax nominal returns (§6). */
  nonSuperNominalReturn: number
  superNominalReturn: number
  retirementCashReserveMonths: number
  targetEndingBalanceReal: number
  /** Remaining personal transfer balance cap at the commencement date (§11). */
  transferBalanceCapAtCommencement: number
}

export interface ReferenceAccountMonth {
  opening: number
  /** Start-of-month transitions: reserve split, start-of-month phase commencement. */
  startTransfer: number
  return: number
  /** End-of-month phase commencement, after returns and before withdrawals. */
  endTransfer: number
  withdrawal: number
  closing: number
}

export type MonthInstant = 'start_of_month' | 'end_of_month'

export interface RetirementCashFlowReferenceMonth {
  month: string
  /** Whole months from asOfMonth (§4.4). */
  monthsFromAsOf: number
  superAccessibleAtEnd: boolean
  /** Set in the month retirement phase commences, with its instant. */
  phaseCommencement: MonthInstant | null
  nonSuper: ReferenceAccountMonth
  accumulationSuper: ReferenceAccountMonth
  retirementPhaseSuper: ReferenceAccountMonth
  retirementCashReserve: ReferenceAccountMonth
  livingExpense: number
  spendingMet: number
  shortfall: number
  unfunded: boolean
}

export interface RetirementCashFlowReferenceResult {
  superAccessDate: string
  targetRetirementCashReserve: number
  reserveFunded: boolean
  months: RetirementCashFlowReferenceMonth[]
  firstUnfundedMonth: string | null
  /** Null when the reserve cannot be funded and no simulation runs. */
  endingInvestableAssets: number | null
  targetEndingBalanceNominal: number
  feasible: boolean
}

export function retirementCashFlowReference(
  input: RetirementCashFlowReferenceInput,
): RetirementCashFlowReferenceResult {
  validate(input)
  const asOf = monthIndex(input.asOfMonth)
  const fire = monthIndex(input.fireMonth)
  const end = monthIndex(input.projectionEndMonth)
  const accessDate = superAccessDate(input.dateOfBirth)
  const commencementDate = maxDate(input.fireMonth, accessDate) // §11

  // §7.9.1 with incomeReturnShare = 0: capitalReturnRate = R, no ordinary
  // income, so no ordinary tax (§7.9.6). §7.9.4: in retirement the marginal
  // rate at the zero non-investment income context is 0%, so the 30% floor
  // (rule file) applies, and Medicare is 0%. No credit when R <= inflation.
  // §7.9.10: the annual drag is subtracted from the annual return before the
  // monthly conversion: (1 + R − drag)^(1/12) − 1.
  const cgtIncomeTaxRate = Math.max(0, residentIncomeTaxRules2026_27.minimumCapitalGainsTaxRate.value)
  const nonSuperCgtDragRate =
    Math.max(0, input.nonSuperNominalReturn - input.inflation) * (cgtIncomeTaxRate + 0)
  const nonSuperGrowth = (1 + input.nonSuperNominalReturn - nonSuperCgtDragRate) ** (1 / 12)
  const accumulationAnnual =
    input.superNominalReturn -
    Math.max(0, input.superNominalReturn) * superRules2026_27.accumulationCapitalGainsDragRate.value
  const accumulationGrowth = (1 + accumulationAnnual) ** (1 / 12)
  const retirementPhaseGrowth = (1 + input.superNominalReturn) ** (1 / 12) // §7.9.9

  // §4.4, §4.6, §5.4: annual/12 escalated by (1 + inflation)^(months/12).
  const livingExpense = (m: number) =>
    (input.annualLivingExpenseToday / 12) *
    (1 + input.inflation) ** ((m - asOf) / 12) *
    input.retirementMultiplier

  // §6.2.2: 12 × first retired month's living expenses × reserveMonths / 12.
  const targetReserve = (12 * livingExpense(fire) * input.retirementCashReserveMonths) / 12
  const targetEndingBalanceNominal =
    input.targetEndingBalanceReal * (1 + input.inflation) ** ((end - asOf) / 12)

  // §6.2.3: the reserve must be funded in full or the candidate fails. No
  // embedded gain, so taxOnTheReserveSale is zero. §14.10 lists the reserve
  // split as an unfunded cash flow, so the FIRE month is the unfunded month.
  if (input.openingNonSuper < targetReserve) {
    return {
      superAccessDate: accessDate,
      targetRetirementCashReserve: targetReserve,
      reserveFunded: false,
      months: [],
      firstUnfundedMonth: input.fireMonth,
      endingInvestableAssets: null,
      targetEndingBalanceNominal,
      feasible: false,
    }
  }

  let nonSuper = input.openingNonSuper
  let accumulation = input.openingSuper
  let retirementPhase = 0
  let reserve = 0
  let commenced = false
  let firstUnfundedMonth: string | null = null
  const months: RetirementCashFlowReferenceMonth[] = []

  for (let m = fire; m <= end; m += 1) {
    const first = monthStart(m)
    const last = monthEnd(m)
    const ns = account(nonSuper)
    const acc = account(accumulation)
    const rp = account(retirementPhase)
    const res = account(reserve)
    let phaseCommencement: MonthInstant | null = null

    // §4.2 / §15.1 step 1: start-of-month transitions.
    if (m === fire && targetReserve > 0) {
      ns.startTransfer -= targetReserve
      res.startTransfer += targetReserve
    }
    // §14.1: an access date on or before the first day is a start_of_month
    // point; §4.3: returns then use the retirement-phase status.
    if (!commenced && commencementDate <= first) {
      const moved = Math.min(acc.opening + acc.startTransfer, input.transferBalanceCapAtCommencement)
      acc.startTransfer -= moved
      rp.startTransfer += moved
      commenced = true
      phaseCommencement = 'start_of_month'
    }

    // §4.2 step 2: returns on balances after the start-of-month transitions.
    // §6.2.4: the reserve earns nothing.
    ns.return = (ns.opening + ns.startTransfer) * (nonSuperGrowth - 1)
    acc.return = (acc.opening + acc.startTransfer) * (accumulationGrowth - 1)
    rp.return = (rp.opening + rp.startTransfer) * (retirementPhaseGrowth - 1)

    // §4.2 step 3: progressive FY settlement is zero here (no ordinary income).
    // §4.2 step 5: no Age Pension in scope.

    // §4.3, §14.1: access later in the month allows the end-of-month
    // withdrawal but not a different return for this month.
    // §4.3: "use the state applicable at the end of that month for that
    // month's end-of-month transactions", so a mid-month commencement (§11)
    // moves the balance before the month's withdrawal.
    const superAccessibleAtEnd = accessDate <= last
    if (!commenced && commencementDate <= last) {
      const moved = Math.min(
        acc.opening + acc.startTransfer + acc.return,
        input.transferBalanceCapAtCommencement,
      )
      acc.endTransfer -= moved
      rp.endTransfer += moved
      commenced = true
      phaseCommencement = 'end_of_month'
    }

    // §15.1 steps 4–5: pay living expenses; fund the shortfall in §15.2 order.
    const expense = livingExpense(m)
    let need = expense
    need = draw(ns, need)
    if (superAccessibleAtEnd) {
      need = draw(rp, need)
      need = draw(acc, need)
    }
    // §14.10: an unfunded month fails the plan. The trace continues (see the
    // header: compare only up to and including firstUnfundedMonth).
    const shortfall = need
    const unfunded = shortfall > 0
    if (unfunded && firstUnfundedMonth === null) firstUnfundedMonth = first

    for (const a of [ns, acc, rp, res]) {
      a.closing = a.opening + a.startTransfer + a.return + a.endTransfer - a.withdrawal
    }
    nonSuper = ns.closing
    accumulation = acc.closing
    retirementPhase = rp.closing
    reserve = res.closing

    months.push({
      month: first,
      monthsFromAsOf: m - asOf,
      superAccessibleAtEnd,
      phaseCommencement,
      nonSuper: ns,
      accumulationSuper: acc,
      retirementPhaseSuper: rp,
      retirementCashReserve: res,
      livingExpense: expense,
      spendingMet: expense - shortfall,
      shortfall,
      unfunded,
    })
  }

  // §6: ending investable assets include super in every phase whether or not
  // accessible, and any remaining reserve.
  const endingInvestableAssets = nonSuper + accumulation + retirementPhase + reserve
  return {
    superAccessDate: accessDate,
    targetRetirementCashReserve: targetReserve,
    reserveFunded: true,
    months,
    firstUnfundedMonth,
    endingInvestableAssets,
    targetEndingBalanceNominal,
    feasible: firstUnfundedMonth === null && endingInvestableAssets >= targetEndingBalanceNominal,
  }
}

function account(opening: number): ReferenceAccountMonth {
  return { opening, startTransfer: 0, return: 0, endTransfer: 0, withdrawal: 0, closing: 0 }
}

/** Withdraws up to `need` from the balance available after returns and transfers. */
function draw(a: ReferenceAccountMonth, need: number): number {
  const available = Math.max(0, a.opening + a.startTransfer + a.return + a.endTransfer)
  const taken = Math.min(available, need)
  a.withdrawal += taken
  return need - taken
}

function validate(input: RetirementCashFlowReferenceInput) {
  for (const key of ['asOfMonth', 'fireMonth', 'projectionEndMonth'] as const) {
    if (!/^\d{4}-\d{2}-01$/.test(input[key])) throw new Error(`${key} must be a first-of-month ISO date`)
  }
  if (monthIndex(input.fireMonth) < monthIndex(input.asOfMonth)) throw new Error('fireMonth before asOfMonth')
  if (monthIndex(input.projectionEndMonth) < monthIndex(input.fireMonth)) {
    throw new Error('projectionEndMonth before fireMonth')
  }
  // §6: retirementCashReserveMonths is finite and >= 0; the same check is
  // applied to the multiplier and the cap.
  for (const key of [
    'retirementCashReserveMonths',
    'retirementMultiplier',
    'transferBalanceCapAtCommencement',
  ] as const) {
    if (!Number.isFinite(input[key]) || input[key] < 0) throw new Error(`${key} must be finite and >= 0`)
  }
}

// --- Dates: pure integer arithmetic on ISO strings. ---

function parse(iso: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  if (!match) throw new Error(`bad ISO date ${iso}`)
  return { y: Number(match[1]), m: Number(match[2]), d: Number(match[3]) }
}

function monthIndex(iso: string) {
  const { y, m } = parse(iso)
  return y * 12 + (m - 1)
}

function pad(n: number, width = 2) {
  return String(n).padStart(width, '0')
}

function monthStart(index: number) {
  return `${pad(Math.floor(index / 12), 4)}-${pad((index % 12) + 1)}-01`
}

function daysInMonth(y: number, m: number) {
  if (m === 2) return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0 ? 29 : 28
  return [4, 6, 9, 11].includes(m) ? 30 : 31
}

function monthEnd(index: number) {
  const y = Math.floor(index / 12)
  const m = (index % 12) + 1
  return `${pad(y, 4)}-${pad(m)}-${pad(daysInMonth(y, m))}`
}

function maxDate(a: string, b: string) {
  return a >= b ? a : b
}

/**
 * §10.1: the date the person reaches preservation age, from the DOB cohort in
 * the super rule file. Unrestricted access (65) is never earlier, so it is
 * not needed. The rule is `hold_nominal`, so the 2026–27 file applies at any
 * future date.
 */
export function superAccessDate(dateOfBirth: string): string {
  const { y, m, d } = parse(dateOfBirth)
  const cohort = superRules2026_27.preservationAgeCohorts.value.find((c) => dateOfBirth >= c.bornFrom)
  if (!cohort) throw new Error('no preservation-age cohort')
  // §10.1: the access date is the exact date the age is reached; a 29
  // February birthday reaches it on 28 February in a non-leap year.
  const year = y + cohort.preservationAge
  const day = m === 2 && d === 29 ? daysInMonth(year, 2) : d
  return `${pad(year, 4)}-${pad(m)}-${pad(day)}`
}
