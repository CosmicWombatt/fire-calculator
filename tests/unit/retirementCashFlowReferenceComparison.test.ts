import { describe, expect, it } from 'vitest'

import { buildWorkingAccumulationPath } from '../../src/model/accumulate'
import { toRetirementOpeningState } from '../../src/model/candidateFireSearch'
import { addCalendarMonths, calendarMonthsBetween, firstDayOfMonth, lastDayOfMonth } from '../../src/model/dates'
import { simulateRetirement, type RetirementSimulationResult } from '../../src/model/retirementSimulation'
import { validateInputs } from '../../src/model/validateInputs'
import type { WithdrawalAccountType } from '../../src/model/withdrawalPolicy'
import { createProjectedAustralianRuleRepository } from '../../src/rules/continuation'
import { medicareRules2026_27 } from '../../src/rules/medicare/2026-27'
import { pensionRules2026_07 } from '../../src/rules/pension/2026-07'
import type { RuleResolution } from '../../src/rules/repository'
import { superRules2026_27 } from '../../src/rules/super/2026-27'
import { residentIncomeTaxRules2026_27 } from '../../src/rules/tax/2026-27'
import { firePlanInputs } from '../helpers/firePlanInputs'
import { rng } from '../helpers/fireScenarioRegistry'
import {
  retirementCashFlowReference,
  superAccessDate,
  type RetirementCashFlowReferenceInput,
  type RetirementCashFlowReferenceResult,
} from '../helpers/retirementCashFlowReference'

const tolerance = 1e-6
const seed = 23_115

type Input = RetirementCashFlowReferenceInput
interface HandCase {
  name: string
  overrides?: Partial<Input>
}

const base: Input = {
  asOfMonth: '2030-01-01',
  fireMonth: '2030-01-01',
  projectionEndMonth: '2030-06-01',
  dateOfBirth: '1980-01-01',
  openingNonSuper: 1_200,
  openingSuper: 0,
  annualLivingExpenseToday: 2_400,
  retirementMultiplier: 1,
  inflation: 0,
  nonSuperNominalReturn: 0,
  superNominalReturn: 0,
  retirementCashReserveMonths: 0,
  targetEndingBalanceReal: 0,
  transferBalanceCapAtCommencement: superRules2026_27.generalTransferBalanceCap.value,
}

const reserveCase = {
  asOfMonth: '2029-01-01',
  projectionEndMonth: '2030-01-01',
  openingNonSuper: 1_000,
  retirementMultiplier: 0.5,
  inflation: 0.1,
  retirementCashReserveMonths: 2,
  targetEndingBalanceReal: 800,
} satisfies Partial<Input>

const midMonthAccess = {
  projectionEndMonth: '2030-05-01',
  dateOfBirth: '1970-03-15',
  openingNonSuper: 400,
  openingSuper: 1_000,
} satisfies Partial<Input>

const cgtCase = {
  projectionEndMonth: '2030-01-01',
  openingNonSuper: 1_000,
  inflation: 0.01,
} satisfies Partial<Input>

function accessBirthdayCase(dateOfBirth: string): Partial<Input> {
  const access = superAccessDate(dateOfBirth)
  const fireMonth = addCalendarMonths(firstDayOfMonth(access), -1)
  return {
    dateOfBirth,
    asOfMonth: fireMonth,
    fireMonth,
    projectionEndMonth: addCalendarMonths(fireMonth, 2),
    openingNonSuper: 200,
    openingSuper: 1_000,
  }
}

