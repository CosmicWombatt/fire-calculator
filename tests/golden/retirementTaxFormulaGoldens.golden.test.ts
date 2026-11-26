import { describe, expect, it } from 'vitest'

import { calculateFirePlan, type FireInputs } from '../../src/engine'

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
      nonSuperNominalReturnAfterFeesBeforeTax: 1.005 ** 12 - 1,
      superNominalReturnAfterFeesBeforeTax: 0,
      incomeReturnShare: 1,
      frankingCreditRate: 0,
      targetAge: 61,
      targetEndingBalanceReal: 0,
      retirementCashReserveMonths: 0,
      additionalWorkAfterFireMonths: 0,
    },
    people: [{
      id: 'p',
      dateOfBirth: '1966-08-01',
      superBalance: 0,
      annualSalaryExcludingSuper: 0,
      annualBonus: 0,
      annualSalarySacrifice: 0,
      annualTaxDeductions: 0,
      bonusQualifiesForSuper: false,
    }],
    nonSuper: {
      balance: 10_000_000,
      ownershipShareByPerson: { p: 1 },
      futureAdditionsOwnershipShareByPerson: { p: 1 },
    },
    expenses: [],
    debts: [],
  }
}

describe('Retirement tax formula goldens', () => {
  it('progressive retirement tax settles the change in year-to-date tax on investment income', () => {
    const result = calculateFirePlan(inputs())
    expect(result.fireDate).toBe('2026-08-01')

    const august = result.projection[0]!
    // $50,000 of income gives $5,520 gross tax, $250 LITO and $1,000 Medicare.
    expect(august.nonSuperOrdinaryInvestmentTaxReal).toBeCloseTo(6_270, 6)
    expect(august.nonSuperBalanceReal).toBeCloseTo(10_043_730, 6)

    const september = result.projection[1]!
    // $100,218.65 YTD gives $20,585.595 gross tax and $2,004.373 Medicare.
    // September settles $22,589.968 less August's $6,270.
    expect(september.nonSuperOrdinaryInvestmentTaxReal).toBeCloseTo(16_319.968, 6)
    expect(september.nonSuperBalanceReal).toBeCloseTo(10_077_628.682, 6)

    const july = result.projection[11]!
    expect(july.date).toBe('2027-07-01')
    // July starts a new financial year at zero YTD on the 2027–28 schedule.
    const julyOpeningBalance = result.projection[10]!.nonSuperBalanceReal
    const julyIncome = julyOpeningBalance * 0.005
    const incomeAboveBracketFloor = julyIncome - 45_000
    const lito = Math.max(0, 325 - 0.015 * incomeAboveBracketFloor)
    const julyTax = 3_752 + 0.3 * incomeAboveBracketFloor - lito + 0.02 * julyIncome
    expect(july.nonSuperOrdinaryInvestmentTaxReal).toBeCloseTo(julyTax, 6)
    expect(july.nonSuperBalanceReal).toBeCloseTo(julyOpeningBalance + julyIncome - julyTax, 6)
  })

  it('deductible interest in retirement reduces the same year-to-date tax', () => {
    const modelInputs = inputs()
    modelInputs.debts = [{
      id: 'mortgage',
      name: 'Mortgage',
      type: 'mortgage',
      currentPrincipalBalance: 100_000,
      annualInterestRate: 0.12,
      scheduledMonthlyRepaymentExcludingFees: 1_100,
      annualFees: 0,
      repaymentType: 'principalAndInterest',
      currentOffsetBalance: 0,
      minimumRingfencedOffsetBalance: 0,
      prioritiseOffsetDuringAccumulation: false,
      mortgageAtRetirement: 'continue_repayments',
      debtRecycling: {
        enabled: true,
        currentDeductibleDebt: 100_000,
        currentDebtRecycledInvestmentsBalance: 10_000_000,
        ownershipShareByPerson: { p: 1 },
      },
    }]
    const result = calculateFirePlan(modelInputs)
    expect(result.fireDate).toBe('2026-08-01')

    const august = result.projection[0]!
    // $1,000 deductible interest leaves $49,000 taxable: $5,220 gross tax,
    // $265 LITO and $980 Medicare. The $1,100 repayment clears $100 of principal.
    expect(august.nonSuperOrdinaryInvestmentTaxReal).toBeCloseTo(5_935, 6)
    expect(august.debtBalanceReal).toBeCloseTo(99_900, 6)
    expect(august.nonSuperBalanceReal).toBeCloseTo(10_042_965, 6)
  })
})
