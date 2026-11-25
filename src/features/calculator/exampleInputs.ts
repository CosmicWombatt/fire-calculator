import type { FireInputs } from '../../engine'

export const exampleInputs: FireInputs = {
  asOfDate: '2026-08-01',
  household: {
    relationshipStatus: 'couple',
    homeownership: 'homeowner',
    assumeAgePensionResidenceEligible: true,
  },
  assumptions: {
    inflation: 0.025,
    nonSuperNominalReturnAfterFeesBeforeTax: 0.055,
    superNominalReturnAfterFeesBeforeTax: 0.065,
    incomeReturnShare: 0.35,
    frankingCreditRate: 0.17,
    targetAge: 95,
    targetEndingBalanceReal: 100_000,
    additionalWorkAfterFireMonths: 0,
    retirementCashReserveMonths: 0,
  },
  people: [
    {
      id: 'you',
      dateOfBirth: '1984-11-18',
      superBalance: 310_000,
      annualSalaryExcludingSuper: 145_000,
      annualBonus: 0,
      annualSalarySacrifice: 10_000,
      annualTaxDeductions: 0,
      bonusQualifiesForSuper: false,
    },
    {
      id: 'partner',
      dateOfBirth: '1987-04-09',
      superBalance: 220_000,
      annualSalaryExcludingSuper: 105_000,
      annualBonus: 0,
      annualSalarySacrifice: 5_000,
      annualTaxDeductions: 0,
      bonusQualifiesForSuper: false,
    },
  ],
  nonSuper: {
    balance: 420_000,
    ownershipShareByPerson: { you: 0.5, partner: 0.5 },
    futureAdditionsOwnershipShareByPerson: { you: 0.5, partner: 0.5 },
  },
  expenses: [
    {
      id: 'household-living',
      name: 'Household living expenses',
      annualAmount: 78_000,
    },
  ],
  debts: [
    {
      id: 'home-mortgage',
      name: 'Home mortgage',
      type: 'mortgage',
      currentPrincipalBalance: 460_000,
      scheduledMonthlyRepaymentExcludingFees: 3_200,
      annualInterestRate: 0.058,
      annualFees: 0,
      repaymentType: 'principalAndInterest',
      currentOffsetBalance: 30_000,
      minimumRingfencedOffsetBalance: 30_000,
      prioritiseOffsetDuringAccumulation: false,
      mortgageAtRetirement: 'continue_repayments',
    },
  ],
}
