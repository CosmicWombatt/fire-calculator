import { describe, expect, it } from 'vitest'

import { buildAccessibilityPeriods } from '../../src/model/accessibilityPeriods'
import { buildWorkingAccumulationPath } from '../../src/model/accumulate'
import { projectResidualToFirstAccess, toRetirementOpeningState } from '../../src/model/candidateFireSearch'
import { addCalendarMonths, calendarMonthsBetween, firstDayOfMonth, lastDayOfMonth } from '../../src/model/dates'
import { calculatePreSuperCapital } from '../../src/model/preSuperCapital'
import { applyReturnSchedule } from '../../src/model/presentValue'
import { simulateRetirement } from '../../src/model/retirementSimulation'
import { annualEffectiveRateToMonthly } from '../../src/model/returns'
import { createProjectedAustralianRuleRepository } from '../../src/rules/continuation'
import type { ExpenseItem, ISODate, MortgageInput } from '../../src/types/inputs'
import { firePlanInputs } from '../helpers/firePlanInputs'
import { rng } from '../helpers/fireScenarioRegistry'
import {
  firstAccessiblePoint,
  preSuperBridgeReference,
  type PreSuperBridgeInput,
  type PreSuperBridgeResult,
} from '../helpers/preSuperBridgeReference'

const seed = 23_096
const tolerance = 1e-6
const asOfDate = firePlanInputs().asOfDate
const onePercentMonthlyAnnual = 1.01 ** 12 - 1

function compareMoney(actual: number, expected: number, field: string): void {
  expect(Math.abs(actual - expected), `${field}: engine ${actual}, reference ${expected}`)
    .toBeLessThanOrEqual(tolerance)
}

function makeDates(input: PreSuperBridgeInput, accessDay = '15', start = asOfDate) {
  const candidate = addCalendarMonths(firstDayOfMonth(start), input.monthsFromAsOfToCandidate)
  return {
    candidate,
    projectionEnd: addCalendarMonths(candidate, input.projectionMonths - 1),
    accessDates: input.accessMonthIndexByPerson.map((index, person) => ({
      personId: `person-${person}`,
      exactAccessDate: addCalendarMonths(candidate, index).slice(0, 8) + accessDay,
    })),
  }
}

function expensesFor(input: PreSuperBridgeInput, candidate: ISODate): ExpenseItem[] {
  const { living } = input
  if (living.kind === 'real') {
    return [{ id: 'living', name: 'Living', startDate: candidate, annualAmount: living.monthlyAsOf * 12 }]
  }
  return living.schedule.map((amount, index) => {
    const month = addCalendarMonths(candidate, index)
    return {
      id: month, name: 'Living', startDate: month, endDate: lastDayOfMonth(month),
      annualAmount: amount * 12, inflationMultiplier: 0,
    }
  })
}

function mortgage(id: string, treatment: MortgageInput['mortgageAtRetirement'], principal: number, repayment: number): MortgageInput {
  return {
    id, name: id, type: 'mortgage', currentPrincipalBalance: principal,
    scheduledMonthlyRepaymentExcludingFees: repayment, annualInterestRate: 0, annualFees: 0,
    repaymentType: 'principalAndInterest', currentOffsetBalance: 0,
    minimumRingfencedOffsetBalance: 0, prioritiseOffsetDuringAccumulation: false,
    mortgageAtRetirement: treatment,
  }
}

function mortgagesFor(input: PreSuperBridgeInput): MortgageInput[] {
  const debts: MortgageInput[] = []
  if (input.mortgageSchedule !== undefined) {
    // The fixture uses a fixed payment on a zero-interest loan that outlasts the bridge.
    const [repayment] = input.mortgageSchedule
    expect(input.mortgageSchedule.every((cashFlow) => cashFlow === repayment)).toBe(true)
    debts.push(mortgage('continued mortgage', 'continue_repayments', 1_000_000, repayment))
  }
  if (input.remainingPayoff !== undefined && input.remainingPayoff > 0) {
    debts.push(mortgage('payoff mortgage', 'pay_off', input.remainingPayoff, 100))
  }
  return debts
}

