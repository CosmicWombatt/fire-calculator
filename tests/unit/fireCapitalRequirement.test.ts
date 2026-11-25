import { describe, expect, it } from 'vitest'

import {
  calculateFireCapitalRequirement,
  type FireCapitalRequirementInput,
} from '../../src/model/fireCapitalRequirement'
import type { FireInputs, MortgageInput, PersonInputs } from '../../src/types/inputs'
import type { FireCapitalRequirement } from '../../src/types/result'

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

function input(dateOfBirth = '1960-01-01'): FireCapitalRequirementInput {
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
      nonSuperNominalReturnAfterFeesBeforeTax: 0,
      superNominalReturnAfterFeesBeforeTax: 0,
      incomeReturnShare: 0,
      frankingCreditRate: 0,
      targetAge: 100,
      targetEndingBalanceReal: 0,
      retirementCashReserveMonths: 0,
      additionalWorkAfterFireMonths: 0,
    },
    people: [modelPerson],
    nonSuper: {
      balance: 0,
      ownershipShareByPerson: { "person-a": 1 },
      futureAdditionsOwnershipShareByPerson: { "person-a": 1 },
    },
    expenses: [],
    debts: [],
  }

  return {
    inputs,
    candidateRetirementMonth: '2026-08-01',
    projectionEndDate: '2026-08-01',
    retirementStartingState: {
      nonSuperInvestmentsBalanceNominal: 500_000,
      people: [
        {
          personId: modelPerson.id,
          accumulationSuperBalanceNominal: 0,
          retirementPhaseSuperBalanceNominal: 0,
          retirementPhaseCommenced: false,
        },
      ],
      debts: [],
    },
  }
}

function mortgage(): MortgageInput {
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
    prioritiseOffsetDuringAccumulation: false,
    mortgageAtRetirement: 'continue_repayments',
  }
}

