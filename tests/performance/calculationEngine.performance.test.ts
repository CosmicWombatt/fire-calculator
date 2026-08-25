import { performance } from 'node:perf_hooks'

import { describe, expect, it } from 'vitest'

import { calculateFirePlan } from '../../src/model/calculateFirePlan'
import { addCalendarMonths } from '../../src/model/dates'
import type { FireInputs, MortgageInput, PersonInputs } from '../../src/types/inputs'

interface PerformanceDiagnostics {
  workingAccumulationPathBuilds: number
  totalCandidateMonthsExamined: number
  candidatesRejectedByPreSuperTest: number
  postAccessFeasibilitySimulationsExecuted: number
  signedGapSolverCalls: number
  signedGapSolverIterations: number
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
      additionalWorkAfterFireMonths: 0,
    },
    people,
    nonSuper: { balance: 0, ownershipShareByPerson: Object.fromEntries(people.map((person) => [person.id, 1 / people.length])) },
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
    mortgageAtRetirement: 'continue_repayments',
  }
}

interface PerformanceScenario {
  name: string
  inputs: FireInputs
  expectedAgePension?: boolean
  expectedWarning?: string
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

  const payoffMortgage = inputs([person('single', '1960-01-15', 80_000)], 70)
  payoffMortgage.nonSuper.balance = 350_000
  payoffMortgage.expenses = [
    { id: 'living', name: 'Living', annualAmount: 24_000 },
  ]
  const payoffDebt = mortgage()
  payoffDebt.mortgageAtRetirement = 'pay_off'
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

  return [
    { name: 'representative single', inputs: single },
    { name: 'representative couple', inputs: couple },
    { name: 'staggered couple access', inputs: staggered },
    { name: 'mortgage into retirement', inputs: mortgaged },
    { name: 'pay-off mortgage with excess offset', inputs: payoffMortgage },
    { name: 'Age Pension relevant', inputs: pensionRelevant, expectedAgePension: true },
    { name: 'Division 296 warning', inputs: division296, expectedWarning: 'DIV296_NOT_MODELLED' },
    { name: 'long horizon to age 100', inputs: longHorizon },
  ]
}

describe('section 24 calculation-engine performance structure', () => {
  it('records representative benchmarks without hardware-sensitive limits', () => {
    const benchmarkRows: Array<Record<string, string | number | null>> = []

    for (const scenario of scenarios()) {
      const started = performance.now()
      const result = calculateFirePlan(scenario.inputs)
      const runtimeMs = performance.now() - started
      const performanceDiagnostics = result.assumptionsSummary
        .performanceDiagnostics as PerformanceDiagnostics
      const searchDiagnostics = result.assumptionsSummary
        .searchDiagnostics as SearchDiagnostics

      benchmarkRows.push({
        scenario: scenario.name,
        runtimeMs: Number(runtimeMs.toFixed(3)),
        fireDate: result.fireDate,
        candidateMonthsExamined:
          performanceDiagnostics.totalCandidateMonthsExamined,
        preSuperRejections:
          performanceDiagnostics.candidatesRejectedByPreSuperTest,
        postAccessSimulations:
          performanceDiagnostics.postAccessFeasibilitySimulationsExecuted,
        signedGapSolverCalls: performanceDiagnostics.signedGapSolverCalls,
        signedGapSolverIterations:
          performanceDiagnostics.signedGapSolverIterations,
      })

      expect(Number.isFinite(runtimeMs)).toBe(true)
      expect(runtimeMs).toBeGreaterThanOrEqual(0)
      expect(performanceDiagnostics.workingAccumulationPathBuilds).toBe(1)
      if (scenario.expectedAgePension) {
        expect(result.projection.some(({ agePensionReal }) => agePensionReal > 0)).toBe(true)
      }
      if (scenario.expectedWarning !== undefined) {
        expect(result.warnings.some(({ code }) => code === scenario.expectedWarning)).toBe(true)
      }
      expect(performanceDiagnostics.totalCandidateMonthsExamined).toBe(
        searchDiagnostics.candidateMonthsExamined.length,
      )
      expect(
        performanceDiagnostics.postAccessFeasibilitySimulationsExecuted,
      ).toBeLessThanOrEqual(
        performanceDiagnostics.totalCandidateMonthsExamined -
          performanceDiagnostics.candidatesRejectedByPreSuperTest,
      )
      expect(performanceDiagnostics.signedGapSolverCalls).toBe(
        result.fireDate === null ? 1 : result.financialIndependenceDate === result.projectionStartDate ? 1 : 2,
      )
      expect(performanceDiagnostics.signedGapSolverIterations).toBeLessThanOrEqual(
        100,
      )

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

    expect(
      benchmarkRows.some(
        ({ preSuperRejections }) => Number(preSuperRejections) > 0,
      ),
    ).toBe(true)
  })
})
