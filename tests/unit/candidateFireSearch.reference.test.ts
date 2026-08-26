import { describe, expect, it } from 'vitest'

import type {
  WorkingAccumulationMonth,
  WorkingAccumulationPath,
  WorkingDebtMonthState,
} from '../../src/model/accumulate'
import { searchEarliestFireDate } from '../../src/model/candidateFireSearch'
import { calculateFireCapitalRequirement } from '../../src/model/fireCapitalRequirement'
import type {
  FireInputs,
  MortgageInput,
  PersonInputs,
} from '../../src/types/inputs'
import { exhaustiveCandidateFireSearch } from '../helpers/exhaustiveCandidateFireSearch'
import { australianRuleRepository } from '../../src/rules/repository'

interface Scenario {
  name: string
  inputs: FireInputs
  path: WorkingAccumulationPath
  projectionEndDate: string
  expectedFireDate: string
  expectedOpeningMortgageExcessOffsetNominal?: number
}

function person(id: string, dateOfBirth: string): PersonInputs {
  return {
    id,
    dateOfBirth,
    superBalance: 0,
    annualSalaryExcludingSuper: 0,
    annualBonus: 0,
    annualSalarySacrifice: 0,
    annualTaxDeductions: 0,
    bonusQualifiesForSuper: false,
  }
}

function baseInputs(people: PersonInputs[]): FireInputs {
  return {
    asOfDate: '2026-08-01',
    household: {
      relationshipStatus: people.length === 1 ? 'single' : 'couple',
      homeownership: 'homeowner',
      assumeAgePensionResidenceEligible: false,
    },
    assumptions: {
      inflation: 0,
      nonSuperNominalReturnAfterFeesBeforeTax: 0,
      superNominalReturnAfterFeesBeforeTax: 0,
      incomeReturnShare: 0,
      frankingCreditRate: 0,
      targetAge: 100,
      targetEndingBalanceReal: 0,
      additionalWorkAfterFireMonths: 0,
    },
    people,
    nonSuper: { balance: 0, ownershipShareByPerson: Object.fromEntries(people.map((person) => [person.id, 1 / people.length])) },
    expenses: [{ id: 'living', name: 'Living', annualAmount: 1_200 }],
    debts: [],
  }
}

function mortgage(strategy: 'continue_repayments' | 'pay_off'): MortgageInput {
  return {
    id: 'mortgage',
    name: 'Mortgage',
    type: 'mortgage',
    currentPrincipalBalance: 1_000,
    scheduledMonthlyRepaymentExcludingFees: 110,
    annualInterestRate: 0.12,
    annualFees: 120,
    repaymentType: 'principalAndInterest',
    currentOffsetBalance: 0,
    minimumRingfencedOffsetBalance: 0,
    mortgageAtRetirement: strategy,
  }
}

