import { describe, expect, it } from 'vitest'

import type {
  WorkingAccumulationMonth,
  WorkingAccumulationPath,
} from '../../src/model/accumulate'
import { calculateFirePlan } from '../../src/model/calculateFirePlan'
import { searchEarliestFireDate } from '../../src/model/candidateFireSearch'
import { calculateFireCapitalRequirement } from '../../src/model/fireCapitalRequirement'
import {
  evaluatePostSuperFundingGapCandidate,
  type PostSuperFundingGapInput,
} from '../../src/model/postSuperFundingGap'
import {
  simulateRetirement,
  type RetirementSimulationOptions,
} from '../../src/model/retirementSimulation'
import type {
  FireInputs,
  MortgageInput,
  PersonInputs,
} from '../../src/types/inputs'
import { exhaustiveCandidateFireSearch } from '../helpers/exhaustiveCandidateFireSearch'

function rng(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0
    return state / 2 ** 32
  }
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

function inputs(overrides: Partial<FireInputs> = {}): FireInputs {
  const result: FireInputs = {
    asOfDate: '2026-08-01',
    household: {
      relationshipStatus: 'single',
      homeownership: 'homeowner',
      assumeAgePensionResidenceEligible: false,
    },
    assumptions: {
      inflation: 0.025,
      nonSuperNominalReturnAfterFeesBeforeTax: 0.05,
      superNominalReturnAfterFeesBeforeTax: 0.06,
      incomeReturnShare: 0,
      frankingCreditRate: 0,
      targetAge: 70,
      targetEndingBalanceReal: 0,
      retirementCashReserveMonths: 0,
      additionalWorkAfterFireMonths: 0,
    },
    people: [person('person-a', '1960-01-15')],
    nonSuper: {
      balance: 50_000,
      ownershipShareByPerson: { 'person-a': 1 },
      futureAdditionsOwnershipShareByPerson: { 'person-a': 1 },
    },
    expenses: [],
    debts: [],
    ...overrides,
  }
  if (overrides.people !== undefined && overrides.nonSuper === undefined) {
    result.nonSuper.ownershipShareByPerson = Object.fromEntries(
      result.people.map((person) => [person.id, 1 / result.people.length]),
    )
    result.nonSuper.futureAdditionsOwnershipShareByPerson = { ...result.nonSuper.ownershipShareByPerson }
  }
  return result
}

function mortgage(overrides: Partial<MortgageInput> = {}): MortgageInput {
  return {
    id: 'mortgage',
    name: 'Synthetic mortgage',
    type: 'mortgage',
    currentPrincipalBalance: 1_000,
    scheduledMonthlyRepaymentExcludingFees: 110,
    annualInterestRate: 0.12,
    annualFees: 120,
    repaymentType: 'principalAndInterest',
    currentOffsetBalance: 0,
    minimumRingfencedOffsetBalance: 0,
    prioritiseOffsetDuringAccumulation: overrides.mortgageAtRetirement === 'pay_off',
    mortgageAtRetirement: 'continue_repayments',
    ...overrides,
  }
}

function assertAllNumbersFinite(value: unknown, path = 'result'): void {
  if (typeof value === 'number') {
    expect(Number.isFinite(value), path).toBe(true)
    return
  }
  if (Array.isArray(value)) {
    value.forEach((item, index) =>
      assertAllNumbersFinite(item, `${path}[${index}]`),
    )
    return
  }
  if (value !== null && typeof value === 'object') {
    for (const [key, item] of Object.entries(value)) {
      assertAllNumbersFinite(item, `${path}.${key}`)
    }
  }
}