// Mirror the reference's hand fixtures and turn its date-only examples into
// two or three retirement months around the dates being checked.
const handCases: HandCase[] = [
  { name: 'exact six-month drawdown' },
  { name: 'shortfall in the final month', overrides: { openingNonSuper: 1_100 } },
  { name: 'inflated reserve and ending target met', overrides: reserveCase },
  { name: 'inflated ending target missed', overrides: { ...reserveCase, targetEndingBalanceReal: 810 } },
  {
    name: 'reserve too large to fund',
    overrides: { ...reserveCase, openingNonSuper: 200 },
  },
  { name: 'mid-month access', overrides: midMonthAccess },
  { name: 'shortfall before mid-month access', overrides: { ...midMonthAccess, openingNonSuper: 300 } },
  {
    name: 'month-start access, cap split and all withdrawal tiers',
    overrides: {
      projectionEndMonth: '2030-04-01',
      dateOfBirth: '1970-02-01',
      openingNonSuper: 200,
      openingSuper: 1_000,
      superNominalReturn: 1.01 ** 12 - 1,
      transferBalanceCapAtCommencement: 500,
    },
  },
  { name: 'preservation-age cohort 58', overrides: accessBirthdayCase('1962-08-01') },
  { name: '29 February birthday in a non-leap access year', overrides: accessBirthdayCase('1964-02-29') },
  { name: '29 February birthday in a leap access year', overrides: accessBirthdayCase('1968-02-29') },
  { name: 'positive CGT drag', overrides: { ...cgtCase, nonSuperNominalReturn: 0.05 } },
  { name: 'zero CGT drag when return equals inflation', overrides: { ...cgtCase, nonSuperNominalReturn: 0.01 } },
  {
    name: 'negative returns for non-super and accumulation super',
    overrides: {
      projectionEndMonth: '2030-01-01',
      openingSuper: 1_000,
      superNominalReturn: -0.12,
      nonSuperNominalReturn: -0.12,
    },
  },
  {
    name: 'preservation age already reached before FIRE',
    overrides: {
      projectionEndMonth: '2030-01-01',
      dateOfBirth: '1968-06-10',
      openingNonSuper: 0,
      openingSuper: 1_000,
      transferBalanceCapAtCommencement: 600,
    },
  },
  {
    name: 'end-of-month commencement with a binding cap',
    overrides: { ...midMonthAccess, projectionEndMonth: '2030-04-01', transferBalanceCapAtCommencement: 300 },
  },
  {
    name: 'fractional escalation over several retirement months',
    overrides: { fireMonth: '2030-04-01', openingNonSuper: 10_000, inflation: 0.1 },
  },
]

function retirementRules(inflation: number) {
  const projected = createProjectedAustralianRuleRepository(inflation)
  // The 0–20 year lead time and older cohorts include months before rule
  // coverage. Hold the first registered values backwards in this fixture
  // only. This is a cash-flow comparison, not a historical rules projection.
  function withEarlierCoverage<T>(resolve: (date: string) => RuleResolution<T>, firstDate: string) {
    return (date: string) => resolve(date < firstDate ? firstDate : date)
  }
  return {
    resolveTax: withEarlierCoverage(projected.resolveTax, residentIncomeTaxRules2026_27.residentRates.metadata.effectiveFrom),
    resolveMedicare: withEarlierCoverage(projected.resolveMedicare, medicareRules2026_27.levyRate.metadata.effectiveFrom),
    resolveSuper: withEarlierCoverage(projected.resolveSuper, superRules2026_27.sgRate.metadata.effectiveFrom),
    resolvePension: withEarlierCoverage(projected.resolvePension, pensionRules2026_07.deemingThresholds.metadata.effectiveFrom),
  }
}

function household(input: Input) {
  const inputs = firePlanInputs()
  inputs.asOfDate = input.asOfMonth
  inputs.people[0].dateOfBirth = input.dateOfBirth
  inputs.people[0].superBalance = input.openingSuper
  inputs.nonSuper.balance = input.openingNonSuper
  Object.assign(inputs.assumptions, {
    inflation: input.inflation,
    nonSuperNominalReturnAfterFeesBeforeTax: input.nonSuperNominalReturn,
    superNominalReturnAfterFeesBeforeTax: input.superNominalReturn,
    targetEndingBalanceReal: input.targetEndingBalanceReal,
    retirementCashReserveMonths: input.retirementCashReserveMonths,
  })
  inputs.expenses = [{
    id: 'living',
    name: 'Living',
    annualAmount: input.annualLivingExpenseToday,
    retirementMultiplier: input.retirementMultiplier,
    // The two later-FIRE fixtures have zero returns and no working income.
    // Start the expense at FIRE to preserve the requested opening balances.
    ...(input.fireMonth === input.asOfMonth ? {} : { startDate: input.fireMonth }),
  }]
  return inputs
}