function workingMonth(
  date: string,
  nonSuper: number,
  people: readonly { id: string; superBalance: number }[],
  debtPrincipal?: number,
  mortgageExcessOffsetNominal = 0,
  ringfencedOffsetEmergencyCashNominal = 0,
): WorkingAccumulationMonth {
  const debt: WorkingDebtMonthState[] =
    debtPrincipal === undefined
      ? []
      : [
          {
            id: 'mortgage',
            openingPrincipalBalanceNominal: debtPrincipal,
            openingMortgageExcessOffsetNominal: mortgageExcessOffsetNominal,
            interestBearingBalanceNominal: debtPrincipal,
            interestNominal: debtPrincipal * 0.01,
            repaymentExcludingFeesNominal: Math.min(
              110,
              debtPrincipal * 1.01,
            ),
            feesNominal: 10,
            totalCashOutflowNominal:
              Math.min(110, debtPrincipal * 1.01) + 10,
            closingPrincipalBalanceNominal: Math.max(
              0,
              debtPrincipal + debtPrincipal * 0.01 - 110,
            ),
            closingMortgageExcessOffsetNominal: mortgageExcessOffsetNominal,
          },
        ]

  return {
    month: date,
    transactionDate: `${date.slice(0, 8)}28`,
    openingNonSuperBalanceNominal: nonSuper,
    openingMortgageExcessOffsetNominal: mortgageExcessOffsetNominal,
    nonSuperInvestmentReturnNominal: 0,
    nonSuperInvestmentTaxDragNominal: 0,
    estimatedFutureCgtDragNominal: 0,
    people: people.map(({ id, superBalance }) => ({
      id,
      openingSuperBalanceNominal: superBalance,
      superInvestmentReturnNominal: 0,
      superInvestmentTaxDragNominal: 0,
      monthlyGrossEmploymentCashNominal: 0,
      monthlyEmploymentTaxNominal: 0,
      monthlyMedicareLevyNominal: 0,
      monthlyNetEmploymentCashNominal: 0,
      monthlyGrossConcessionalContributionsNominal: 0,
      monthlyStandardContributionsTaxNominal: 0,
      monthlyNetConcessionalContributionsNominal: 0,
      monthlyDivision293TaxNominal: 0,
      division293PaymentSource: 'cash',
      closingSuperBalanceNominal: superBalance,
    })),
    debts: debt,
    ringfencedOffsetEmergencyCashNominal,
    closingMortgageExcessOffsetNominal: mortgageExcessOffsetNominal,
    householdNetEmploymentCashNominal: 0,
    cashPaidDivision293Nominal: 0,
    nonEmploymentIncomeNominal: 0,
    livingExpensesNominal: 0,
    mortgageCashOutflowNominal: 0,
    workingCashSurplusNominal: 0,
    unfundedWorkingCashFlowNominal: 0,
    closingNonSuperBalanceNominal: nonSuper,
    warnings: [],
  }
}

function path(months: WorkingAccumulationMonth[]): WorkingAccumulationPath {
  return {
    projectionStartDate: months[0]!.month,
    projectionEndDate: months.at(-1)!.month,
    months,
  }
}

