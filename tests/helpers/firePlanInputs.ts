import type { FireInputs } from '../../src/types/inputs'

// The golden and property households in fireScenarioRegistry.ts build on this.
// Changing a field here changes those fixtures and can break golden values.
export function firePlanInputs(): FireInputs {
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
      targetAge: 68,
      targetEndingBalanceReal: 0,
      retirementCashReserveMonths: 0,
      additionalWorkAfterFireMonths: 0,
    },
    people: [
      {
        id: 'person-a',
        dateOfBirth: '1960-01-15',
        superBalance: 0,
        annualSalaryExcludingSuper: 0,
        annualBonus: 0,
        annualSalarySacrifice: 0,
        annualTaxDeductions: 0,
        bonusQualifiesForSuper: false,
      },
    ],
    nonSuper: {
      balance: 100,
      ownershipShareByPerson: { "person-a": 1 },
      futureAdditionsOwnershipShareByPerson: { "person-a": 1 },
    },
    expenses: [],
    debts: [],
  }
}
