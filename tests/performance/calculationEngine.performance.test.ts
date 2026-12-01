import { performance } from 'node:perf_hooks'
import { serialize } from 'node:v8'

import { describe, expect, it } from 'vitest'

import { calculateFirePlan } from '../../src/model/calculateFirePlan'
import { buildWorkingAccumulationPath } from '../../src/model/accumulate'
import { solveAuthoritativeCapitalRequirement } from '../../src/model/authoritativeCapitalRequirement'
import { toRetirementOpeningState } from '../../src/model/candidateFireSearch'
import { addCalendarMonths, compareISODates, getMonthTargetAgeReached, getProjectionStartMonth } from '../../src/model/dates'
import { createProjectedAustralianRuleRepository } from '../../src/rules/continuation'
import type { FireInputs, MortgageInput, PersonInputs } from '../../src/types/inputs'
import { exampleInputs } from '../../src/features/calculator/exampleInputs'

interface PerformanceDiagnostics {
  workingAccumulationPathBuilds: number
  totalCandidateMonthsExamined: number
  candidatesRejectedByPreSuperTest: number
  postAccessFeasibilitySimulationsExecuted: number
  fullProgressiveCandidateSimulationsExecuted: number
  safeStructuralRejections: number
  signedGapSolverCalls: number
  signedGapSolverIterations: number
  reserveAwareCandidateMonthsExamined?: string[]
  authoritativeCapitalSolverCalls: number
  authoritativeCapitalSolverIterations: number
  authoritativeCapitalSolverSimulations: number
  capitalRequirementAtFireSimulations: number
  fireNumberTodaySimulations: number
  sorRuns: number
  totalRetirementSimulations: number
}

interface SearchDiagnostics {
  candidateMonthsExamined: string[]
}

function person(
  id: string,
  dateOfBirth: string,
  superBalance = 0,
): PersonInputs {
  return {
    id,
    dateOfBirth,
    superBalance,
    annualSalaryExcludingSuper: 0,
    annualBonus: 0,
    annualSalarySacrifice: 0,
    annualTaxDeductions: 0,
    bonusQualifiesForSuper: false,
  }
}

function inputs(
  people: PersonInputs[],
  targetAge: number,
): FireInputs {
  return {
    asOfDate: '2026-08-01',
    household: {
      relationshipStatus: people.length === 1 ? 'single' : 'couple',
      homeownership: 'homeowner',
      assumeAgePensionResidenceEligible: false,
    },
    assumptions: {
      inflation: 0.025,
      nonSuperNominalReturnAfterFeesBeforeTax: 0.05,
      superNominalReturnAfterFeesBeforeTax: 0.06,
      incomeReturnShare: 0,
      frankingCreditRate: 0,
      targetAge,
      targetEndingBalanceReal: 0,
      retirementCashReserveMonths: 0,
      additionalWorkAfterFireMonths: 0,
    },
    people,
    nonSuper: {
      balance: 0,
      ownershipShareByPerson: Object.fromEntries(people.map((person) => [person.id, 1 / people.length])),
      futureAdditionsOwnershipShareByPerson: Object.fromEntries(people.map((person) => [person.id, 1 / people.length])),
    },
    expenses: [],
    debts: [],
  }
}

function mortgage(): MortgageInput {
  return {
    id: 'mortgage',
    name: 'Synthetic long-running mortgage',
    type: 'mortgage',
    currentPrincipalBalance: 100_000,
    scheduledMonthlyRepaymentExcludingFees: 1_000,
    annualInterestRate: 0.05,
    annualFees: 120,
    repaymentType: 'principalAndInterest',
    currentOffsetBalance: 10_000,
    minimumRingfencedOffsetBalance: 10_000,
    prioritiseOffsetDuringAccumulation: false,
    mortgageAtRetirement: 'continue_repayments',
  }
}

interface PerformanceScenario {
  name: string
  inputs: FireInputs
  expectedAgePension?: boolean
  expectedFireOutcome?: 'fire' | 'no-fire'
  expectedWarning?: string
  expectedProjectionMonths?: number
}