function project(input: Input, knownRemainingCap: boolean): RetirementSimulationResult {
  const inputs = household(input)
  const rules = retirementRules(input.inflation)
  const working = buildWorkingAccumulationPath({
    inputs,
    projectionStartDate: input.asOfMonth,
    projectionEndDate: input.fireMonth,
    rules,
  })
  const startingState = toRetirementOpeningState(working.months.at(-1)!)
  expect(startingState.nonSuperInvestmentsBalanceNominal).toBe(input.openingNonSuper)
  expect(startingState.people[0].accumulationSuperBalanceNominal).toBe(input.openingSuper)
  if (knownRemainingCap) {
    startingState.people[0].transferBalanceCapBasis = {
      kind: 'known_remaining_cap',
      remainingPersonalTransferBalanceCap: input.transferBalanceCapAtCommencement,
    }
  }
  const engine = simulateRetirement({
    inputs,
    retirementStartDate: input.fireMonth,
    projectionEndDate: input.projectionEndMonth,
    startingState,
    rules,
    requireFullRetirementCashReserve: true,
    nonSuperTaxation: 'person_progressive_ytd',
  })
  // Check the entire engine trace, including months outside comparison.
  expect(engine.months.filter(({ agePensionIncomeNominal }) => agePensionIncomeNominal !== 0)).toEqual([])
  return engine
}

type Value = number | string | boolean | null
interface Difference {
  month: string
  field: string
  engine: Value
  reference: Value
}