describe('calculateFireCapitalRequirement', () => {
  it.each([
    { strategy: 'no mortgage', principal: 0, mortgageCapital: 0, total: 800 },
    { strategy: 'continue_repayments', principal: 1_000, mortgageCapital: 960, total: 1_760 },
    { strategy: 'pay_off', principal: 500, mortgageCapital: 500, total: 1_300 },
  ] as const)('treats the whole horizon as pre-super with $strategy', ({
    strategy, principal, mortgageCapital, total,
  }) => {
    const model = input('1990-03-15')
    model.projectionEndDate = '2027-03-01'
    model.inputs.expenses = [{ id: 'living', name: 'Living', annualAmount: 1_200 }]
    if (strategy !== 'no mortgage') {
      const debt = { ...mortgage(), mortgageAtRetirement: strategy }
      model.inputs.debts = [debt]
      model.retirementStartingState.debts = [
        { debtId: debt.id, principalBalanceNominal: principal },
      ]
    }

    const result = calculateFireCapitalRequirement(model)

    expect(result.preSuperLivingCapitalAtFireNominal).toBe(800)
    expect(result.preSuperMortgageCapitalAtFireNominal).toBe(mortgageCapital)
    expect(result.postSuperFundingGapAtFirstAccessNominal).toBe(0)
    expect(result.positivePostSuperGapAtFirstAccessNominal).toBe(0)
    expect(result.positivePostSuperGapCapitalAtFireNominal).toBe(0)
    expect(result.analyticalTotalRequiredAccessibleCapitalAtFireNominal).toBe(total)
    expect(result.firstAccessibleSuperPointAtCandidate.month).toBe('2050-03-01')
    expect(result.postSuperFundingGapCalculation).toBeUndefined()
  })

  it('includes a positive post-super funding gap', () => {
    const model = input()
    model.inputs.expenses = [
      { id: 'living', name: 'Living', annualAmount: 1_200 },
    ]

    const result = calculateFireCapitalRequirement(model)

    expect(result.postSuperFundingGapAtFirstAccessNominal).toBe(100)
    expect(result.positivePostSuperGapCapitalAtFireNominal).toBe(100)
    expect(result.totalRequiredAccessibleCapitalAtFireNominal).toBe(100)
  })

  it('returns zero when the signed post-super gap is exactly zero', () => {
    const result = calculateFireCapitalRequirement(input())

    expect(result.postSuperFundingGapAtFirstAccessNominal).toBe(0)
    expect(result.positivePostSuperGapCapitalAtFireNominal).toBe(0)
    expect(result.totalRequiredAccessibleCapitalAtFireNominal).toBe(0)
  })

  it('keeps a negative gap signed but contributes zero capital at FIRE', () => {
    const model = input()
    model.retirementStartingState.people[0]!.accumulationSuperBalanceNominal = 100

    const result = calculateFireCapitalRequirement(model)

    expect(result.postSuperFundingGapAtFirstAccessNominal).toBe(-100)
    expect(result.postSuperFundingGapAtFirstAccessReal).toBe(-100)
    expect(result.positivePostSuperGapAtFirstAccessNominal).toBe(0)
    expect(result.positivePostSuperGapCapitalAtFireNominal).toBe(0)
    expect(result.totalRequiredAccessibleCapitalAtFireNominal).toBe(0)
  })

  it('uses zero discount periods for access at retirement opening', () => {
    const model = input()
    model.inputs.expenses = [
      { id: 'living', name: 'Living', annualAmount: 1_200 },
    ]
    model.inputs.assumptions.nonSuperNominalReturnAfterFeesBeforeTax = 1.1 ** 12 - 1
    model.inputs.assumptions.incomeReturnShare = 1

    const result = calculateFireCapitalRequirement(model)

    expect(result.firstAccessibleSuperPointAtCandidate.returnPeriodsFromCandidateStart).toBe(0)
    // Added capital at the opening earns the month's 10% return before the
    // $100 end-of-month expense. The $1 solver tolerance returns $91.
    expect(result.postSuperFundingGapAtFirstAccessNominal).toBe(91)
    expect(result.positivePostSuperGapCapitalAtFireNominal).toBe(91)
  })

  it('discounts one period for access later in the retirement month', () => {
    const model = input('1966-08-15')
    model.inputs.expenses = [
      { id: 'living', name: 'Living', annualAmount: 1_200 },
    ]
    model.inputs.assumptions.nonSuperNominalReturnAfterFeesBeforeTax = 1.1 ** 12 - 1
    model.inputs.assumptions.incomeReturnShare = 1

    const result = calculateFireCapitalRequirement(model)

    expect(result.firstAccessibleSuperPointAtCandidate.returnPeriodsFromCandidateStart).toBe(1)
    expect(result.postSuperFundingGapAtFirstAccessNominal).toBe(100)
    expect(result.positivePostSuperGapCapitalAtFireNominal).toBeCloseTo(
      90.9090909090909,
      12,
    )
  })

  it('discounts across all return periods to a later access month', () => {
    const model = input('1966-11-15')
    model.projectionEndDate = '2026-11-01'
    model.inputs.expenses = [
      {
        id: 'living',
        name: 'Living',
        annualAmount: 1_200,
        startDate: '2026-11-01',
      },
    ]
    model.inputs.assumptions.nonSuperNominalReturnAfterFeesBeforeTax = 1.1 ** 12 - 1
    model.inputs.assumptions.incomeReturnShare = 1

    const result = calculateFireCapitalRequirement(model)

    expect(result.firstAccessibleSuperPointAtCandidate.returnPeriodsFromCandidateStart).toBe(4)
    expect(result.postSuperFundingGapAtFirstAccessNominal).toBe(100)
    // Independently calculated as $100 / 1.1^4.
    expect(result.positivePostSuperGapCapitalAtFireNominal).toBeCloseTo(
      68.30134553650706,
      12,
    )
  })

  it('returns the exact additive living, mortgage, and post-access decomposition', () => {
    const model = input('1966-10-15')
    const debt = mortgage()
    model.projectionEndDate = '2026-10-01'
    model.inputs.expenses = [
      { id: 'living', name: 'Living', annualAmount: 1_200 },
    ]
    model.inputs.debts = [debt]
    model.retirementStartingState.debts = [
      { debtId: debt.id, principalBalanceNominal: 1_000 },
    ]

    const result = calculateFireCapitalRequirement(model)

    // August and September: 2 * $100 living and 2 * ($110 + $10) mortgage.
    // October post-access requirement: $100 living + $120 mortgage.
    expect(result.preSuperLivingCapitalAtFireNominal).toBe(200)
    expect(result.preSuperMortgageCapitalAtFireNominal).toBe(240)
    expect(result.positivePostSuperGapCapitalAtFireNominal).toBe(220)
    expect(result.totalRequiredAccessibleCapitalAtFireNominal).toBe(660)
    expect(result.totalRequiredAccessibleCapitalAtFireReal).toBe(660)

    const compatible: FireCapitalRequirement = result
    expect(compatible.totalRequiredAccessibleCapitalAtFireReal).toBe(660)
  })

  it('accounts for excess offset released before and after later super access', () => {
    const model = input('1966-10-15')
    model.projectionEndDate = '2027-12-01'
    model.inputs.nonSuper.balance = 3_000
    model.inputs.nonSuper.currentUnrealisedCapitalGain = 1_200
    model.inputs.debts = [{
      ...mortgage(),
      currentPrincipalBalance: 10_000,
      scheduledMonthlyRepaymentExcludingFees: 1_000,
      annualInterestRate: 0.06,
      annualFees: 0,
      currentOffsetBalance: 10_000,
      minimumRingfencedOffsetBalance: 5_000,
      prioritiseOffsetDuringAccumulation: true,
      debtRecycling: {
        enabled: true,
        currentDeductibleDebt: 2_000,
        currentDebtRecycledInvestmentsBalance: 3_000,
        ownershipShareByPerson: { 'person-a': 1 },
      },
    }]
    model.retirementStartingState.nonSuperInvestmentsBalanceNominal = 3_000
    model.retirementStartingState.debts = [{
      debtId: 'mortgage',
      principalBalanceNominal: 10_000,
      mortgageExcessOffsetNominal: 5_000,
    }]

    const result = calculateFireCapitalRequirement(model)

    expect(result.preSuperMortgageCapitalAtFireNominal).toBe(0)
    expect(result.preSuperLivingCapitalAtFireNominal).toBe(0)
    expect(result.positivePostSuperGapCapitalAtFireNominal).toBe(5_000)
    expect(result.totalRequiredAccessibleCapitalAtFireNominal).toBe(5_000)
  })

  it('does not let a negative post-access surplus reduce the pre-super bridge', () => {
    const model = input('1966-10-15')
    model.projectionEndDate = '2026-10-01'
    model.inputs.expenses = [
      { id: 'living', name: 'Living', annualAmount: 1_200 },
    ]
    model.retirementStartingState.people[0]!.accumulationSuperBalanceNominal = 1_000

    const result = calculateFireCapitalRequirement(model)

    expect(result.preSuperLivingCapitalAtFireNominal).toBe(200)
    expect(result.postSuperFundingGapAtFirstAccessNominal).toBe(-900)
    expect(result.positivePostSuperGapCapitalAtFireNominal).toBe(0)
    expect(result.totalRequiredAccessibleCapitalAtFireNominal).toBe(200)
  })

  it('keeps calculations nominal and converts only the returned real fields', () => {
    const model = input()
    model.candidateRetirementMonth = '2027-08-01'
    model.projectionEndDate = '2027-08-01'
    model.inputs.assumptions.inflation = 0.1
    model.inputs.expenses = [
      { id: 'living', name: 'Living', annualAmount: 1_200 },
    ]

    const result = calculateFireCapitalRequirement(model)

    // The as-of-real $100 monthly expense is $110 nominal one year later.
    expect(result.postSuperFundingGapAtFirstAccessNominal).toBe(110)
    expect(result.positivePostSuperGapCapitalAtFireNominal).toBe(110)
    expect(result.positivePostSuperGapCapitalAtFireReal).toBeCloseTo(100, 12)
    expect(result.totalRequiredAccessibleCapitalAtFireReal).toBeCloseTo(100, 12)
  })
})