function scenarios(): PerformanceScenario[] {
  const single = inputs([person('single', '1966-11-15', 20_000)], 61)
  single.people[0]!.annualSalaryExcludingSuper = 60_000
  single.expenses = [
    { id: 'living', name: 'Living', annualAmount: 24_000 },
  ]

  const couple = inputs(
    [
      person('a', '1959-03-15', 150_000),
      person('b', '1960-07-20', 120_000),
    ],
    70,
  )
  couple.nonSuper.balance = 300_000
  couple.expenses = [
    { id: 'living', name: 'Living', annualAmount: 36_000 },
  ]

  const staggered = inputs(
    [
      person('older', '1966-08-15', 100_000),
      person('younger', '1969-08-15', 180_000),
    ],
    61,
  )
  staggered.nonSuper.balance = 120_000
  staggered.expenses = [
    { id: 'living', name: 'Living', annualAmount: 30_000 },
  ]

  const mortgaged = inputs([person('single', '1960-01-15', 80_000)], 70)
  mortgaged.nonSuper.balance = 350_000
  mortgaged.expenses = [
    { id: 'living', name: 'Living', annualAmount: 24_000 },
  ]
  mortgaged.debts = [mortgage()]

  const longHorizon = inputs(
    [person('single', '1990-01-15', 100_000)],
    100,
  )
  longHorizon.nonSuper.balance = 500_000

  const longHorizonCoupleOffset = structuredClone(exampleInputs)
  for (const person of longHorizonCoupleOffset.people) person.dateOfBirth = '2008-01-01'
  longHorizonCoupleOffset.assumptions.targetAge = 100
  longHorizonCoupleOffset.assumptions.additionalWorkAfterFireMonths = 12
  longHorizonCoupleOffset.assumptions.retirementCashReserveMonths = 6
  longHorizonCoupleOffset.nonSuper.balance = 3_000_000
  const offsetDebt = longHorizonCoupleOffset.debts[0]!
  offsetDebt.currentOffsetBalance = 60_000
  offsetDebt.annualFees = 240
  offsetDebt.prioritiseOffsetDuringAccumulation = true

  // The input validator makes prioritised offset and FIRE debt recycling mutually exclusive.
  const longHorizonCoupleRecycling = structuredClone(longHorizonCoupleOffset)
  const recyclingDebt = longHorizonCoupleRecycling.debts[0]!
  recyclingDebt.prioritiseOffsetDuringAccumulation = false
  recyclingDebt.debtRecycling = {
    enabled: true,
    currentDeductibleDebt: 100_000,
    currentDebtRecycledInvestmentsBalance: 100_000,
    ownershipShareByPerson: { you: 0.5, partner: 0.5 },
  }

  const payoffMortgage = inputs([person('single', '1960-01-15', 80_000)], 70)
  payoffMortgage.nonSuper.balance = 350_000
  payoffMortgage.expenses = [
    { id: 'living', name: 'Living', annualAmount: 24_000 },
  ]
  const payoffDebt = mortgage()
  payoffDebt.mortgageAtRetirement = 'pay_off'
  payoffDebt.prioritiseOffsetDuringAccumulation = true
  payoffDebt.currentOffsetBalance = 40_000
  payoffDebt.minimumRingfencedOffsetBalance = 15_000
  payoffMortgage.debts = [payoffDebt]

  const pensionRelevant = inputs([person('single', '1950-01-15')], 90)
  pensionRelevant.household.assumeAgePensionResidenceEligible = true
  pensionRelevant.nonSuper.balance = 100_000
  pensionRelevant.expenses = [
    { id: 'living', name: 'Living', annualAmount: 30_000 },
  ]

  const division296 = inputs([person('single', '1960-01-15', 3_200_000)], 80)
  division296.expenses = [
    { id: 'living', name: 'Living', annualAmount: 60_000 },
  ]

  const noFire = inputs([person('single', '1960-01-15')], 70)
  noFire.expenses = [
    { id: 'living', name: 'Living', annualAmount: 120_000 },
  ]

  const lateFire = inputs([person('single', '1960-01-15')], 70)
  lateFire.people[0]!.annualSalaryExcludingSuper = 60_000
  lateFire.expenses = [
    { id: 'living', name: 'Living', annualAmount: 24_000 },
  ]

  const reserve = structuredClone(single)
  reserve.assumptions.retirementCashReserveMonths = 2

  return [
    { name: 'representative single', inputs: single },
    { name: 'representative couple', inputs: couple },
    { name: 'staggered couple access', inputs: staggered },
    { name: 'mortgage into retirement', inputs: mortgaged },
    { name: 'pay-off mortgage with excess offset', inputs: payoffMortgage },
    { name: 'Age Pension relevant', inputs: pensionRelevant, expectedAgePension: true },
    { name: 'Division 296 warning', inputs: division296, expectedWarning: 'DIV296_NOT_MODELLED' },
    { name: 'long horizon to age 100', inputs: longHorizon },
    {
      name: 'long-horizon couple with prioritised offset',
      inputs: longHorizonCoupleOffset,
      expectedFireOutcome: 'fire',
      expectedProjectionMonths: 978,
    },
    {
      name: 'long-horizon couple with debt recycling',
      inputs: longHorizonCoupleRecycling,
      expectedFireOutcome: 'fire',
      expectedProjectionMonths: 978,
    },
    { name: 'no FIRE', inputs: noFire, expectedFireOutcome: 'no-fire' },
    { name: 'late FIRE', inputs: lateFire, expectedFireOutcome: 'fire' },
    { name: 'retirement reserve', inputs: reserve, expectedFireOutcome: 'fire' },
  ]
}