function compareAnalytical(input: PreSuperBridgeInput, dates = makeDates(input), start = asOfDate): void {
  const reference = preSuperBridgeReference(input)
  expect(reference.allMonthsFunded).toBe(true)
  const { candidate, projectionEnd, accessDates } = dates
  const timeline = buildAccessibilityPeriods(candidate, accessDates)
  const monthIndex = (month: ISODate) => calendarMonthsBetween(candidate, month)
  const relativePoint = (point: typeof timeline.firstAccessibleSuperPointAtCandidate) => {
    if (point === null) return null
    const { month, ...timing } = point
    return { monthIndex: monthIndex(month), ...timing }
  }
  // The timeline API retains the exact future event even when it is beyond the horizon.
  const unboundedAccess = firstAccessiblePoint(input.accessMonthIndexByPerson, Infinity)
  expect(relativePoint(timeline.firstAccessibleSuperPointAtCandidate), `first access from ${candidate}`)
    .toEqual(unboundedAccess)

  // Expand coalesced engine events into the reference's one-boundary-per-person format.
  const boundaries = timeline.accessibilityEvents.flatMap(({ month, personIdsBecomingAccessible }) =>
    personIdsBecomingAccessible.map(() => Math.min(monthIndex(month), input.projectionMonths)),
  )
  const edges = [0, ...boundaries, input.projectionMonths]
  expect(edges.slice(1).map((endMonthIndex, index) => ({ startMonthIndex: edges[index], endMonthIndex })))
    .toEqual(reference.periods)

  const { annualReturn } = input
  const annualReturns = typeof annualReturn === 'number'
    ? Array<number>(input.projectionMonths).fill(annualReturn)
    : annualReturn
  const returns = annualReturns.map(annualEffectiveRateToMonthly)
  const debts = mortgagesFor(input)
  const engine = calculatePreSuperCapital({
    asOfDate: start, candidateRetirementMonth: candidate, projectionEndDate: projectionEnd,
    personSuperAccessDates: accessDates, expenses: expensesFor(input, candidate), debts,
    debtStates: debts.map((debt) => ({
      debtId: debt.id, openingPrincipalBalanceNominal: debt.currentPrincipalBalance,
    })),
    annualInflationRate: input.inflation, nominalMonthlyNonSuperReturns: returns,
  })
  const point = engine.firstAccessibleSuperPointAtCandidate
  expect(relativePoint(point)).toEqual(unboundedAccess)
  expect(point.month > projectionEnd ? null : relativePoint(point)).toEqual(reference.firstAccessPoint)
  const bridge = point.month > projectionEnd ? reference.trace : reference.trace.slice(0, monthIndex(point.month))
  expect(engine.preSuperLivingCashFlowsNominal).toHaveLength(bridge.length)
  expect(engine.preSuperContinuedMortgageCashFlowsNominal).toHaveLength(bridge.length)
  for (const { monthIndex: index, living, mortgage: mortgageFlow } of bridge) {
    const month = addCalendarMonths(candidate, index)
    compareMoney(engine.preSuperLivingCashFlowsNominal[index], living, `${month} living cash flow`)
    compareMoney(engine.preSuperContinuedMortgageCashFlowsNominal[index], mortgageFlow, `${month} mortgage cash flow`)
  }
  compareMoney(engine.preSuperLivingCapitalAtFire, reference.analyticalPreSuperLivingCapitalAtFire, 'living PV')
  compareMoney(engine.preSuperMortgageCapitalAtFire, reference.analyticalPreSuperMortgageCapitalAtFire, 'mortgage component')
  compareMoney(engine.totalPreSuperCapitalAtFire, reference.optimisticPreSuperBound, 'optimistic bound')

  const capitalAfterBound = input.openingCapital - engine.totalPreSuperCapitalAtFire
  // §14.1. After the horizon there is no in-projection first-access residual.
  const projected = point.month > projectionEnd
    ? applyReturnSchedule(capitalAfterBound, returns.slice(0, input.projectionMonths))
    : projectResidualToFirstAccess(capitalAfterBound, point, returns.slice(0, point.returnPeriodsFromCandidateStart))
  compareMoney(projected, reference.projectedResidualNominal, 'projected residual')
  compareMoney(projected, reference.residualNominal, 'projected residual against simulated bridge')
}