function compare(
  input: Input,
  engine: RetirementSimulationResult,
  reference: RetirementCashFlowReferenceResult,
): Map<string, Difference> {
  const differences = new Map<string, Difference>()
  let month = input.fireMonth
  function check(field: string, actual: Value, expected: Value) {
    const equal = typeof actual === 'number' && typeof expected === 'number'
      ? Math.abs(actual - expected) <= tolerance
      : actual === expected
    if (!equal && !differences.has(field)) {
      differences.set(field, { month, field, engine: actual, reference: expected })
    }
  }

  check('targetRetirementCashReserve', engine.targetRetirementCashReserveAtFireNominal, reference.targetRetirementCashReserve)
  check('targetEndingBalanceNominal', engine.targetEndingBalanceNominal, reference.targetEndingBalanceNominal)
  check('reserveFunded', engine.retirementCashReserveFullyFunded, reference.reserveFunded)
  if (!reference.reserveFunded) {
    // Compare the targets above even when the reserve split fails (§14.10).
    check('firstUnfundedMonth', engine.firstUnfundedMonth ?? null, reference.firstUnfundedMonth)
    check('feasible', engine.feasible, reference.feasible)
    return differences
  }

  const superRule = retirementRules(input.inflation).resolveSuper(lastDayOfMonth(input.fireMonth))
  if (superRule.status === 'missing') throw new Error(`Missing fixture super rules for ${input.fireMonth}`)
  const unrestrictedAccessDate = addCalendarMonths(input.dateOfBirth, superRule.value.unrestrictedAccessAge.value * 12)
  if (input.fireMonth < unrestrictedAccessDate) {
    // MODEL §18 and §10.2: first modelled access includes retirement at
    // FIRE. H3 supplies only the §10.1 preservation-age date.
    const accessDate = reference.superAccessDate < input.fireMonth ? input.fireMonth : reference.superAccessDate
    check('superAccessDate', engine.months[0].people[0].exactSuperAccessDate, accessDate)
  }
  // At or above the unrestricted-access age at FIRE, H3 cannot supply an
  // expected accessDate because it does not model that age.

  let comparedMonths = 0
  for (const expected of reference.months) {
    month = expected.month
    const actual = engine.months[comparedMonths]
    const previous = engine.months[comparedMonths - 1]
    comparedMonths += 1
    if (actual === undefined) {
      check('month', null, month)
      break
    }
    const person = actual.people[0]
    const phaseCommencement = !person.retirementPhaseCommencedThisMonth ? null :
      person.superAccessibleAtOpening ? 'start_of_month' : 'end_of_month'
    const withdrawal = (account: WithdrawalAccountType) => actual.withdrawals.find(
      ({ accountType }) => accountType === account,
    )?.amount ?? 0

    check('month', actual.month, expected.month)
    check('monthsFromAsOf', calendarMonthsBetween(input.asOfMonth, actual.month), expected.monthsFromAsOf)
    check('superAccessibleAtEnd', person.superAccessibleForEndOfMonth, expected.superAccessibleAtEnd)
    check('phaseCommencement', phaseCommencement, expected.phaseCommencement)
    check('nonSuper.opening', actual.openingNonSuperBalanceNominal, expected.nonSuper.opening)
    check('nonSuper.return', actual.nonSuperInvestmentReturnNominal, expected.nonSuper.return)
    check('nonSuper.withdrawal', withdrawal('non_super'), expected.nonSuper.withdrawal)
    check('nonSuper.closing', actual.closingNonSuperBalanceNominal, expected.nonSuper.closing)
    check('accumulationSuper.opening', person.openingAccumulationSuperBalanceNominal, expected.accumulationSuper.opening)
    check('accumulationSuper.return', person.accumulationReturnNominal, expected.accumulationSuper.return)
    check('accumulationSuper.withdrawal', withdrawal('accessible_accumulation_super'), expected.accumulationSuper.withdrawal)
    check('accumulationSuper.closing', person.closingAccumulationSuperBalanceNominal, expected.accumulationSuper.closing)
    check('retirementPhaseSuper.opening', person.openingRetirementPhaseSuperBalanceNominal, expected.retirementPhaseSuper.opening)
    check('retirementPhaseSuper.return', person.retirementPhaseReturnNominal, expected.retirementPhaseSuper.return)
    check('retirementPhaseSuper.withdrawal', withdrawal('retirement_phase_super'), expected.retirementPhaseSuper.withdrawal)
    check('retirementPhaseSuper.closing', person.closingRetirementPhaseSuperBalanceNominal, expected.retirementPhaseSuper.closing)
    // The engine's opening reserve field includes the FIRE-month split.
    // The reference opening precedes the split. Check both instants.
    check('retirementCashReserve.opening', previous?.closingRetirementCashReserveNominal ?? 0, expected.retirementCashReserve.opening)
    check('retirementCashReserve.afterOpeningSplit', actual.openingRetirementCashReserveNominal,
      expected.retirementCashReserve.opening + expected.retirementCashReserve.startTransfer)
    // No return field is exposed for the reserve. Reconcile the reported
    // balance and withdrawal after the opening split.
    check('retirementCashReserve.return',
      actual.closingRetirementCashReserveNominal - actual.openingRetirementCashReserveNominal + actual.retirementCashWithdrawalNominal,
      expected.retirementCashReserve.return)
    check('retirementCashReserve.withdrawal', actual.retirementCashWithdrawalNominal, expected.retirementCashReserve.withdrawal)
    check('retirementCashReserve.closing', actual.closingRetirementCashReserveNominal, expected.retirementCashReserve.closing)
    check('livingExpense', actual.livingExpensesNominal, expected.livingExpense)
    check('spendingMet', actual.amountFundedByWithdrawalsNominal, expected.spendingMet)
    check('shortfall', actual.unfundedCashFlowNominal, expected.shortfall)
    check('unfunded', actual.unfundedCashFlowNominal > 0, expected.unfunded)

    if (expected.unfunded) break
  }

  month = reference.firstUnfundedMonth ?? engine.firstUnfundedMonth ?? input.projectionEndMonth
  check('firstUnfundedMonth', engine.firstUnfundedMonth ?? null, reference.firstUnfundedMonth)
  if (reference.reserveFunded) {
    check('allRequiredCashFlowsFunded', engine.allRequiredCashFlowsFunded, reference.firstUnfundedMonth === null)
  }
  if (reference.reserveFunded && reference.firstUnfundedMonth === null) {
    check('lastMonth', engine.months.at(-1)?.month ?? null, reference.months.at(-1)?.month ?? null)
  }
  month = input.projectionEndMonth
  // After an unfunded spending month, subsequent balances are outside the
  // reference contract. The engine exposes the reserve separately (§6).
  if (reference.firstUnfundedMonth === null || reference.firstUnfundedMonth === input.projectionEndMonth) {
    check('endingInvestableAssets', engine.endingInvestableAssetsNominal + engine.endingRetirementCashReserveNominal,
      reference.endingInvestableAssets)
  }
  check('feasible', engine.feasible, reference.feasible)
  return differences
}