describe('MODEL.md section 22 engine properties', () => {
  it('returns only finite numeric values for constrained synthetic households', () => {
    const random = rng(22_001)

    for (let index = 0; index < 12; index += 1) {
      const model = inputs()
      model.nonSuper.balance = 20_000 + Math.floor(random() * 180_000)
      model.expenses = [
        {
          id: 'living',
          name: 'Living',
          annualAmount: Math.floor(random() * 24_000),
          inflationMultiplier: random() < 0.25 ? 0 : 1,
        },
      ]
      model.assumptions.inflation = random() * 0.05
      model.assumptions.nonSuperNominalReturnAfterFeesBeforeTax = random() * 0.08
      model.assumptions.superNominalReturnAfterFeesBeforeTax =
        random() * 0.09
      model.people[0]!.superBalance = Math.floor(random() * 200_000)

      assertAllNumbersFinite(calculateFirePlan(model))
    }
  })

  it('keeps mortgage principal non-negative and stops all later debt cash flows', () => {
    const loan = mortgage()
    const modelInputs = inputs({
      debts: [loan],
      nonSuper: {
        balance: 10_000,
        ownershipShareByPerson: { 'person-a': 1 },
        futureAdditionsOwnershipShareByPerson: { 'person-a': 1 },
      },
    })
    const options: RetirementSimulationOptions = {
      inputs: modelInputs,
      retirementStartDate: '2026-08-01',
      projectionEndDate: '2027-08-01',
      startingState: {
        nonSuperInvestmentsBalanceNominal: 10_000,
        people: [
          {
            personId: 'person-a',
            accumulationSuperBalanceNominal: 0,
            retirementPhaseSuperBalanceNominal: 0,
            retirementPhaseCommenced: false,
          },
        ],
        debts: [{ debtId: loan.id, principalBalanceNominal: 1_000 }],
      },
    }

    const months = simulateRetirement(options).months
    expect(
      months.every(({ debts }) =>
        debts.every(({ closingPrincipalBalanceNominal }) =>
          closingPrincipalBalanceNominal >= 0,
        ),
      ),
    ).toBe(true)
    const repaidIndex = months.findIndex(
      ({ debts }) => debts[0]!.closingPrincipalBalanceNominal === 0,
    )
    expect(repaidIndex).toBeGreaterThanOrEqual(0)
    for (const month of months.slice(repaidIndex + 1)) {
      expect(month.debts[0]).toMatchObject({
        interestNominal: 0,
        repaymentExcludingFeesNominal: 0,
        feesNominal: 0,
        endOfMonthCashOutflowNominal: 0,
      })
    }
  })

  it('never exposes or withdraws ring-fenced offset cash', () => {
    const loan = mortgage({ currentOffsetBalance: 400, minimumRingfencedOffsetBalance: 400 })
    const model = inputs({
      debts: [loan],
      nonSuper: {
        balance: 2_000,
        ownershipShareByPerson: { 'person-a': 1 },
        futureAdditionsOwnershipShareByPerson: { 'person-a': 1 },
      },
    })
    const result = calculateFirePlan(model)

    expect(result.accessibleNonSuperAtFireReal).toBe(2_000)
    expect(result.ringfencedOffsetEmergencyCashAtFireReal).toBe(400)
    for (const month of result.projection) {
      expect(month.accessibleInvestableAssetsReal).not.toBe(
        month.nonSuperBalanceReal + month.ringfencedOffsetEmergencyCashReal,
      )
    }
  })

  it('never spends inaccessible super and keeps couple access independent', () => {
    const modelInputs = inputs()
    modelInputs.household.relationshipStatus = 'couple'
    modelInputs.people = [
      person('older', '1966-08-15', 500),
      person('younger', '1969-08-15', 10_000),
    ]
    modelInputs.nonSuper.ownershipShareByPerson = { older: 0.5, younger: 0.5 }
    modelInputs.nonSuper.futureAdditionsOwnershipShareByPerson = { older: 0.5, younger: 0.5 }
    modelInputs.assumptions.targetAge = 61
    modelInputs.nonSuper.balance = 0
    modelInputs.expenses = [
      { id: 'living', name: 'Living', annualAmount: 1_200 },
    ]
    const simulation = simulateRetirement({
      inputs: modelInputs,
      retirementStartDate: '2026-08-01',
      projectionEndDate: '2026-10-01',
      startingState: {
        nonSuperInvestmentsBalanceNominal: 0,
        people: [
          {
            personId: 'older',
            accumulationSuperBalanceNominal: 500,
            retirementPhaseSuperBalanceNominal: 0,
            retirementPhaseCommenced: false,
          },
          {
            personId: 'younger',
            accumulationSuperBalanceNominal: 10_000,
            retirementPhaseSuperBalanceNominal: 0,
            retirementPhaseCommenced: false,
          },
        ],
        debts: [],
      },
    })

    for (const month of simulation.months) {
      expect(month.people.map(({ superAccessibleForEndOfMonth }) =>
        superAccessibleForEndOfMonth,
      )).toEqual([true, false])
      expect(
        month.withdrawals.some(({ personId }) => personId === 'younger'),
      ).toBe(false)
    }
  })

  it('stops super contributions throughout the returned retirement projection', () => {
    const model = inputs()
    model.people[0]!.annualSalaryExcludingSuper = 120_000
    const result = calculateFirePlan(model)

    for (const month of result.projection.filter(({ hasRetired }) => hasRetired)) {
      expect(
        month.people.every(
          ({ grossConcessionalContributionsReal, contributionsTaxReal }) =>
            grossConcessionalContributionsReal === 0 &&
            contributionsTaxReal === 0,
        ),
      ).toBe(true)
    }
  })

  it('does not let a negative post-super gap reduce total FIRE capital', () => {
    const random = rng(22_027)
    for (let index = 0; index < 8; index += 1) {
      const superBalance = 100 + Math.floor(random() * 10_000)
      const modelInputs = inputs()
      modelInputs.expenses = []
      const calculation = calculateFireCapitalRequirement({
        inputs: modelInputs,
        candidateRetirementMonth: '2026-08-01',
        projectionEndDate: '2026-08-01',
        retirementStartingState: {
          nonSuperInvestmentsBalanceNominal: 999_999,
          people: [
            {
              personId: 'person-a',
              accumulationSuperBalanceNominal: superBalance,
              retirementPhaseSuperBalanceNominal: 0,
              retirementPhaseCommenced: false,
            },
          ],
          debts: [],
        },
      })

      expect(calculation.postSuperFundingGapAtFirstAccessNominal).toBeLessThan(0)
      expect(calculation.positivePostSuperGapCapitalAtFireNominal).toBe(0)
      expect(calculation.totalRequiredAccessibleCapitalAtFireNominal).toBe(
        calculation.preSuperLivingCapitalAtFireNominal +
          calculation.preSuperMortgageCapitalAtFireNominal,
      )
    }
  })

  it('keeps financial independence fixed and shifts FIRE for additional work', () => {
    const random = rng(22_034)
    for (let index = 0; index < 6; index += 1) {
      const model = inputs()
      model.nonSuper.balance = 10_000 + Math.floor(random() * 90_000)
      model.people[0]!.annualSalaryExcludingSuper =
        60_000 + Math.floor(random() * 100_000)
      const base = calculateFirePlan(model)
      const additional = structuredClone(model)
      additional.assumptions.additionalWorkAfterFireMonths = 12
      const workedLonger = calculateFirePlan(additional)

      expect(workedLonger.financialIndependenceDate).toBe(base.financialIndependenceDate)
      expect(workedLonger.fireDate).not.toBe(base.fireDate)
    }
  })

  it('is deterministic and ends at the youngest person target-age month', () => {
    const model = inputs()
    model.household.relationshipStatus = 'couple'
    model.people = [
      person('older', '1958-03-20'),
      person('youngest', '1960-11-25'),
    ]
    model.nonSuper.ownershipShareByPerson = { older: 0.5, youngest: 0.5 }
    model.nonSuper.futureAdditionsOwnershipShareByPerson = { older: 0.5, youngest: 0.5 }
    model.assumptions.targetAge = 70

    const first = calculateFirePlan(model)
    const second = calculateFirePlan(structuredClone(model))

    expect(second).toEqual(first)
    expect(first.projectionEndDate).toBe('2030-11-01')
    expect(first.projection.at(-1)!.date).toBe('2030-11-01')
  })

  it('keeps long-projection balances and cash flows finite', () => {
    const model = inputs()
    model.people = [person('person-a', '1990-01-15', 25_000)]
    model.assumptions.targetAge = 100
    model.nonSuper.balance = 100_000
    model.people[0]!.annualSalaryExcludingSuper = 60_000

    const result = calculateFirePlan(model)

    expect(result.projectionEndDate).toBe('2090-01-01')
    expect(result.projection.length).toBeGreaterThan(700)
    assertAllNumbersFinite(result)
  })

  it('matches exhaustive search for generated supported candidate paths', () => {
    const random = rng(22_048)
    for (let scenario = 0; scenario < 6; scenario += 1) {
      const monthlyExpense = 50 + Math.floor(random() * 151)
      const modelInputs = inputs()
      modelInputs.assumptions.inflation = 0
      modelInputs.assumptions.nonSuperNominalReturnAfterFeesBeforeTax = 0
      modelInputs.expenses = [
        {
          id: 'living',
          name: 'Living',
          annualAmount: monthlyExpense * 12,
        },
      ]
      const path = generatedPath([
        Math.floor(random() * monthlyExpense),
        monthlyExpense * 2,
        monthlyExpense * 4,
      ])
      const searchInput = {
        inputs: modelInputs,
        accumulationPath: path,
        projectionEndDate: '2026-10-01',
      }

      expect(searchEarliestFireDate(searchInput).fireDate).toBe(
        exhaustiveCandidateFireSearch(searchInput).fireDate,
      )
    }
  })

  it('keeps feasibility monotonic in added accessible capital', () => {
    const random = rng(22_025)
    for (let scenario = 0; scenario < 6; scenario += 1) {
      const modelInputs = inputs()
      modelInputs.assumptions.inflation = 0
      modelInputs.expenses = [
        {
          id: 'living',
          name: 'Living',
          annualAmount: (100 + Math.floor(random() * 400)) * 12,
        },
      ]
      const postInput: PostSuperFundingGapInput = {
        inputs: modelInputs,
        candidateRetirementMonth: '2026-08-01',
        projectionEndDate: '2026-10-01',
        retirementStartingState: {
          nonSuperInvestmentsBalanceNominal: 0,
          people: [
            {
              personId: 'person-a',
              accumulationSuperBalanceNominal: Math.floor(random() * 1_000),
              retirementPhaseSuperBalanceNominal: 0,
              retirementPhaseCommenced: false,
            },
          ],
          debts: [],
        },
      }
      const candidates = [0, 250, 500, 1_000, 2_000, 5_000]
      const observations = candidates.map(
        (x) => evaluatePostSuperFundingGapCandidate(postInput, x).feasible,
      )
      const firstFeasible = observations.indexOf(true)
      if (firstFeasible >= 0) {
        expect(observations.slice(firstFeasible).every(Boolean)).toBe(true)
      }
    }
  })
})