function compareRetirement(
  input: PreSuperBridgeInput & { annualReturn: number },
  reference: PreSuperBridgeResult,
  { candidate, projectionEnd, accessDates } = makeDates(input),
  birthDates?: readonly ISODate[],
  start = asOfDate,
): void {
  const inputs = firePlanInputs()
  inputs.asOfDate = start
  const rules = createProjectedAustralianRuleRepository(input.inflation)
  const resolved = rules.resolveSuper(inputs.asOfDate)
  if (resolved.status === 'missing') throw new Error('missing opening super rules')
  const { preservationAge } = resolved.value.preservationAgeCohorts.value[0]
  inputs.household.relationshipStatus = accessDates.length === 1 ? 'single' : 'couple'
  inputs.people = accessDates.map(({ personId, exactAccessDate }, index) => ({
    ...inputs.people[0], id: personId,
    dateOfBirth: birthDates?.[index] ?? addCalendarMonths(exactAccessDate, -preservationAge * 12),
  }))
  inputs.assumptions.inflation = input.inflation
  inputs.assumptions.nonSuperNominalReturnAfterFeesBeforeTax = input.annualReturn
  inputs.nonSuper.balance = input.openingCapital
  inputs.nonSuper.ownershipShareByPerson = Object.fromEntries(
    inputs.people.map(({ id }) => [id, 1 / inputs.people.length]),
  )
  inputs.nonSuper.futureAdditionsOwnershipShareByPerson = inputs.nonSuper.ownershipShareByPerson
  inputs.expenses = expensesFor(input, candidate)
  inputs.debts = mortgagesFor(input)

  const working = buildWorkingAccumulationPath({
    inputs, rules, projectionStartDate: inputs.asOfDate, projectionEndDate: candidate,
  })
  const opening = working.months[input.monthsFromAsOfToCandidate]
  expect(opening.month).toBe(candidate)
  const simulation = simulateRetirement({
    inputs, rules, retirementStartDate: candidate, projectionEndDate: projectionEnd,
    startingState: toRetirementOpeningState(opening), nonSuperTaxation: 'person_progressive_ytd',
  })

  const point = reference.firstAccessPoint
  const bridge = point === null ? reference.trace : reference.trace.slice(0, point.monthIndex)
  for (const { monthIndex, closing } of bridge) {
    const row = simulation.months[monthIndex]
    expect(row.month).toBe(addCalendarMonths(candidate, monthIndex))
    compareMoney(row.closingNonSuperBalanceNominal, closing, `${row.month} closing non-super`)
    expect(row.unfundedCashFlowNominal, row.month).toBe(0)
    expect(row.people.some((person) => person.superAccessibleForEndOfMonth), row.month).toBe(false)
    expect(row.agePensionIncomeNominal, row.month).toBe(0)
  }

  const accessIndex = point?.monthIndex ?? input.projectionMonths - 1
  const row = simulation.months[accessIndex]
  expect(row.month).toBe(addCalendarMonths(candidate, accessIndex))
  if (point !== null) {
    const accessibleAtOpening = row.people.some((person) => person.superAccessibleAtOpening)
    expect(accessibleAtOpening ? 'start_of_month' : 'end_of_month', row.month).toBe(point.instant)
    expect(row.people.some((person) => person.superAccessibleForEndOfMonth), row.month).toBe(true)
  }
  for (const { personId, exactAccessDate } of accessDates) {
    const person = row.people.find((item) => item.personId === personId)!
    expect(person.exactSuperAccessDate, `${row.month} ${person.personId} exact access date`)
      .toBe(exactAccessDate < candidate ? candidate : exactAccessDate)
  }
  // The trace gives the return-bearing ledger after opening transitions and the
  // booked investment return separately, before any access-month cash flows.
  const residual = point === null ? row.closingNonSuperBalanceNominal
    : point.instant === 'start_of_month' ? row.openingNonSuperBalanceNominal
    : Object.values(row.returnBearingOpeningNonSuperBalanceByPersonNominal)
      .reduce((sum, balance) => sum + balance, row.nonSuperInvestmentReturnNominal)
  compareMoney(residual, reference.residualNominal, `${row.month} non-super residual`)
}

