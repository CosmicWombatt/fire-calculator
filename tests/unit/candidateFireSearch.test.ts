import { describe, expect, it } from 'vitest'

import type {
  WorkingAccumulationMonth,
  WorkingAccumulationPath,
} from '../../src/model/accumulate'
import {
  projectResidualToFirstAccess,
  searchEarliestFireDate,
  type CandidateFireSearchInput,
  type CandidateFeasibilityContext,
} from '../../src/model/candidateFireSearch'
import type { FireInputs, PersonInputs } from '../../src/types/inputs'

function person(dateOfBirth = '1960-01-01'): PersonInputs {
  return {
    id: 'person-a',
    dateOfBirth,
    superBalance: 0,
    annualSalaryExcludingSuper: 0,
    annualBonus: 0,
    annualSalarySacrifice: 0,
    annualTaxDeductions: 0,
    bonusQualifiesForSuper: false,
  }
}

function month(date: string, nonSuper: number): WorkingAccumulationMonth {
  return {
    month: date,
    transactionDate: `${date.slice(0, 8)}28`,
    openingNonSuperBalanceNominal: nonSuper,
    openingMortgageExcessOffsetNominal: 0,
    nonSuperInvestmentReturnNominal: 0,
    people: [
      {
        id: 'person-a',
        openingSuperBalanceNominal: 0,
        superInvestmentReturnNominal: 0,
        monthlyGrossEmploymentCashNominal: 0,
        monthlyEmploymentTaxNominal: 0,
        monthlyMedicareLevyNominal: 0,
        monthlyNetEmploymentCashNominal: 0,
        monthlyGrossConcessionalContributionsNominal: 0,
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
    closingNonSuperBalanceNominal: nonSuper,
    warnings: [],
  }
}

function input(
  months: WorkingAccumulationMonth[],
  dateOfBirth = '1960-01-01',
): CandidateFireSearchInput {
  const modelPerson = person(dateOfBirth)
  const inputs: FireInputs = {
    asOfDate: '2026-08-01',
    household: {
      relationshipStatus: 'single',
      homeownership: 'homeowner',
      assumeAgePensionResidenceEligible: false,
    },
    assumptions: {
      inflation: 0,
      nonSuperNominalReturnAfterTaxFees: 0,
      superAccumulationNominalReturnAfterTaxFees: 0,
      superRetirementNominalReturnAfterTaxFees: 0,
      targetAge: 100,
      targetEndingBalanceReal: 0,
      additionalWorkAfterFireMonths: 0,
    },
    people: [modelPerson],
    nonSuper: { balance: 0 },
    expenses: [],
    debts: [],
  }
  const accumulationPath: WorkingAccumulationPath = {
    projectionStartDate: months[0]!.month,
    projectionEndDate: months.at(-1)!.month,
    months,
  }

  return {
    inputs,
    accumulationPath,
    projectionEndDate: months.at(-1)!.month,
  }
}

describe('searchEarliestFireDate', () => {
  it('finds immediate FIRE using the working month opening state', () => {
    const result = searchEarliestFireDate(input([month('2026-08-01', 0)]))

    expect(result.fireDate).toBe('2026-08-01')
    expect(result.diagnostics).toEqual({
      candidateMonthsExamined: ['2026-08-01'],
      candidatesRejectedByPreSuperTest: 0,
      postAccessFeasibilitySimulationsExecuted: 1,
    })
  })

  it('rejects several candidates cheaply before testing the feasible month', () => {
    const model = input(
      [
        month('2026-08-01', 100),
        month('2026-09-01', 150),
        month('2026-10-01', 100),
      ],
      '1966-11-15',
    )
    model.inputs.expenses = [
      { id: 'living', name: 'Living', annualAmount: 1_200 },
    ]
    model.projectionEndDate = '2026-11-01'
    let simulations = 0
    model.evaluateRetirementFeasibility = () => {
      simulations += 1
      return true
    }

    const result = searchEarliestFireDate(model)

    expect(result.fireDate).toBe('2026-10-01')
    expect(result.diagnostics.candidateMonthsExamined).toEqual([
      '2026-08-01',
      '2026-09-01',
      '2026-10-01',
    ])
    expect(result.diagnostics.candidatesRejectedByPreSuperTest).toBe(2)
    expect(result.diagnostics.postAccessFeasibilitySimulationsExecuted).toBe(1)
    expect(simulations).toBe(1)
  })

  it('does not invoke retirement feasibility for a pre-super rejection', () => {
    const model = input([month('2026-08-01', 99)], '1966-09-15')
    model.projectionEndDate = '2026-09-01'
    model.inputs.expenses = [
      { id: 'living', name: 'Living', annualAmount: 1_200 },
    ]
    let simulations = 0
    model.evaluateRetirementFeasibility = () => {
      simulations += 1
      return true
    }

    const result = searchEarliestFireDate(model)

    expect(result.fireDate).toBeNull()
    expect(result.diagnostics.candidatesRejectedByPreSuperTest).toBe(1)
    expect(result.diagnostics.postAccessFeasibilitySimulationsExecuted).toBe(0)
    expect(simulations).toBe(0)
  })

  it('checks every candidate sequentially and returns the earliest feasible month', () => {
    const model = input([
      month('2026-08-01', 0),
      month('2026-09-01', 0),
      month('2026-10-01', 0),
    ])
    const examinedByEvaluator: string[] = []
    model.evaluateRetirementFeasibility = ({ candidateRetirementMonth }) => {
      examinedByEvaluator.push(candidateRetirementMonth)
      return candidateRetirementMonth === '2026-10-01'
    }

    const result = searchEarliestFireDate(model)

    expect(examinedByEvaluator).toEqual([
      '2026-08-01',
      '2026-09-01',
      '2026-10-01',
    ])
    expect(result.fireDate).toBe('2026-10-01')
  })

  it('rejects assets $1 below the pre-super requirement', () => {
    const model = input([month('2026-08-01', 99)], '1966-09-15')
    model.projectionEndDate = '2026-09-01'
    model.inputs.expenses = [
      { id: 'living', name: 'Living', annualAmount: 1_200 },
    ]
    model.evaluateRetirementFeasibility = () => true

    const result = searchEarliestFireDate(model)

    expect(result.fireDate).toBeNull()
    expect(result.diagnostics.candidatesRejectedByPreSuperTest).toBe(1)
  })

  it('allows assets exactly equal to the bridge to continue to feasibility', () => {
    const model = input([month('2026-08-01', 100)], '1966-09-15')
    model.projectionEndDate = '2026-09-01'
    model.inputs.expenses = [
      { id: 'living', name: 'Living', annualAmount: 1_200 },
    ]
    let captured: CandidateFeasibilityContext | undefined
    model.evaluateRetirementFeasibility = (context) => {
      captured = context
      return true
    }

    const result = searchEarliestFireDate(model)

    expect(result.fireDate).toBe('2026-08-01')
    expect(captured!.nonNegativeCapitalAtFirstAccess).toBe(0)
    expect(result.diagnostics.postAccessFeasibilitySimulationsExecuted).toBe(1)
  })

  it('returns a temporary early feasible window even if a later month would fail', () => {
    const model = input([
      month('2026-08-01', 0),
      month('2026-09-01', 0),
      month('2026-10-01', 0),
    ])
    const hypotheticalFeasibility: Record<string, boolean> = {
      '2026-08-01': true,
      '2026-09-01': false,
      '2026-10-01': false,
    }
    model.evaluateRetirementFeasibility = ({ candidateRetirementMonth }) =>
      hypotheticalFeasibility[candidateRetirementMonth]!

    const result = searchEarliestFireDate(model)

    expect(result.fireDate).toBe('2026-08-01')
    expect(result.diagnostics.candidateMonthsExamined).toEqual(['2026-08-01'])
  })

  it('projects residual with zero periods when super is accessible at opening', () => {
    const model = input([month('2026-08-01', 123)])
    let captured: CandidateFeasibilityContext | undefined
    model.evaluateRetirementFeasibility = (context) => {
      captured = context
      return true
    }

    searchEarliestFireDate(model)

    expect(captured!.firstAccessibleSuperPointAtCandidate).toMatchObject({
      instant: 'start_of_month',
      returnPeriodsFromCandidateStart: 0,
    })
    expect(captured!.nonNegativeCapitalAtFirstAccess).toBe(123)
  })

  it('projects residual one period for access later in the candidate month', () => {
    const model = input([month('2026-08-01', 100)], '1966-08-15')
    model.inputs.assumptions.nonSuperNominalReturnAfterTaxFees = 1.1 ** 12 - 1
    let captured: CandidateFeasibilityContext | undefined
    model.evaluateRetirementFeasibility = (context) => {
      captured = context
      return true
    }

    searchEarliestFireDate(model)

    expect(captured!.firstAccessibleSuperPointAtCandidate).toMatchObject({
      instant: 'end_of_month',
      returnPeriodsFromCandidateStart: 1,
    })
    expect(captured!.nonNegativeCapitalAtFirstAccess).toBeCloseTo(110, 12)
  })

  it('matches an explicit month-by-month residual bridge', () => {
    const monthlyReturn = 0.1
    const model = input(
      [month('2026-08-01', 348.6851990984222)],
      '1966-11-15',
    )
    model.projectionEndDate = '2026-11-01'
    model.inputs.assumptions.nonSuperNominalReturnAfterTaxFees = 1.1 ** 12 - 1
    model.inputs.expenses = [
      { id: 'living', name: 'Living', annualAmount: 1_200 },
    ]
    let captured: CandidateFeasibilityContext | undefined
    model.evaluateRetirementFeasibility = (context) => {
      captured = context
      return true
    }

    searchEarliestFireDate(model)

    // The supplied $348.6851990984222 comprises an independently calculated
    // $248.6851990984222 PV for three $100 pre-access expenses plus $100
    // residual capital at FIRE.
    let explicitBridgeBalance = 100
    for (let monthIndex = 0; monthIndex < 4; monthIndex += 1) {
      explicitBridgeBalance += explicitBridgeBalance * monthlyReturn
    }

    expect(explicitBridgeBalance).toBeCloseTo(146.41, 12)
    expect(captured!.nonNegativeCapitalAtFirstAccess).toBeCloseTo(146.41, 12)
    expect(captured!.nonNegativeCapitalAtFirstAccess).toBeCloseTo(
      explicitBridgeBalance,
      12,
    )

    // The public identity helper gives the same result independently of search.
    expect(
      projectResidualToFirstAccess(
        100,
        captured!.firstAccessibleSuperPointAtCandidate,
        monthlyReturn,
      ),
    ).toBeCloseTo(explicitBridgeBalance, 12)
  })
})
