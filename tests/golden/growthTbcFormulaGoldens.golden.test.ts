import { describe, expect, it } from 'vitest'

import { calculateFirePlan, type FireInputs } from '../../src/engine'

function inputs(nonSuperBalance: number, superBalance: number): FireInputs {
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
      targetAge: 61,
      targetEndingBalanceReal: 0,
      retirementCashReserveMonths: 0,
      additionalWorkAfterFireMonths: 0,
    },
    people: [{
      id: 'p',
      dateOfBirth: '1966-08-01',
      superBalance,
      annualSalaryExcludingSuper: 0,
      annualBonus: 0,
      annualSalarySacrifice: 0,
      annualTaxDeductions: 0,
      bonusQualifiesForSuper: false,
    }],
    nonSuper: {
      balance: nonSuperBalance,
      ownershipShareByPerson: { p: 1 },
      futureAdditionsOwnershipShareByPerson: { p: 1 },
    },
    expenses: [],
    debts: [],
  }
}

describe('Spending growth and transfer balance cap formula goldens', () => {
  it("spending growth follows each expense's multiplier and deflates to as-of dollars", () => {
    const modelInputs = inputs(100_000, 0)
    modelInputs.assumptions.inflation = 0.1
    modelInputs.expenses = [
      { id: 'living', name: 'Living', annualAmount: 1_200 },
      { id: 'fixed', name: 'Fixed', annualAmount: 1_200, inflationMultiplier: 0 },
    ]
    const result = calculateFirePlan(modelInputs)
    expect(result.fireDate).toBe('2026-08-01')

    expect(result.projection[0]!.expensesReal).toBeCloseTo(200, 6)
    expect(result.projection[12]!.expensesReal).toBeCloseTo(100 + 100 / 1.1, 6)

    // At zero nominal return the opening capital covers all 13 nominal withdrawals.
    let requiredCapital = 1_300
    for (let month = 0; month <= 12; month++) {
      requiredCapital += 100 * 1.1 ** (month / 12)
    }
    expect(result.fireNumberTodayReal).toBeGreaterThanOrEqual(requiredCapital)
    expect(result.fireNumberTodayReal).toBeLessThanOrEqual(requiredCapital + 1)
  })

  it('the transfer balance cap splits super and withdrawals use retirement-phase super first', () => {
    const modelInputs = inputs(0, 2_300_000)
    modelInputs.expenses = [{ id: 'living', name: 'Living', annualAmount: 12_000 }]
    const result = calculateFirePlan(modelInputs)
    expect(result.fireDate).toBe('2026-08-01')

    // The $2.1m cap leaves $200,000 in accumulation. Each $1,000 withdrawal
    // comes from retirement phase, with no investment returns in either phase.
    const firstMonth = result.projection[0]!.people[0]!
    expect(firstMonth.superRetirementBalanceReal).toBeCloseTo(2_099_000, 6)
    expect(firstMonth.superAccumulationBalanceReal).toBeCloseTo(200_000, 6)

    const finalMonth = result.projection[12]!.people[0]!
    expect(finalMonth.superRetirementBalanceReal).toBeCloseTo(2_087_000, 6)
    expect(finalMonth.superAccumulationBalanceReal).toBeCloseTo(200_000, 6)
  })
})