function compareCase(name: string, input: Input, knownRemainingCap = false) {
  it(name, () => {
    const differences = compare(input, project(input, knownRemainingCap), retirementCashFlowReference(input))
    expect([...differences.values()]).toEqual([])
  })
}

function generatedCases() {
  const random = rng(seed)
  const between = (low: number, high: number) => low + (high - low) * random()
  const integer = (low: number, high: number) => Math.floor(between(low, high + 1))
  const pad = (value: number) => String(value).padStart(2, '0')

  const ordinary = Array.from({ length: 150 }, (_, index): Input => {
    const dateOfBirth = index % 15 === 0
      ? `${1960 + 4 * integer(0, 3)}-02-29`
      : `${integer(1958, 1975)}-${pad(integer(1, 12))}-${pad(index % 5 === 0 ? 1 : integer(2, 28))}`
    const access = superAccessDate(dateOfBirth)
    const monthsFromAccess = index % 5 === 1 ? integer(1, 60) : -integer(0, 240)
    const fireMonth = addCalendarMonths(firstDayOfMonth(access), monthsFromAccess)
    const inflation = between(0, 0.04)
    const rules = retirementRules(inflation)
    const commencement = fireMonth < access ? access : fireMonth
    const superRule = rules.resolveSuper(commencement)
    const pensionRule = rules.resolvePension(lastDayOfMonth(fireMonth))
    if (superRule.status === 'missing' || pensionRule.status === 'missing') {
      throw new Error(`Missing fixture rules for ${fireMonth} / ${commencement}`)
    }
    return {
      ...base,
      asOfMonth: fireMonth,
      fireMonth,
      projectionEndMonth: firstDayOfMonth(addCalendarMonths(dateOfBirth, (pensionRule.value.agePensionAge.value - 1) * 12)),
      dateOfBirth,
      openingNonSuper: index % 3 === 0 ? between(60_000, 150_000) : between(1_900_000, 3_200_000),
      openingSuper: between(250_000, 3_400_000),
      annualLivingExpenseToday: between(25_000, 60_000),
      retirementMultiplier: between(0.6, 1.2),
      inflation,
      nonSuperNominalReturn: between(-0.03, 0.09),
      superNominalReturn: between(-0.03, 0.09),
      retirementCashReserveMonths: integer(0, 24),
      targetEndingBalanceReal: between(0, 450_000),
      transferBalanceCapAtCommencement: superRule.value.generalTransferBalanceCap.value,
    }
  })

  // Retire around access with enough spending years to exhaust non-super
  // and the deliberately small remaining personal cap inside the horizon.
  const accumulationWithdrawals = Array.from({ length: 20 }, (): Input => {
    const dateOfBirth = `1970-${pad(integer(1, 12))}-${pad(integer(1, 28))}`
    const fireMonth = firstDayOfMonth(superAccessDate(dateOfBirth))
    return {
      ...base,
      dateOfBirth,
      asOfMonth: fireMonth,
      fireMonth,
      projectionEndMonth: firstDayOfMonth(addCalendarMonths(dateOfBirth, 66 * 12)),
      openingNonSuper: between(55_000, 65_000),
      openingSuper: between(900_000, 1_100_000),
      annualLivingExpenseToday: between(60_000, 90_000),
      retirementMultiplier: between(0.8, 1.1),
      inflation: between(0, 0.04),
      nonSuperNominalReturn: between(-0.03, 0.09),
      superNominalReturn: between(-0.03, 0.09),
      retirementCashReserveMonths: integer(0, 3),
      transferBalanceCapAtCommencement: between(90_000, 110_000),
    }
  })

  // Keep the same funded spending paths but require substantially more
  // ending wealth, so infeasibility comes solely from the ending target.
  const endingTargetOnly = accumulationWithdrawals.map((input): Input => ({
    ...input,
    targetEndingBalanceReal: between(4_000_000, 5_000_000),
  }))
  return { ordinary, accumulationWithdrawals, endingTargetOnly }
}