function generateAnalyticalCases(): PreSuperBridgeInput[] {
  const random = rng(seed)
  const between = (low: number, high: number) => low + (high - low) * random()
  const integer = (low: number, high: number) => Math.floor(between(low, high + 1))
  return Array.from({ length: 200 }, (_, index) => {
    const projectionMonths = integer(1, index % 10 === 2 ? 300 : 340)
    const inflation = between(0, 0.05)
    const rate = () => between(-0.02, inflation)
    const access = index % 10 === 0 ? -1
      : index % 10 === 1 ? 0
      : index % 10 === 2 ? integer(projectionMonths, 300)
      : integer(0, 300)
    const accessMonthIndexByPerson = index % 2 === 0 ? [access] : [
      index % 8 < 4 ? access : integer(Math.max(0, access), 300), access,
    ]
    return {
      openingCapital: between(800_000, 1_000_000),
      monthsFromAsOfToCandidate: index === 0 ? 0 : index === 1 ? 240 : integer(0, 240),
      accessMonthIndexByPerson,
      projectionMonths,
      inflation,
      annualReturn: index % 3 === 0 ? rate() : Array.from({ length: projectionMonths }, rate),
      living: index % 16 < 8
        ? { kind: 'real', monthlyAsOf: between(100, 850) }
        : { kind: 'nominal', schedule: Array.from({ length: projectionMonths }, () => between(100, 850)) },
      ...(index % 4 >= 2 && { mortgageSchedule: Array<number>(projectionMonths).fill(integer(50, 450)) }),
      ...(index % 8 >= 4 && { remainingPayoff: integer(500, 20_000) }),
    }
  })
}

function generateRetirementCases(): (PreSuperBridgeInput & { annualReturn: number })[] {
  const random = rng(seed + 1)
  const integer = (low: number, high: number) => low + Math.floor((high - low + 1) * random())
  return Array.from({ length: 60 }, (_, index) => {
    const withMortgage = index % 4 >= 2
    // With a later candidate, no intervening returns or cash flows change the
    // independently assigned opening capital before the bridge.
    const laterCandidate = !withMortgage && index % 8 < 2
    const access = integer(1, 72)
    const projectionMonths = access + 2
    const inflation = 0.05 * random()
    return {
      openingCapital: index < 6 ? 100 : integer(180_000, 500_000),
      monthsFromAsOfToCandidate: laterCandidate ? integer(1, 240) : 0,
      accessMonthIndexByPerson: index % 2 === 0 ? [access] : [access + integer(0, 36), access],
      projectionMonths,
      annualReturn: laterCandidate ? 0 : -0.02 + (inflation + 0.02) * random(),
      inflation,
      living: index % 8 < 4
        ? { kind: 'real', monthlyAsOf: integer(300, 850) }
        : { kind: 'nominal', schedule: Array.from({ length: projectionMonths }, () => integer(300, 850)) },
      ...(withMortgage && { mortgageSchedule: Array<number>(projectionMonths).fill(integer(50, 450)) }),
    }
  })
}

const handBase = {
  openingCapital: 10_000,
  accessMonthIndexByPerson: [3],
  projectionMonths: 120,
  annualReturn: 0,
  inflation: 0,
  monthsFromAsOfToCandidate: 0,
  living: { kind: 'real', monthlyAsOf: 1_000 },
} satisfies PreSuperBridgeInput

