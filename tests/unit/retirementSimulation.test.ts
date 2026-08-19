import { describe, expect, it } from 'vitest'

import {
  simulateRetirement,
  type RetirementSimulationOptions,
  type RetirementStartingPersonState,
} from '../../src/model/retirementSimulation'
import type { FireInputs, MortgageInput, PersonInputs } from '../../src/types/inputs'

function person(
  id = 'person-a',
  dateOfBirth = '1966-09-15',
): PersonInputs {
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

function mortgage(
  overrides: Partial<MortgageInput> = {},
): MortgageInput {
  return {
    id: 'mortgage',
    name: 'Mortgage',
    type: 'mortgage',
    currentPrincipalBalance: 1_000,
    scheduledMonthlyRepaymentExcludingFees: 110,
    annualInterestRate: 0.12,
    annualFees: 120,
    repaymentType: 'principalAndInterest',
    minimumRingfencedOffsetBalance: 0,
    mortgageAtRetirement: 'continue_repayments',
    ...overrides,
    currentOffsetBalance: overrides.currentOffsetBalance ?? 0,
  }
}

function startingPerson(
  personId = 'person-a',
  accumulationSuperBalanceNominal = 0,
  overrides: Partial<RetirementStartingPersonState> = {},
): RetirementStartingPersonState {
  return {
    personId,
    accumulationSuperBalanceNominal,
    retirementPhaseSuperBalanceNominal: 0,
    retirementPhaseCommenced: false,
    ...overrides,
  }
}

function options(
  overrides: Partial<RetirementSimulationOptions> = {},
): RetirementSimulationOptions {
  const modelPerson = person()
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

  return {
    inputs,
    retirementStartDate: '2026-08-01',
    projectionEndDate: '2026-08-01',
    startingState: {
      nonSuperInvestmentsBalanceNominal: 0,
      people: [startingPerson()],
      debts: [],
    },
    ...overrides,
  }
}

describe('simulateRetirement cash flow and access', () => {
  it('matches a hand-calculated three-month non-super-funded scenario', () => {
    const modelOptions = options()
    modelOptions.projectionEndDate = '2026-10-01'
    modelOptions.inputs.expenses = [
      { id: 'living', name: 'Living', annualAmount: 1_200 },
    ]
    modelOptions.startingState.nonSuperInvestmentsBalanceNominal = 500

    const result = simulateRetirement(modelOptions)

    // With zero returns and no income, each end-of-month expense withdraws $100.
    expect(result.months.map((month) => month.closingNonSuperBalanceNominal)).toEqual([
      400, 300, 200,
    ])
    expect(result.months.map((month) => month.livingExpensesNominal)).toEqual([
      100, 100, 100,
    ])
    expect(result.allRequiredCashFlowsFunded).toBe(true)
    expect(result.endingInvestableAssetsNominal).toBe(200)
  })

  it('uses excess offset before accessible assets and preserves emergency cash', () => {
    const modelOptions = options()
    modelOptions.inputs.debts = [mortgage({ mortgageAtRetirement: 'pay_off', minimumRingfencedOffsetBalance: 100 })]
    modelOptions.startingState.debts = [{ debtId: 'mortgage', principalBalanceNominal: 1_000, mortgageExcessOffsetNominal: 600 }]
    modelOptions.startingState.nonSuperInvestmentsBalanceNominal = 400
    const month = simulateRetirement(modelOptions).months[0]!
    expect(month.openingMortgagePayoffRequiredNominal).toBe(400)
    expect(month.openingMortgagePayoffFundedNominal).toBe(400)
    expect(month.closingNonSuperBalanceNominal).toBe(0)
    expect(month.ringfencedOffsetEmergencyCashNominal).toBe(100)
    expect(month.mortgageExcessOffsetNominal).toBe(0)
    expect(month.debts[0]!.closingPrincipalBalanceNominal).toBe(0)
  })

  it('keeps super inaccessible before its person-specific access date', () => {
    const modelOptions = options()
    modelOptions.inputs.expenses = [
      { id: 'living', name: 'Living', annualAmount: 1_200 },
    ]
    modelOptions.startingState.nonSuperInvestmentsBalanceNominal = 50
    modelOptions.startingState.people = [startingPerson('person-a', 1_000)]

    const result = simulateRetirement(modelOptions)
    const month = result.months[0]!

    expect(month.people[0]!.superAccessibleForEndOfMonth).toBe(false)
    expect(month.amountFundedByWithdrawalsNominal).toBe(50)
    expect(month.unfundedCashFlowNominal).toBe(50)
    expect(month.people[0]!.closingAccumulationSuperBalanceNominal).toBe(1_000)
  })

  it('uses super for end-of-month costs when access begins in a later month', () => {
    const modelOptions = options()
    modelOptions.projectionEndDate = '2026-09-01'
    modelOptions.inputs.expenses = [
      { id: 'living', name: 'Living', annualAmount: 1_200 },
    ]
    modelOptions.startingState.nonSuperInvestmentsBalanceNominal = 100
    modelOptions.startingState.people = [startingPerson('person-a', 1_000)]

    const result = simulateRetirement(modelOptions)

    expect(result.months[0]!.people[0]!.superAccessibleForEndOfMonth).toBe(false)
    expect(result.months[1]!.people[0]!.retirementPhaseCommencedThisMonth).toBe(true)
    expect(result.months[1]!.withdrawals).toEqual([
      {
        accountType: 'retirement_phase_super',
        personId: 'person-a',
        amount: 100,
      },
    ])
  })

  it('handles staggered access and lets only the accessible partner fund household costs', () => {
    const modelOptions = options()
    modelOptions.inputs.household.relationshipStatus = 'couple'
    modelOptions.inputs.people = [
      person('older', '1965-01-01'),
      person('younger', '1966-11-15'),
    ]
    modelOptions.inputs.expenses = [
      { id: 'living', name: 'Living', annualAmount: 1_200 },
    ]
    modelOptions.startingState.people = [
      startingPerson('older', 250),
      startingPerson('younger', 10_000),
    ]

    const result = simulateRetirement(modelOptions)
    const month = result.months[0]!

    expect(month.people.map((state) => state.superAccessibleForEndOfMonth)).toEqual([
      true, false,
    ])
    expect(month.withdrawals).toEqual([
      {
        accountType: 'retirement_phase_super',
        personId: 'older',
        amount: 100,
      },
    ])
    expect(month.people[1]!.closingAccumulationSuperBalanceNominal).toBe(10_000)
  })

  it('keeps transfer-balance-cap excess in accessible accumulation phase', () => {
    const modelOptions = options()
    modelOptions.inputs.people = [person('person-a', '1965-01-01')]
    modelOptions.startingState.people = [startingPerson('person-a', 2_500_000)]

    const month = simulateRetirement(modelOptions).months[0]!

    expect(month.people[0]).toMatchObject({
      retirementPhaseCommencedThisMonth: true,
      closingRetirementPhaseSuperBalanceNominal: 2_100_000,
      closingAccumulationSuperBalanceNominal: 400_000,
    })
  })

  it('applies investment return before an end-of-month withdrawal', () => {
    const modelOptions = options()
    modelOptions.inputs.assumptions.nonSuperNominalReturnAfterTaxFees = 0.12
    modelOptions.inputs.expenses = [
      { id: 'living', name: 'Living', annualAmount: 1_200 },
    ]
    modelOptions.startingState.nonSuperInvestmentsBalanceNominal = 100

    const month = simulateRetirement(modelOptions).months[0]!

    // $100 earns the independently calculated effective monthly return of
    // $0.9488792934583046 before the $100 month-end expense is withdrawn.
    expect(month.nonSuperInvestmentReturnNominal).toBeCloseTo(
      0.9488792934583046,
      14,
    )
    expect(month.closingNonSuperBalanceNominal).toBeCloseTo(
      0.9488792934583046,
      14,
    )
  })

  it('does not give a mid-month newly accessible balance a retrospective retirement-phase return', () => {
    const modelOptions = options()
    modelOptions.inputs.assumptions.superAccumulationNominalReturnAfterTaxFees =
      0.12
    modelOptions.inputs.assumptions.superRetirementNominalReturnAfterTaxFees =
      0.24
    modelOptions.inputs.people = [person('person-a', '1966-08-17')]
    modelOptions.startingState.people = [startingPerson('person-a', 1_200)]

    const month = simulateRetirement(modelOptions).months[0]!

    expect(month.people[0]).toMatchObject({
      superAccessibleAtOpening: false,
      superAccessibleForEndOfMonth: true,
      retirementPhaseCommencedThisMonth: true,
      retirementPhaseReturnNominal: 0,
      closingAccumulationSuperBalanceNominal: 0,
    })
    // The full month uses the 12% accumulation return: $1,200 becomes
    // $1,211.3865515215 before moving into retirement phase.
    expect(
      month.people[0]!.closingRetirementPhaseSuperBalanceNominal,
    ).toBeCloseTo(1_211.3865515215, 10)
  })
})

describe('simulateRetirement mortgages', () => {
  it('continues normal mortgage amortisation and funds its cash outflow', () => {
    const modelOptions = options()
    modelOptions.inputs.debts = [mortgage()]
    modelOptions.startingState.debts = [
      { debtId: 'mortgage', principalBalanceNominal: 1_000 },
    ]
    modelOptions.startingState.nonSuperInvestmentsBalanceNominal = 500

    const month = simulateRetirement(modelOptions).months[0]!

    expect(month.debts[0]).toMatchObject({
      interestNominal: 10,
      repaymentExcludingFeesNominal: 110,
      feesNominal: 10,
      closingPrincipalBalanceNominal: 900,
    })
    expect(month.closingNonSuperBalanceNominal).toBe(380)
  })

  it('reports an unfunded full-principal payoff before super access', () => {
    const modelOptions = options()
    modelOptions.inputs.debts = [
      mortgage({
        mortgageAtRetirement: 'pay_off',
        minimumRingfencedOffsetBalance: 100,
      }),
    ]
    modelOptions.startingState.debts = [
      { debtId: 'mortgage', principalBalanceNominal: 1_000 },
    ]
    modelOptions.startingState.nonSuperInvestmentsBalanceNominal = 600
    modelOptions.startingState.people = [startingPerson('person-a', 2_000)]

    const result = simulateRetirement(modelOptions)
    const month = result.months[0]!

    expect(month.openingMortgagePayoffRequiredNominal).toBe(1_000)
    expect(month.openingMortgagePayoffFundedNominal).toBe(600)
    expect(month.openingMortgagePayoffUnfundedNominal).toBe(400)
    expect(month.ringfencedOffsetEmergencyCashNominal).toBe(100)
    expect(result.firstUnfundedMonth).toBe('2026-08-01')
  })

  it('applies an opening payoff before that month investment return', () => {
    const modelOptions = options()
    modelOptions.inputs.assumptions.nonSuperNominalReturnAfterTaxFees = 0.12
    modelOptions.inputs.debts = [mortgage({ mortgageAtRetirement: 'pay_off' })]
    modelOptions.startingState.debts = [
      { debtId: 'mortgage', principalBalanceNominal: 1_000 },
    ]
    modelOptions.startingState.nonSuperInvestmentsBalanceNominal = 1_100

    const month = simulateRetirement(modelOptions).months[0]!

    expect(month.openingMortgagePayoffFundedNominal).toBe(1_000)
    // Only the $100 remaining after payoff earns the monthly return.
    expect(month.nonSuperInvestmentReturnNominal).toBeCloseTo(
      0.9488792934583046,
      14,
    )
    expect(month.closingNonSuperBalanceNominal).toBeCloseTo(
      100.9488792934583,
      12,
    )
  })

  it('allows super accessible at retirement opening to fund payoff', () => {
    const modelOptions = options()
    modelOptions.inputs.people = [person('person-a', '1965-01-01')]
    modelOptions.inputs.debts = [mortgage({ mortgageAtRetirement: 'pay_off' })]
    modelOptions.startingState.people = [startingPerson('person-a', 1_200)]
    modelOptions.startingState.debts = [
      { debtId: 'mortgage', principalBalanceNominal: 1_000 },
    ]

    const month = simulateRetirement(modelOptions).months[0]!

    expect(month.openingMortgagePayoffFundedNominal).toBe(1_000)
    expect(month.openingMortgagePayoffUnfundedNominal).toBe(0)
    expect(month.people[0]!.closingRetirementPhaseSuperBalanceNominal).toBe(200)
    expect(month.debts[0]).toMatchObject({
      interestNominal: 0,
      repaymentExcludingFeesNominal: 0,
      feesNominal: 0,
      closingPrincipalBalanceNominal: 0,
    })
  })

  it('does not use super that becomes accessible later in retirement month for opening payoff', () => {
    const modelOptions = options()
    modelOptions.inputs.people = [person('person-a', '1966-08-17')]
    modelOptions.inputs.debts = [mortgage({ mortgageAtRetirement: 'pay_off' })]
    modelOptions.startingState.people = [startingPerson('person-a', 1_200)]
    modelOptions.startingState.debts = [
      { debtId: 'mortgage', principalBalanceNominal: 1_000 },
    ]

    const month = simulateRetirement(modelOptions).months[0]!

    expect(month.people[0]!.superAccessibleAtOpening).toBe(false)
    expect(month.people[0]!.superAccessibleForEndOfMonth).toBe(true)
    expect(month.openingMortgagePayoffFundedNominal).toBe(0)
    expect(month.openingMortgagePayoffUnfundedNominal).toBe(1_000)
  })

  it('allows same-month newly accessible super to fund end-of-month expenses but not opening payoff', () => {
    const modelOptions = options()
    modelOptions.inputs.people = [person('person-a', '1966-08-17')]
    modelOptions.inputs.debts = [mortgage({ mortgageAtRetirement: 'pay_off' })]
    modelOptions.inputs.expenses = [
      { id: 'living', name: 'Living', annualAmount: 1_200 },
    ]
    modelOptions.startingState.people = [startingPerson('person-a', 1_200)]
    modelOptions.startingState.debts = [
      { debtId: 'mortgage', principalBalanceNominal: 1_000 },
    ]

    const month = simulateRetirement(modelOptions).months[0]!

    expect(month.openingMortgagePayoffFundedNominal).toBe(0)
    expect(month.openingMortgagePayoffUnfundedNominal).toBe(1_000)
    expect(month.withdrawals).toEqual([
      {
        accountType: 'retirement_phase_super',
        personId: 'person-a',
        amount: 100,
      },
    ])
  })

  it('generates no payments or fees after a continued mortgage is repaid', () => {
    const modelOptions = options()
    modelOptions.projectionEndDate = '2026-09-01'
    modelOptions.inputs.debts = [
      mortgage({
        currentPrincipalBalance: 50,
        scheduledMonthlyRepaymentExcludingFees: 110,
      }),
    ]
    modelOptions.startingState.debts = [
      { debtId: 'mortgage', principalBalanceNominal: 50 },
    ]
    modelOptions.startingState.nonSuperInvestmentsBalanceNominal = 100

    const result = simulateRetirement(modelOptions)

    expect(result.months[0]!.mortgageCashOutflowNominal).toBe(60.5)
    expect(result.months[1]!.debts[0]).toMatchObject({
      interestNominal: 0,
      repaymentExcludingFeesNominal: 0,
      feesNominal: 0,
    })
  })

  it('accrues mortgage interest on opening principal before scheduled repayment', () => {
    const modelOptions = options()
    modelOptions.projectionEndDate = '2026-09-01'
    modelOptions.inputs.debts = [mortgage({ annualFees: 0 })]
    modelOptions.startingState.debts = [
      { debtId: 'mortgage', principalBalanceNominal: 1_000 },
    ]
    modelOptions.startingState.nonSuperInvestmentsBalanceNominal = 500

    const result = simulateRetirement(modelOptions)

    expect(result.months[0]!.debts[0]).toMatchObject({
      openingPrincipalBalanceNominal: 1_000,
      interestNominal: 10,
      closingPrincipalBalanceNominal: 900,
    })
    expect(result.months[1]!.debts[0]).toMatchObject({
      openingPrincipalBalanceNominal: 900,
      interestNominal: 9,
      closingPrincipalBalanceNominal: 799,
    })
  })
})

describe('simulateRetirement pension and feasibility', () => {
  it('starts Age Pension in the month age eligibility is reached', () => {
    const modelOptions = options()
    modelOptions.projectionEndDate = '2026-09-01'
    modelOptions.inputs.household.assumeAgePensionResidenceEligible = true
    modelOptions.inputs.people = [person('person-a', '1959-09-15')]
    modelOptions.startingState.people = [
      startingPerson('person-a', 0, { retirementPhaseCommenced: true }),
    ]

    const result = simulateRetirement(modelOptions)

    expect(result.months[0]!.agePensionIncomeNominal).toBe(0)
    expect(result.months[1]!.agePensionIncomeNominal).toBeCloseTo(2_601.95, 10)
    expect(result.warnings.map(({ code }) => code)).toContain(
      'AGE_PENSION_TAX_APPROXIMATED',
    )
  })

  it('is infeasible when an intermediate month is unfunded despite inaccessible assets', () => {
    const modelOptions = options()
    modelOptions.projectionEndDate = '2026-11-01'
    modelOptions.inputs.people = [person('person-a', '1966-11-15')]
    modelOptions.inputs.expenses = [
      { id: 'living', name: 'Living', annualAmount: 1_200 },
    ]
    modelOptions.startingState.nonSuperInvestmentsBalanceNominal = 50
    modelOptions.startingState.people = [startingPerson('person-a', 1_000_000)]

    const result = simulateRetirement(modelOptions)

    expect(result.firstUnfundedMonth).toBe('2026-08-01')
    expect(result.endingInvestableAssetsNominal).toBeGreaterThan(999_000)
    expect(result.feasible).toBe(false)
  })

  it('meets a zero target ending balance when all cash flows are funded', () => {
    const result = simulateRetirement(options())

    expect(result.targetEndingBalanceNominal).toBe(0)
    expect(result.targetEndingBalanceMet).toBe(true)
    expect(result.feasible).toBe(true)
  })

  it('reports failure to meet a positive target ending balance', () => {
    const modelOptions = options()
    modelOptions.inputs.assumptions.targetEndingBalanceReal = 200
    modelOptions.startingState.nonSuperInvestmentsBalanceNominal = 100

    const result = simulateRetirement(modelOptions)

    expect(result.allRequiredCashFlowsFunded).toBe(true)
    expect(result.endingInvestableAssetsNominal).toBe(100)
    expect(result.targetEndingBalanceMet).toBe(false)
    expect(result.feasible).toBe(false)
  })

  it('keeps ring-fenced offset untouched throughout the simulation', () => {
    const modelOptions = options()
    modelOptions.projectionEndDate = '2026-10-01'
    modelOptions.inputs.debts = [
      mortgage({ minimumRingfencedOffsetBalance: 400 }),
    ]
    modelOptions.inputs.expenses = [
      { id: 'living', name: 'Living', annualAmount: 1_200 },
    ]
    modelOptions.startingState.nonSuperInvestmentsBalanceNominal = 1_000
    modelOptions.startingState.debts = [
      { debtId: 'mortgage', principalBalanceNominal: 1_000 },
    ]

    const result = simulateRetirement(modelOptions)

    expect(
      result.months.map(
        ({ ringfencedOffsetEmergencyCashNominal }) =>
          ringfencedOffsetEmergencyCashNominal,
      ),
    ).toEqual([400, 400, 400])
    expect(result.months[0]!.withdrawals[0]).toMatchObject({
      accountType: 'non_super',
    })
  })

  it('never offers ring-fenced offset cash to withdrawal allocation', () => {
    const modelOptions = options()
    modelOptions.inputs.debts = [
      mortgage({
        currentPrincipalBalance: 1,
        scheduledMonthlyRepaymentExcludingFees: 1,
        annualInterestRate: 0,
        annualFees: 0,
        minimumRingfencedOffsetBalance: 400,
      }),
    ]
    modelOptions.inputs.expenses = [
      { id: 'living', name: 'Living', annualAmount: 1_200 },
    ]
    modelOptions.startingState.nonSuperInvestmentsBalanceNominal = 50
    modelOptions.startingState.debts = [
      { debtId: 'mortgage', principalBalanceNominal: 0 },
    ]

    const month = simulateRetirement(modelOptions).months[0]!

    expect(month.ringfencedOffsetEmergencyCashNominal).toBe(400)
    expect(month.amountFundedByWithdrawalsNominal).toBe(50)
    expect(month.unfundedCashFlowNominal).toBe(50)
    expect(month.closingNonSuperBalanceNominal).toBe(0)
  })
})