function scenarios(): Scenario[] {
  const accessible = person('person-a', '1960-01-01')
  const noMortgage = baseInputs([accessible])

  const continued = baseInputs([accessible])
  continued.debts = [mortgage('continue_repayments')]

  const payoffPerson = person('person-a', '1966-10-15')
  const payoff = baseInputs([payoffPerson])
  payoff.debts = [mortgage('pay_off')]
  payoff.debts[0]!.currentOffsetBalance = 500
  payoff.debts[0]!.minimumRingfencedOffsetBalance = 200

  const older = person('older', '1960-01-01')
  const younger = person('younger', '1967-09-15')
  const staggered = baseInputs([older, younger])

  const duringMonth = baseInputs([person('person-a', '1966-08-15')])
  const alreadyAccessible = baseInputs([accessible])

  const negativeGap = baseInputs([accessible])
  negativeGap.expenses = []

  const pensionLater = baseInputs([person('person-a', '1959-10-15')])
  pensionLater.household.assumeAgePensionResidenceEligible = true
  pensionLater.expenses = [
    { id: 'living', name: 'Living', annualAmount: 24_000 },
  ]

  return [
    {
      name: 'no mortgage',
      inputs: noMortgage,
      path: path([
        workingMonth('2026-08-01', 0, [{ id: 'person-a', superBalance: 0 }]),
        workingMonth('2026-09-01', 1_000, [
          { id: 'person-a', superBalance: 0 },
        ]),
      ]),
      projectionEndDate: '2026-10-01',
      expectedFireDate: '2026-09-01',
    },
    {
      name: 'continue repayments',
      inputs: continued,
      path: path([
        workingMonth(
          '2026-08-01',
          0,
          [{ id: 'person-a', superBalance: 0 }],
          1_000,
        ),
        workingMonth(
          '2026-09-01',
          5_000,
          [{ id: 'person-a', superBalance: 0 }],
          900,
        ),
      ]),
      projectionEndDate: '2026-10-01',
      expectedFireDate: '2026-09-01',
    },
    {
      name: 'opening payoff with retained excess offset',
      inputs: payoff,
      path: path([
        workingMonth(
          '2026-08-01',
          0,
          [{ id: 'person-a', superBalance: 0 }],
          1_000,
          300,
          200,
        ),
        workingMonth(
          '2026-09-01',
          5_000,
          [{ id: 'person-a', superBalance: 0 }],
          900,
          300,
          200,
        ),
      ]),
      projectionEndDate: '2026-10-01',
      expectedFireDate: '2026-09-01',
      expectedOpeningMortgageExcessOffsetNominal: 300,
    },
    {
      name: 'staggered spouse super access',
      inputs: staggered,
      path: path([
        workingMonth('2026-08-01', 0, [
          { id: 'older', superBalance: 0 },
          { id: 'younger', superBalance: 2_000 },
        ]),
        workingMonth('2026-09-01', 5_000, [
          { id: 'older', superBalance: 0 },
          { id: 'younger', superBalance: 2_000 },
        ]),
      ]),
      projectionEndDate: '2027-10-01',
      expectedFireDate: '2026-09-01',
    },
    {
      name: 'first access during candidate month',
      inputs: duringMonth,
      path: path([
        workingMonth('2026-08-01', 0, [{ id: 'person-a', superBalance: 0 }]),
        workingMonth('2026-09-01', 1_000, [
          { id: 'person-a', superBalance: 0 },
        ]),
      ]),
      projectionEndDate: '2026-10-01',
      expectedFireDate: '2026-09-01',
    },
    {
      name: 'super accessible at retirement opening',
      inputs: alreadyAccessible,
      path: path([
        workingMonth('2026-08-01', 0, [{ id: 'person-a', superBalance: 0 }]),
        workingMonth('2026-09-01', 1_000, [
          { id: 'person-a', superBalance: 0 },
        ]),
      ]),
      projectionEndDate: '2026-10-01',
      expectedFireDate: '2026-09-01',
    },
    {
      name: 'negative post-super gap',
      inputs: negativeGap,
      path: path([
        workingMonth('2026-08-01', 0, [
          { id: 'person-a', superBalance: 1_000 },
        ]),
        workingMonth('2026-09-01', 0, [
          { id: 'person-a', superBalance: 1_000 },
        ]),
      ]),
      projectionEndDate: '2026-10-01',
      expectedFireDate: '2026-08-01',
    },
    {
      name: 'Age Pension later in retirement',
      inputs: pensionLater,
      path: path([
        workingMonth('2026-08-01', 0, [{ id: 'person-a', superBalance: 0 }]),
        workingMonth('2026-09-01', 5_000, [
          { id: 'person-a', superBalance: 0 },
        ]),
      ]),
      projectionEndDate: '2026-11-01',
      expectedFireDate: '2026-09-01',
    },
  ]
}

