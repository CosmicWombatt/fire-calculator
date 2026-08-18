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
  annualTaxDeductions: number
  employerSuperRate?: number
  bonusQualifiesForSuper: boolean
  division293PaymentSource?: 'super' | 'cash'
  realSalaryGrowth?: number
}

export interface NonSuperInputs {
  balance: number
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
  // Minimum offset cash maintained for the mortgage's entire remaining life;
  // it is ring-fenced emergency cash, not the observed current offset balance.
  minimumRingfencedOffsetBalance: number
  mortgageAtRetirement: 'continue_repayments' | 'pay_off'
}

export interface ModelAssumptions {
  inflation: number
  nonSuperNominalReturnAfterTaxFees: number
  superAccumulationNominalReturnAfterTaxFees: number
  superRetirementNominalReturnAfterTaxFees: number
  targetAge: number
  // Applies to investable assets only and excludes ring-fenced emergency cash.
  targetEndingBalanceReal: number
  // Changes the planned retirement date, not the underlying FIRE date.
  additionalWorkAfterFireMonths: number
}