function generatedPath(balances: readonly number[]): WorkingAccumulationPath {
  const dates = ['2026-08-01', '2026-09-01', '2026-10-01']
  const months = balances.map(
    (balance, index): WorkingAccumulationMonth => ({
      month: dates[index]!,
      transactionDate: `${dates[index]!.slice(0, 8)}28`,
      openingNonSuperBalanceNominal: balance,
      openingNonSuperBalanceByPersonNominal: { 'person-a': balance },
      openingMortgageExcessOffsetNominal: 0,
      nonSuperInvestmentReturnNominal: 0,
      nonSuperInvestmentTaxDragNominal: 0,
      estimatedFutureCgtDragNominal: 0,
      people: [
        {
          id: 'person-a',
          openingSuperBalanceNominal: 0,
          superInvestmentReturnNominal: 0,
          superInvestmentTaxDragNominal: 0,
          monthlyGrossEmploymentCashNominal: 0,
          monthlyEmploymentTaxNominal: 0,
          monthlyMedicareLevyNominal: 0,
          monthlyNetEmploymentCashNominal: 0,
          monthlyGrossConcessionalContributionsNominal: 0,
          annualConcessionalContributionHeadroomNominal: 0,
          monthlyStandardContributionsTaxNominal: 0,
          monthlyNetConcessionalContributionsNominal: 0,
          monthlyDivision293TaxNominal: 0,
          division293PaymentSource: 'cash',
          closingSuperBalanceNominal: 0,
        },
      ],
      debts: [],
      ringfencedOffsetEmergencyCashNominal: 0,
      closingMortgageExcessOffsetNominal: 0,
      householdNetEmploymentCashNominal: 0,
      cashPaidDivision293Nominal: 0,
      nonEmploymentIncomeNominal: 0,
      livingExpensesNominal: 0,
      mortgageCashOutflowNominal: 0,
      workingCashSurplusNominal: 0,
      unfundedWorkingCashFlowNominal: 0,
      closingNonSuperBalanceNominal: balance,
      closingNonSuperBalanceByPersonNominal: { 'person-a': balance },
      warnings: [],
    }),
  )
  return {
    projectionStartDate: dates[0]!,
    projectionEndDate: dates.at(-1)!,
    months,
  }
}
