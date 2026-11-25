import { describe, expect, it, vi } from 'vitest'

import { calculateFirePlan, type FireInputs, type FireResult, type ISODate } from '../../src/engine'
import { buildWorkingAccumulationPath } from '../../src/model/accumulate'
import { calculateFirePlan as calculateFirePlanWithOptions } from '../../src/model/calculateFirePlan'
import {
  searchEarliestFireDate,
  toRetirementOpeningState,
  type CandidateFireSearchDiagnostics,
} from '../../src/model/candidateFireSearch'
import { compareISODates, getMonthTargetAgeReached, getProjectionStartMonth } from '../../src/model/dates'
import * as retirementSimulation from '../../src/model/retirementSimulation'
import { createProjectedAustralianRuleRepository } from '../../src/rules/continuation'
import { exhaustiveCandidateFireSearch } from '../helpers/exhaustiveCandidateFireSearch'

const asOfDate = '2026-08-01'
const monthsThroughJanuary = [
  asOfDate, '2026-09-01', '2026-10-01', '2026-11-01', '2026-12-01', '2027-01-01',
] as const
const monthsThroughMay = [
  ...monthsThroughJanuary, '2027-02-01', '2027-03-01', '2027-04-01', '2027-05-01',
] as const

function inputs({
  dateOfBirth = '1967-08-01', targetAge = 61, salary = 0, superBalance = 0, balance, annualLivingExpenses,
}: {
  dateOfBirth?: ISODate
  targetAge?: number
  salary?: number
  superBalance?: number
  balance: number
  annualLivingExpenses: number
}): FireInputs {
  return {
    asOfDate,
    household: {
      relationshipStatus: 'single',
      homeownership: 'homeowner',
      assumeAgePensionResidenceEligible: false,
    },
    assumptions: {
      inflation: 0,
      nonSuperNominalReturnAfterFeesBeforeTax: 0,
      superNominalReturnAfterFeesBeforeTax: 0,
      incomeReturnShare: 0,
      frankingCreditRate: 0,
      targetAge,
      targetEndingBalanceReal: 0,
      retirementCashReserveMonths: 0,
      additionalWorkAfterFireMonths: 0,
    },
    people: [{
      id: 'p',
      dateOfBirth,
      annualSalaryExcludingSuper: salary,
      superBalance,
      annualBonus: 0,
      annualSalarySacrifice: 0,
      annualTaxDeductions: 0,
      bonusQualifiesForSuper: false,
    }],
    nonSuper: {
      balance,
      ownershipShareByPerson: { p: 1 },
      futureAdditionsOwnershipShareByPerson: { p: 1 },
    },
    expenses: [{ id: 'living', name: 'Living', annualAmount: annualLivingExpenses }],
    debts: [],
  }
}

function salariedHousehold(): FireInputs {
  return inputs({ salary: 60_000, balance: 10_000, annualLivingExpenses: 24_000 })
}

function buildSearchInput(inputs: FireInputs) {
  const rules = createProjectedAustralianRuleRepository(inputs.assumptions.inflation)
  const projectionStartDate = getProjectionStartMonth(inputs.asOfDate)
  const youngestPerson = [...inputs.people].sort((a, b) => compareISODates(b.dateOfBirth, a.dateOfBirth))[0]!
  const projectionEndDate = getMonthTargetAgeReached(youngestPerson.dateOfBirth, inputs.assumptions.targetAge)
  const accumulationPath = buildWorkingAccumulationPath({
    inputs, projectionStartDate, projectionEndDate, rules,
  })
  return { inputs, accumulationPath, projectionEndDate, rules }
}

function observePlan(calculate: () => FireResult) {
  const simulate = vi.spyOn(retirementSimulation, 'simulateRetirement')
  try {
    const result = calculate()
    const diagnostics = (result.assumptionsSummary as {
      searchDiagnostics: CandidateFireSearchDiagnostics
    }).searchDiagnostics
    const calls = simulate.mock.calls.map(([options], index) => {
      const run = simulate.mock.results[index]!
      expect(run.type, options.retirementStartDate).toBe('return')
      return { options, simulation: run.value as retirementSimulation.RetirementSimulationResult }
    })
    return { result, diagnostics, calls }
  } finally {
    simulate.mockRestore()
  }
}