// The age-100 couple with debt recycling measured 3,597,142 bytes.
// With 1.5× headroom rounded up to 0.25 MB, the budget would be 5.5 MB. MODEL §24 caps it at 4 MB.
const resultSizeBudgetBytes = 4_000_000

describe('section 24 calculation-engine performance structure', () => {
  it('records representative benchmarks without hardware-sensitive limits', () => {
    const benchmarkRows: Array<Record<string, string | number | null>> = []

    for (const scenario of scenarios()) {
      const started = performance.now()
      const result = calculateFirePlan(scenario.inputs)
      const runtimeMs = performance.now() - started
      const resultSizeBytes = serialize(result).byteLength
      const performanceDiagnostics = result.assumptionsSummary
        .performanceDiagnostics as PerformanceDiagnostics
      const searchDiagnostics = result.assumptionsSummary
        .searchDiagnostics as SearchDiagnostics
      const projectionStartDate = getProjectionStartMonth(scenario.inputs.asOfDate)
      const youngest = [...scenario.inputs.people].sort((left, right) =>
        compareISODates(right.dateOfBirth, left.dateOfBirth),
      )[0]!
      const projectionEndDate = getMonthTargetAgeReached(
        youngest.dateOfBirth,
        scenario.inputs.assumptions.targetAge,
      )
      const rules = createProjectedAustralianRuleRepository(
        scenario.inputs.assumptions.inflation,
      )
      const path = buildWorkingAccumulationPath({
        inputs: scenario.inputs,
        projectionStartDate,
        projectionEndDate,
        rules,
      })
      const solveDate = result.fireDate ?? projectionStartDate
      const candidate = path.months.find(({ month }) => month === solveDate)!
      const capitalSolveStarted = performance.now()
      const capitalSolve = solveAuthoritativeCapitalRequirement({
        inputs: scenario.inputs,
        retirementStartDate: solveDate,
        projectionEndDate,
        retirementStartingState: toRetirementOpeningState(candidate),
        rules,
      })
      const capitalSolveRuntimeMs = performance.now() - capitalSolveStarted

      benchmarkRows.push({
        scenario: scenario.name,
        runtimeMs: Number(runtimeMs.toFixed(3)),
        resultSizeBytes,
        projectionMonths: result.projection.length,
        people: result.projection[0]!.people.length,
        fireDate: result.fireDate,
        candidateMonthsExamined:
          performanceDiagnostics.totalCandidateMonthsExamined,
        preSuperRejections:
          performanceDiagnostics.candidatesRejectedByPreSuperTest,
        postAccessSimulations:
          performanceDiagnostics.postAccessFeasibilitySimulationsExecuted,
        fullProgressiveSimulations:
          performanceDiagnostics.fullProgressiveCandidateSimulationsExecuted,
        safeFilterRejections: performanceDiagnostics.safeStructuralRejections,
        signedGapSolverCalls: performanceDiagnostics.signedGapSolverCalls,
        signedGapSolverIterations:
          performanceDiagnostics.signedGapSolverIterations,
        capitalSolverCalls:
          performanceDiagnostics.authoritativeCapitalSolverCalls,
        capitalSolverIterations:
          performanceDiagnostics.authoritativeCapitalSolverIterations,
        capitalSolverSimulations:
          performanceDiagnostics.authoritativeCapitalSolverSimulations,
        sorRuns: performanceDiagnostics.sorRuns,
        measuredCapitalSolveRuntimeMs: Number(capitalSolveRuntimeMs.toFixed(3)),
        measuredCapitalSolveIterations: capitalSolve.iterations,
      })

      expect(Number.isFinite(runtimeMs)).toBe(true)
      expect(Number.isFinite(capitalSolveRuntimeMs)).toBe(true)
      expect(runtimeMs).toBeGreaterThanOrEqual(0)
      expect(performanceDiagnostics.workingAccumulationPathBuilds).toBe(1)
      expect(performanceDiagnostics.sorRuns).toBe(result.sequenceOfReturns?.scenarios.length ?? 0)
      if (scenario.expectedAgePension) {
        expect(result.projection.some(({ agePensionReal }) => agePensionReal > 0)).toBe(true)
      }
      if (scenario.expectedWarning !== undefined) {
        expect(result.warnings.some(({ code }) => code === scenario.expectedWarning)).toBe(true)
      }
      if (scenario.expectedFireOutcome === 'fire') {
        expect(result.fireDate).not.toBeNull()
      } else if (scenario.expectedFireOutcome === 'no-fire') {
        expect(result.fireDate).toBeNull()
        expect(performanceDiagnostics.sorRuns).toBe(0)
      }
      if (scenario.expectedProjectionMonths !== undefined) {
        expect(result.projection).toHaveLength(scenario.expectedProjectionMonths)
        expect(result.projection[0]!.people).toHaveLength(2)
        expect(result.projection.some(({ ledger }) => (ledger.retirementCashReserve.flowsNominal.carved ?? 0) > 0)).toBe(true)
        expect(result.projection.some(({ hasRetired, debtRepaymentsReal }) => hasRetired && debtRepaymentsReal > 0)).toBe(true)
        if (scenario.inputs.debts[0]!.debtRecycling?.enabled) {
          expect(result.projection.some(({ ledger }) => (ledger.deductibleDebt.flowsNominal.recycled ?? 0) > 0)).toBe(true)
          expect(result.projection.some(({ hasRetired, ledger }) =>
            hasRetired && (ledger.deductibleDebt.flowsNominal.reclassified ?? 0) < 0)).toBe(true)
        } else {
          expect(result.projection.some(({ ledger }) => (ledger.mortgageExcessOffset.flowsNominal.surplusRetained ?? 0) > 0)).toBe(true)
          expect(result.projection.some(({ hasRetired, ledger }) =>
            hasRetired && (ledger.mortgageExcessOffset.flowsNominal.released ?? 0) < 0)).toBe(true)
        }
      }
      const reserveAwareCandidates =
        performanceDiagnostics.reserveAwareCandidateMonthsExamined?.length ?? 0
      expect(performanceDiagnostics.totalCandidateMonthsExamined).toBe(
        searchDiagnostics.candidateMonthsExamined.length + reserveAwareCandidates,
      )
      // Final FIRE candidates with a reserve can run a second, core simulation.
      const maxCoreRetests = scenario.inputs.assumptions.retirementCashReserveMonths > 0
        ? reserveAwareCandidates
        : 0
      expect(
        performanceDiagnostics.fullProgressiveCandidateSimulationsExecuted,
      ).toBeLessThanOrEqual(
        performanceDiagnostics.totalCandidateMonthsExamined + maxCoreRetests,
      )
      if (scenario.name === 'retirement reserve') {
        expect(performanceDiagnostics.postAccessFeasibilitySimulationsExecuted).toBe(7)
        expect(performanceDiagnostics.fullProgressiveCandidateSimulationsExecuted).toBe(7)
      }
      expect(performanceDiagnostics.candidatesRejectedByPreSuperTest).toBe(0)
      expect(performanceDiagnostics.safeStructuralRejections).toBe(0)
      expect(performanceDiagnostics.signedGapSolverCalls).toBeLessThanOrEqual(1)
      expect(performanceDiagnostics.signedGapSolverIterations).toBeLessThanOrEqual(
        100,
      )
      expect(performanceDiagnostics.authoritativeCapitalSolverCalls).toBe(
        result.fireDate === null || result.fireDate === result.projectionStartDate
          ? 1
          : 2,
      )
      expect(performanceDiagnostics.authoritativeCapitalSolverIterations)
        .toBeLessThanOrEqual(200)
      expect(performanceDiagnostics.authoritativeCapitalSolverSimulations)
        .toBeGreaterThanOrEqual(0)
      if (performanceDiagnostics.totalCandidateMonthsExamined > 2) {
        expect(performanceDiagnostics.authoritativeCapitalSolverCalls).toBeLessThan(
          performanceDiagnostics.totalCandidateMonthsExamined,
        )
      }

      for (
        let index = 1;
        index < searchDiagnostics.candidateMonthsExamined.length;
        index += 1
      ) {
        expect(searchDiagnostics.candidateMonthsExamined[index]).toBe(
          addCalendarMonths(
            searchDiagnostics.candidateMonthsExamined[index - 1]!,
            1,
          ),
        )
      }

      if (performanceDiagnostics.totalCandidateMonthsExamined > 1) {
        expect(performanceDiagnostics.signedGapSolverCalls).toBeLessThan(
          performanceDiagnostics.totalCandidateMonthsExamined,
        )
      }
    }

    // Intentional benchmark output: informational only, with no brittle limit.
    console.table(benchmarkRows)

    for (const row of benchmarkRows) {
      expect(row.resultSizeBytes, String(row.scenario)).toBeLessThan(resultSizeBudgetBytes)
    }
    expect(benchmarkRows.every(({ preSuperRejections }) => preSuperRejections === 0)).toBe(true)
  }, 30_000)

  it('records the production-scale default FIRE workload without a hardware timing limit', () => {
    const started = performance.now()
    const result = calculateFirePlan(structuredClone(exampleInputs))
    const runtimeMs = performance.now() - started
    const resultSizeBytes = serialize(result).byteLength
    const diagnostics = result.assumptionsSummary
      .performanceDiagnostics as PerformanceDiagnostics
    console.table([{
      scenario: 'production default',
      resultSizeBytes,
      projectionMonths: result.projection.length,
      people: result.projection[0]!.people.length,
      runtimeMs: Number(runtimeMs.toFixed(3)),
      candidateRetirementSimulations:
        diagnostics.fullProgressiveCandidateSimulationsExecuted,
      capitalRequirementAtFireSimulations:
        diagnostics.capitalRequirementAtFireSimulations,
      fireNumberTodaySimulations:
        diagnostics.fireNumberTodaySimulations,
      sorRuns: diagnostics.sorRuns,
      totalRetirementSimulations: diagnostics.totalRetirementSimulations,
    }])

    expect(resultSizeBytes).toBeLessThan(resultSizeBudgetBytes)
    expect(Number.isFinite(runtimeMs)).toBe(true)
    expect(diagnostics.totalCandidateMonthsExamined).toBeGreaterThan(0)
    expect(diagnostics.authoritativeCapitalSolverCalls).toBe(2)
    expect(diagnostics.sorRuns).toBe(result.sequenceOfReturns?.scenarios.length ?? 0)
    expect({
      candidateRetirementSimulations:
        diagnostics.fullProgressiveCandidateSimulationsExecuted,
      capitalRequirementAtFireSimulations:
        diagnostics.capitalRequirementAtFireSimulations,
      fireNumberTodaySimulations:
        diagnostics.fireNumberTodaySimulations,
      sorRuns: diagnostics.sorRuns,
      totalRetirementSimulations: diagnostics.totalRetirementSimulations,
    }).toEqual({
      candidateRetirementSimulations: 75,
      capitalRequirementAtFireSimulations: 22,
      fireNumberTodaySimulations: 24,
      sorRuns: 4,
      totalRetirementSimulations: 127,
    })
  }, 30_000)
})