const handCases: [string, PreSuperBridgeInput][] = [
  ['zero return, 3-month bridge, single person', handBase],
  ['constant 1% monthly return, 2-month bridge', {
    ...handBase, accessMonthIndexByPerson: [2], annualReturn: onePercentMonthlyAnnual,
    living: { kind: 'nominal', schedule: [100, 100, 100] },
  }],
  ['couple with pay_off, mortgage schedule and inflation, zero return', {
    ...handBase, openingCapital: 5_000, accessMonthIndexByPerson: [2, 5],
    projectionMonths: 12, inflation: onePercentMonthlyAnnual,
    living: { kind: 'real', monthlyAsOf: 100 },
    mortgageSchedule: Array<number>(12).fill(50), remainingPayoff: 1_000,
  }],
  ['start_of_month access: empty bridge, payoff is post-access', {
    ...handBase, openingCapital: 5_000, accessMonthIndexByPerson: [-1, 40],
    annualReturn: 0.07, inflation: 0.03, monthsFromAsOfToCandidate: 6,
    living: { kind: 'real', monthlyAsOf: 100 }, remainingPayoff: 1_000,
  }],
  ['deflator base counts whole months from the as-of month', {
    ...handBase, accessMonthIndexByPerson: [1], projectionMonths: 24,
    inflation: 0.03, monthsFromAsOfToCandidate: 12,
  }],
  ['dated returns: simulated residual equals the analytical projection', {
    ...handBase, openingCapital: 300_000, accessMonthIndexByPerson: [6, 30],
    projectionMonths: 60, annualReturn: [0.05, 0.12, -0.2, 0.08, 0.03, 0.1, 0],
    inflation: 0.025, monthsFromAsOfToCandidate: 17,
    living: { kind: 'real', monthlyAsOf: 4_500 },
    mortgageSchedule: Array<number>(7).fill(2_100),
  }],
  ['access during the candidate month is one return period', {
    ...handBase, accessMonthIndexByPerson: [0], projectionMonths: 12,
  }],
  ['same-month access gives an empty middle period', {
    ...handBase, accessMonthIndexByPerson: [4, 4], projectionMonths: 10,
  }],
  // The original opens with $250 and runs out in month 2, outside the comparison domain.
  ['first access after projection end, funded variant of the unfunded hand case', {
    ...handBase, openingCapital: 500, accessMonthIndexByPerson: [5], projectionMonths: 3,
    living: { kind: 'real', monthlyAsOf: 100 },
  }],
]

describe('A2-H2 pre-super bridge engine comparison (MODEL §23.1 item 96)', () => {
  describe('analytical', () => {
    it.each(handCases)('%s', (_name, input) => compareAnalytical(input))
    generateAnalyticalCases().forEach((input, index) => {
      it(`matches analytical bridge for seed ${seed}, case ${index + 1}`, () => compareAnalytical(input))
    })

    it('access exactly on the first day of the candidate month is at opening', () => {
      const input = { ...handBase, accessMonthIndexByPerson: [-1] }
      compareAnalytical(input, makeDates({ ...input, accessMonthIndexByPerson: [0] }, '01'))
    })

    it('counts elapsed months from a mid-month as-of date', () => {
      const input = { ...handBase, monthsFromAsOfToCandidate: 12, inflation: 0.03 }
      const start = '2026-08-15'
      compareAnalytical(input, makeDates(input, '15', start), start)
    })
  })

  describe('authoritative month by month', () => {
    for (const [name, input] of handCases) {
      // Above-inflation or dated hand returns are supplied as already-after-tax
      // rates to the analytical helper. The authoritative fixtures use normal inputs.
      if (typeof input.annualReturn === 'number' && input.annualReturn <= input.inflation) {
        const retirementInput = { ...input, annualReturn: input.annualReturn }
        it(name, () => {
          const reference = preSuperBridgeReference(retirementInput)
          expect(reference.allMonthsFunded).toBe(true)
          compareRetirement(retirementInput, reference)
        })
      }
    }

    const generated = generateRetirementCases().map((input, index) => ({
      input, number: index + 1, reference: preSuperBridgeReference(input),
    }))
    const funded = generated.filter(({ reference }) => reference.allMonthsFunded)
    it('has at least 50 funded generated bridges', () => {
      expect(funded.length).toBeGreaterThanOrEqual(50)
    })
    for (const { input, reference, number } of funded) {
      it(`matches monthly closings and first-access residual for seed ${seed + 1}, case ${number}`, () =>
        compareRetirement(input, reference),
      )
    }

    it('captures first-day access before the opening mortgage payoff', () => {
      const input = { ...handBase, accessMonthIndexByPerson: [-1], remainingPayoff: 1_000 }
      const dates = makeDates({ ...input, accessMonthIndexByPerson: [0] }, '01')
      compareRetirement(input, preSuperBridgeReference(input), dates)
    })

    it('includes the February return when a leap-day birthday reaches access on 28 February', () => {
      // The preservation-age anniversary falls in 2100, a non-leap century year.
      const input = { ...handBase, accessMonthIndexByPerson: [6], annualReturn: 0.02, inflation: 0.03 }
      const start = '2099-08-01'
      compareRetirement(input, preSuperBridgeReference(input), makeDates(input, '28', start), ['2040-02-29'], start)
    })
  })
})
