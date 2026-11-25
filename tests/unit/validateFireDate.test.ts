import { describe, expect, it } from 'vitest'

import type {
  WorkingAccumulationMonth,
  WorkingAccumulationPath,
} from '../../src/model/accumulate'
import { validateFireDate } from '../../src/model/validateFireDate'
import type { FireInputs } from '../../src/types/inputs'

function inputs(): FireInputs {
  return {
    asOfDate: '2026-08-01',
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
      targetAge: 100,
      targetEndingBalanceReal: 0,
      retirementCashReserveMonths: 0,
      additionalWorkAfterFireMonths: 0,
    },
    people: [
      {
        id: 'person-a',
        dateOfBirth: '1960-01-01',
        superBalance: 0,
        annualSalaryExcludingSuper: 0,
        annualBonus: 0,
        annualSalarySacrifice: 0,
        annualTaxDeductions: 0,
        bonusQualifiesForSuper: false,
      },
    ],
    nonSuper: {
      balance: 0,
      ownershipShareByPerson: { "person-a": 1 },
      futureAdditionsOwnershipShareByPerson: { "person-a": 1 },
    },
    expenses: [{ id: 'living', name: 'Living', annualAmount: 1_200 }],
    debts: [],
  }
}

function accumulationMonth(nonSuper: number): WorkingAccumulationMonth {
  return {
    month: '2026-08-01',
    transactionDate: '2026-08-31',
    openingNonSuperBalanceNominal: nonSuper,
    openingNonSuperBalanceByPersonNominal: { 'person-a': nonSuper },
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
    closingNonSuperBalanceNominal: nonSuper,
    closingNonSuperBalanceByPersonNominal: { 'person-a': nonSuper },
    warnings: [],
  }
}

function path(nonSuper: number): WorkingAccumulationPath {
  return {
    projectionStartDate: '2026-08-01',
    projectionEndDate: '2026-08-01',
    months: [accumulationMonth(nonSuper)],
  }
}

describe('validateFireDate', () => {
  it('validates agreement and a fully funded forward simulation', () => {
    const result = validateFireDate({
      inputs: inputs(),
      accumulationPath: path(100),
      fireDate: '2026-08-01',
      projectionEndDate: '2026-08-01',
    })

    expect(result.capitalRequirement).toMatchObject({
      postSuperFundingGapAtFirstAccessNominal: 100,
      totalRequiredAccessibleCapitalAtFireNominal: 100,
    })
    expect(result.authoritativeRequirementAgreesWithProduction).toBe(true)
    expect(result.retirementSimulation).toMatchObject({
      allRequiredCashFlowsFunded: true,
      targetEndingBalanceMet: true,
      feasible: true,
    })
    expect(result.validation).toEqual({
      authoritativeRetirementSimulationValidated: true,
    })
    expect(result.warnings).toEqual([])
  })

  it('reports a deliberately inconsistent production-search fixture', () => {
    const result = validateFireDate({
      inputs: inputs(),
      accumulationPath: path(100),
      fireDate: '2026-08-01',
      projectionEndDate: '2026-08-01',
      productionCandidateFeasible: false,
    })

    expect(result.authoritativeCapitalRequirementFeasible).toBe(true)
    expect(result.authoritativeRequirementAgreesWithProduction).toBe(false)
    expect(result.forwardSimulationFeasible).toBe(true)
    expect(result.validation.authoritativeRetirementSimulationValidated).toBe(false)
    expect(result.warnings).toEqual([
      expect.objectContaining({ code: 'AUTHORITATIVE_SIMULATION_INCONSISTENCY' }),
    ])
  })

  it('exposes the first unfunded retirement month', () => {
    const result = validateFireDate({
      inputs: inputs(),
      accumulationPath: path(0),
      fireDate: '2026-08-01',
      projectionEndDate: '2026-08-01',
    })

    expect(result.retirementSimulation).toMatchObject({
      allRequiredCashFlowsFunded: false,
      firstUnfundedMonth: '2026-08-01',
    })
    expect(result.validation).toMatchObject({
      authoritativeRetirementSimulationValidated: false,
      firstUnfundedMonth: '2026-08-01',
    })
    expect(result.warnings[0]).toMatchObject({
      code: 'AUTHORITATIVE_SIMULATION_INCONSISTENCY',
    })
  })

  it('reports target-ending-balance failure separately from liquidity', () => {
    const modelInputs = inputs()
    modelInputs.expenses = []
    modelInputs.assumptions.targetEndingBalanceReal = 200

    const result = validateFireDate({
      inputs: modelInputs,
      accumulationPath: path(100),
      fireDate: '2026-08-01',
      projectionEndDate: '2026-08-01',
    })

    expect(result.retirementSimulation).toMatchObject({
      allRequiredCashFlowsFunded: true,
      targetEndingBalanceMet: false,
      feasible: false,
    })
    expect(result.validation).toEqual({
      authoritativeRetirementSimulationValidated: false,
    })
    expect(result.warnings[0]).toMatchObject({
      code: 'AUTHORITATIVE_SIMULATION_INCONSISTENCY',
    })
  })
})