function expectCoreSearch(plan: ReturnType<typeof observePlan>, expectedMonths: readonly ISODate[]) {
  expect(plan.diagnostics.candidateMonthsExamined).toEqual(expectedMonths)
  // The core search runs before any validation or capital solver simulations.
  const coreCalls = plan.calls.slice(0, expectedMonths.length)
  expect(coreCalls.map(({ options }) => options.retirementStartDate)).toEqual(expectedMonths)
  for (const { options } of coreCalls) {
    expect(options.nonSuperTaxation, options.retirementStartDate).toBe('person_progressive_ytd')
    expect(options.requireFullRetirementCashReserve, options.retirementStartDate).toBeUndefined()
  }
  return coreCalls
}

describe('MODEL §23.3 search-authority goldens', () => {
  it('23.3.38: Capital above the pre-super estimate still fails the full retirement simulation', () => {
    const household = { balance: 20_000, annualLivingExpenses: 12_000 }
    const contrast = calculateFirePlan(inputs({ ...household, superBalance: 6_000 }))
    expect(contrast.financialIndependenceDate).toBe(asOfDate)
    // Twelve months at $1,000 before super opens on 2027-08-01.
    const preSuperEstimate = 12_000
    expect(contrast.capitalRequirementAtFire?.preSuperLivingCapitalAtFireReal).toBe(preSuperEstimate)

    const plan = observePlan(() => calculateFirePlan(inputs(household)))
    expect(plan.result.projectionEndDate).toBe('2028-08-01')
    const coreCalls = expectCoreSearch(plan, [
      ...monthsThroughMay, '2027-06-01', '2027-07-01', '2027-08-01', '2027-09-01', '2027-10-01',
      '2027-11-01', '2027-12-01', '2028-01-01', '2028-02-01', '2028-03-01', '2028-04-01',
      '2028-05-01', '2028-06-01', '2028-07-01', '2028-08-01',
    ])
    const first = coreCalls[0]!
    expect(first.options.startingState.nonSuperInvestmentsBalanceNominal).toBe(20_000)
    expect(first.options.startingState.nonSuperInvestmentsBalanceNominal).toBeGreaterThan(preSuperEstimate)
    // $20,000 funds twenty months at $1,000.
    expect(first.simulation.firstUnfundedMonth).toBe('2028-04-01')
    for (const { options, simulation } of coreCalls) {
      expect(simulation.feasible, options.retirementStartDate).toBe(false)
    }
    expect(plan.result).toMatchObject({
      financialIndependenceDate: null,
      strategyReadyDate: null,
      fireDate: null,
      capitalRequirementAtFire: null,
    })
    expect(plan.diagnostics.candidatesRejectedByPreSuperTest).toBe(0)
    expect(plan.diagnostics.fullProgressiveCandidateSimulationsExecuted).toBe(25)
  })

  it('23.3.37: The search simulates every candidate even below the pre-super estimate', () => {
    const plan = observePlan(() => calculateFirePlan(salariedHousehold()))
    const coreCalls = expectCoreSearch(plan, monthsThroughMay)
    const first = coreCalls[0]!
    const openingBalance = first.options.startingState.nonSuperInvestmentsBalanceNominal
    expect(openingBalance).toBe(10_000)
    // The twelve pre-super months cost $2,000 each, and $10,000 funds five months.
    expect(openingBalance).toBeLessThan(24_000)
    expect(first.simulation.feasible).toBe(false)
    expect(first.simulation.firstUnfundedMonth).toBe('2027-01-01')
    expect(plan.calls[coreCalls.length]?.options.requireFullRetirementCashReserve).toBe(false)
    expect(plan.diagnostics.fullProgressiveCandidateSimulationsExecuted).toBe(10)
    expect(plan.diagnostics.candidatesRejectedByPreSuperTest).toBe(0)
    expect(plan.diagnostics.safeStructuralRejections).toBe(0)
  })

  it('23.3.39: The first feasible candidate is core FI and passes a fresh rerun', () => {
    const household = salariedHousehold()
    const plan = observePlan(() => calculateFirePlan(household))
    const fireMonth = '2027-05-01'
    expect(plan.result.financialIndependenceDate).toBe(fireMonth)
    const coreCalls = expectCoreSearch(plan, monthsThroughMay)
    expect(coreCalls.at(-2)!.simulation.feasible, '2027-04-01').toBe(false)
    const winner = coreCalls.at(-1)!
    expect(winner.simulation.feasible, fireMonth).toBe(true)

    const searchInput = buildSearchInput(household)
    const reference = exhaustiveCandidateFireSearch(searchInput)
    const production = searchEarliestFireDate(searchInput)
    expect(reference.fireDate).toBe(fireMonth)
    expect(production.fireDate).toBe(fireMonth)
    expect(production.diagnostics.candidateMonthsExamined).toEqual(reference.candidateMonthsExamined)
    expect(reference.candidateMonthsExamined).toEqual(plan.diagnostics.candidateMonthsExamined)

    const rerun = plan.calls[coreCalls.length]!
    expect(rerun.options.retirementStartDate).toBe(fireMonth)
    expect(rerun.options.nonSuperTaxation).toBe('person_progressive_ytd')
    expect(rerun.options.requireFullRetirementCashReserve).toBe(false)
    expect(rerun.options.startingState).toEqual(winner.options.startingState)
    expect(rerun.simulation).not.toBe(winner.simulation)
    expect(rerun.simulation.feasible).toBe(true)
    expect(rerun.simulation.months).toEqual(winner.simulation.months)
    expect(plan.result.validation.authoritativeRetirementSimulationValidated).toBe(true)
  })

  it('23.3.56: Sequential search finds an early feasible month a three-month grid misses', () => {
    const household = inputs({ dateOfBirth: '1980-01-01', targetAge: 50, balance: 0, annualLivingExpenses: 1_200 })
    const searchInput = buildSearchInput(household)
    const { accumulationPath, projectionEndDate, rules } = searchInput
    expect(projectionEndDate).toBe('2030-01-01')
    expect(accumulationPath.months).toHaveLength(42)
    const accumulationPathOverride = {
      ...accumulationPath,
      months: accumulationPath.months.map((month, index) => {
        const openingBalance = index === 5 || index >= 9 ? 100_000 : 0
        return {
          ...month,
          openingNonSuperBalanceNominal: openingBalance,
          openingNonSuperBalanceByPersonNominal: { p: openingBalance },
          openingFireNonSuperState: undefined,
        }
      }),
    }
    const plan = observePlan(() => calculateFirePlanWithOptions(household, { rules, accumulationPathOverride }))
    expect(plan.result.financialIndependenceDate).toBe('2027-01-01')
    expect(plan.result.validation.authoritativeRetirementSimulationValidated).toBe(true)
    const coreCalls = expectCoreSearch(plan, monthsThroughJanuary)
    expect(coreCalls.map(({ simulation }) => simulation.feasible)).toEqual([false, false, false, false, false, true])

    const simulateCandidate = (index: number) => {
      const candidate = accumulationPathOverride.months[index]!
      const { feasible } = retirementSimulation.simulateRetirement({
        inputs: household,
        retirementStartDate: candidate.month,
        projectionEndDate,
        startingState: toRetirementOpeningState(candidate),
        nonSuperTaxation: 'person_progressive_ytd',
        rules,
      })
      return { month: candidate.month, feasible }
    }
    const laterCandidates = [6, 7, 8, 9].map(simulateCandidate)
    expect(laterCandidates).toEqual([
      { month: '2027-02-01', feasible: false },
      { month: '2027-03-01', feasible: false },
      { month: '2027-04-01', feasible: false },
      { month: '2027-05-01', feasible: true },
    ])
    const gridCandidates = [simulateCandidate(0), simulateCandidate(3), laterCandidates[0]!, laterCandidates[3]!]
    const gridWinner = gridCandidates.find(({ feasible }) => feasible)
    expect(gridWinner?.month).toBe('2027-05-01')

    const reference = exhaustiveCandidateFireSearch({
      ...searchInput, accumulationPath: accumulationPathOverride,
    })
    expect(reference.fireDate).toBe('2027-01-01')
    expect(reference.candidateMonthsExamined).toEqual(plan.diagnostics.candidateMonthsExamined)
  })
})