describe('A2-H3 normal retirement cash-flow engine comparison (MODEL §23.4)', () => {
  for (const { name, overrides } of handCases) {
    compareCase(name, { ...base, ...overrides }, overrides?.transferBalanceCapAtCommencement !== undefined)
  }

  it.each([
    [{ retirementCashReserveMonths: -1 }, 'INVALID_RETIREMENT_CASH_RESERVE_MONTHS'],
    [{ retirementMultiplier: -0.1 }, 'NEGATIVE_RETIREMENT_MULTIPLIER'],
  ] as const)('rejects invalid household input %j', (overrides, code) => {
    const input = { ...base, ...overrides }
    expect(() => retirementCashFlowReference(input)).toThrow()
    expect(validateInputs(household(input), retirementRules(input.inflation)).errors.map((error) => error.code)).toContain(code)
  })

  it('rejects a negative known remaining cap when retirement phase commences', () => {
    const input = { ...base, ...midMonthAccess, transferBalanceCapAtCommencement: -1 }
    expect(() => retirementCashFlowReference(input)).toThrow()
    expect(() => project(input, true)).toThrow(/remainingPersonalTransferBalanceCap/)
  })

  const cases = generatedCases()
  describe(`seed ${seed}`, () => {
    for (const [group, inputs] of Object.entries(cases)) {
      describe(group, () => {
        inputs.forEach((input, index) => {
          compareCase(`case ${index + 1}`, input, group !== 'ordinary')
        })
      })
    }
    it('covers at least 40 feasible and 20 infeasible scenarios', () => {
      const inputs = Object.values(cases).flat()
      const feasible = inputs.filter((input) => retirementCashFlowReference(input).feasible).length
      expect(feasible).toBeGreaterThanOrEqual(40)
      expect(inputs.length - feasible).toBeGreaterThanOrEqual(20)
    })
    it('draws accessible accumulation super in at least 10 compared windows', () => {
      const results = cases.accumulationWithdrawals.map((input) => ({
        reference: retirementCashFlowReference(input),
        engine: project(input, true),
      }))
      const referenceCount = results.filter(({ reference }) => reference.months.some((month) =>
        month.month <= (reference.firstUnfundedMonth ?? reference.months.at(-1)!.month) &&
        month.accumulationSuper.withdrawal > 0,
      )).length
      const engineCount = results.filter(({ reference, engine }) => engine.months.some((month) =>
        month.month <= (reference.firstUnfundedMonth ?? engine.projectionEndDate) &&
        month.withdrawals.some(({ accountType, amount }) => accountType === 'accessible_accumulation_super' && amount > 0),
      )).length
      expect(referenceCount).toBeGreaterThanOrEqual(10)
      expect(engineCount).toBeGreaterThanOrEqual(10)
    })
    it('misses only the ending target in at least 10 fully funded scenarios', () => {
      const results = cases.endingTargetOnly.map((input) => ({
        reference: retirementCashFlowReference(input),
        engine: project(input, true),
      }))
      expect(results.filter(({ reference }) =>
        reference.reserveFunded && reference.firstUnfundedMonth === null && !reference.feasible,
      ).length).toBeGreaterThanOrEqual(10)
      expect(results.filter(({ engine }) =>
        engine.retirementCashReserveFullyFunded && engine.allRequiredCashFlowsFunded &&
        engine.firstUnfundedMonth === undefined && !engine.targetEndingBalanceMet && !engine.feasible,
      ).length).toBeGreaterThanOrEqual(10)
    })
  })
})
