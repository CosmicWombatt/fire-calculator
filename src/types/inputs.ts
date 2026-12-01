export type ISODate = string

export type FutureRulePolicy =
  | 'legislated_schedule'
  | 'statutory_indexation'
  | 'hold_nominal'

export interface FireInputs {
  asOfDate: ISODate
  household: HouseholdInputs
  assumptions: ModelAssumptions
  people: PersonInputs[]
  nonSuper: NonSuperInputs
  expenses: ExpenseItem[]
  debts: DebtInput[]
}

export interface HouseholdInputs {
  relationshipStatus: 'single' | 'couple'
  homeownership: 'homeowner' | 'nonHomeowner'
  assumeAgePensionResidenceEligible: boolean
}

export interface PersonInputs {
  id: string
  dateOfBirth: ISODate
  superBalance: number
  annualSalaryExcludingSuper: number
  annualBonus: number
  annualSalarySacrifice: number
  // How the extra concessional contribution is set (§9.3). 'amount' (the
  // default when absent) uses annualSalarySacrifice. 'max_super' ignores
  // annualSalarySacrifice (the adapter sends 0) and contributes up to the
  // general concessional cap each month. The TypeScript type is the only
  // guard on its value, as for division293PaymentSource (MODEL §19).
  extraContributionMode?: 'amount' | 'max_super'
  annualTaxDeductions: number
  employerSuperRate?: number
  bonusQualifiesForSuper: boolean
  division293PaymentSource?: 'super' | 'cash'
  realSalaryGrowth?: number
}

export interface NonSuperInputs {
  balance: number
  /** Aggregate gain already embedded in the opening portfolio; omitted means zero. */
  currentUnrealisedCapitalGain?: number
  /** Ownership of the opening ordinary non-super pool. */
  ownershipShareByPerson: Record<string, number>
  /** Ownership of later ordinary additions: one person or Joint 50/50. */
  futureAdditionsOwnershipShareByPerson: Record<string, number>
}

export interface ExpenseItem {
  id: string
  name: string
  category?: string
  annualAmount: number
  // 1 maintains purchasing power with CPI; 0 remains nominally fixed.
  inflationMultiplier?: number
  // Applied only after FIRE, for example 0.8 means 20% lower.
  retirementMultiplier?: number
  startDate?: ISODate
  endDate?: ISODate
}

export type DebtInput = MortgageInput

export interface MortgageInput {
  id: string
  name: string
  type: 'mortgage'
  currentPrincipalBalance: number
  scheduledMonthlyRepaymentExcludingFees: number
  annualInterestRate: number
  annualFees: number
  repaymentType: 'principalAndInterest'
  // Actual cash held in the mortgage offset at the as-of date. This entire
  // amount is separate from nonSuper.balance.
  currentOffsetBalance: number
  // Minimum offset cash maintained as a ring-fenced Emergency fund.
  minimumRingfencedOffsetBalance: number
  /** Working-period strategy for retaining useful offset cash. */
  prioritiseOffsetDuringAccumulation: boolean
  mortgageAtRetirement: 'continue_repayments' | 'pay_off'
  debtRecycling?: {
    enabled: boolean
    currentDeductibleDebt: number
    currentDebtRecycledInvestmentsBalance: number
    ownershipShareByPerson: Record<string, number>
  }
}

export interface ModelAssumptions {
  inflation: number
  nonSuperNominalReturnAfterFeesBeforeTax: number
  superNominalReturnAfterFeesBeforeTax: number
  incomeReturnShare: number
  frankingCreditRate: number
  targetAge: number
  // Applies to investable assets only and excludes ring-fenced emergency cash.
  targetEndingBalanceReal: number
  // Optional work after financial independence; shifts the public FIRE date.
  additionalWorkAfterFireMonths: number
  // SOR-only cash sleeve. Zero means no dedicated reserve.
  retirementCashReserveMonths: number
}