describe('production candidate search against exhaustive signed-gap reference', () => {
  for (const scenario of scenarios()) {
    it(`returns the same earliest FIRE date for ${scenario.name}`, () => {
      if (scenario.expectedOpeningMortgageExcessOffsetNominal !== undefined) {
        expect(scenario.inputs.debts[0]!.minimumRingfencedOffsetBalance).toBeGreaterThan(0)
        expect(scenario.path.months[0]!.debts[0]!.openingMortgageExcessOffsetNominal).toBe(
          scenario.expectedOpeningMortgageExcessOffsetNominal,
        )
      }
      const production = searchEarliestFireDate({
        inputs: scenario.inputs,
        accumulationPath: scenario.path,
        projectionEndDate: scenario.projectionEndDate,
      })
      const exhaustive = exhaustiveCandidateFireSearch({
        inputs: scenario.inputs,
        accumulationPath: scenario.path,
        projectionEndDate: scenario.projectionEndDate,
      })

      expect(production.fireDate).toBe(scenario.expectedFireDate)
      expect(exhaustive.fireDate).toBe(scenario.expectedFireDate)
      expect(production.fireDate).toBe(exhaustive.fireDate)
      expect(exhaustive.signedGapSolvesExecuted).toBe(
        exhaustive.candidateMonthsExamined.length,
      )
    })
  }

  it('agrees under changing dated returns while the reference executes real signed-gap solves', () => {
    const modelInputs = baseInputs([person('person-a', '1966-11-15')])
    const grossAnnualReturn = 1.1 ** 12 - 1
    const marginalRateByMonth: Record<string, number> = {
      '08': 0,
      '09': 0.2,
      '10': 0.4,
      '11': 0.1,
    }
    modelInputs.assumptions.nonSuperNominalReturnAfterFeesBeforeTax = grossAnnualReturn
    modelInputs.assumptions.incomeReturnShare = 1
    modelInputs.expenses = [{ id: 'living', name: 'Living', annualAmount: 1_200 }]
    const monthlyRates = ['08', '09', '10', '11'].map((month) =>
      (1 + grossAnnualReturn * (1 - marginalRateByMonth[month]!)) ** (1 / 12) - 1,
    )
    const pv = (rates: readonly number[]) => {
      let factor = 1
      return rates.reduce((total, rate) => {
        factor *= 1 + rate
        return total + 100 / factor
      }, 0)
    }
    const augustRequirement = pv(monthlyRates)
    const septemberRequirement = pv(monthlyRates.slice(1))
    const augustCandidate = workingMonth('2026-08-01', augustRequirement - 1, [{ id: 'person-a', superBalance: 0 }])
    const septemberCandidate = workingMonth('2026-09-01', septemberRequirement + 1, [{ id: 'person-a', superBalance: 0 }])
    const accumulationPath = path([augustCandidate, septemberCandidate])
    const rules = {
      ...australianRuleRepository,
      resolveTax(date: string) {
        const resolved = australianRuleRepository.resolveTax(date)
        if (resolved.status === 'missing') return resolved
        const marginalRate = marginalRateByMonth[date.slice(5, 7)]!
        return {
          ...resolved,
          value: {
            ...resolved.value,
            residentRates: {
              ...resolved.value.residentRates,
              value: resolved.value.residentRates.value.map((bracket, index) =>
                index === 0 ? { ...bracket, marginalRate } : bracket,
              ),
            },
          },
        }
      },
    }
    const shared = {
      inputs: modelInputs,
      accumulationPath,
      projectionEndDate: '2026-11-01',
      rules,
    }

    const production = searchEarliestFireDate(shared)
    const exhaustive = exhaustiveCandidateFireSearch(shared)
    const winningRequirement = calculateFireCapitalRequirement({
      inputs: modelInputs,
      candidateRetirementMonth: septemberCandidate.month,
      projectionEndDate: '2026-11-01',
      retirementStartingState: {
        nonSuperInvestmentsBalanceNominal: septemberCandidate.openingNonSuperBalanceNominal,
        people: septemberCandidate.people.map((candidate) => ({
          personId: candidate.id,
          accumulationSuperBalanceNominal: candidate.openingSuperBalanceNominal,
          retirementPhaseSuperBalanceNominal: 0,
          retirementPhaseCommenced: false,
        })),
        debts: [],
      },
      rules,
    })

    expect(new Set(monthlyRates).size).toBe(4)
    expect(production.fireDate).toBe('2026-09-01')
    expect(exhaustive.fireDate).toBe('2026-09-01')
    expect(production.fireDate).toBe(exhaustive.fireDate)
    expect(production.diagnostics.postAccessFeasibilitySimulationsExecuted).toBeGreaterThan(0)
    expect(exhaustive.signedGapSolvesExecuted).toBe(exhaustive.candidateMonthsExamined.length)
    expect(exhaustive.signedGapSolvesExecuted).toBe(2)
    expect(winningRequirement.postSuperFundingGapCalculation.solver.iterations).toBeGreaterThan(0)
    expect(Math.abs(winningRequirement.totalRequiredAccessibleCapitalAtFireNominal - septemberRequirement)).toBeLessThanOrEqual(1)
  })
})
