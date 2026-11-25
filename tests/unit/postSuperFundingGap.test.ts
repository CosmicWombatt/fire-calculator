import { describe, expect, it } from 'vitest'

import { createZeroFireNonSuperState } from '../../src/model/fireInfrastructureState'
import {
  calculatePostSuperFundingGap,
  evaluatePostSuperFundingGapCandidate,
  type PostSuperFundingGapInput,
} from '../../src/model/postSuperFundingGap'
import { simulateRetirement } from '../../src/model/retirementSimulation'
import type { FireInputs, MortgageInput, PersonInputs } from '../../src/types/inputs'

function person(id: string, dateOfBirth: string): PersonInputs {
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

function input(
  overrides: Partial<PostSuperFundingGapInput> = {},
): PostSuperFundingGapInput {
  const people = [person('older', '1960-01-01')]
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
    people,
    nonSuper: {
      balance: 0,
      ownershipShareByPerson: Object.fromEntries(people.map((person) => [person.id, 1 / people.length])),
      futureAdditionsOwnershipShareByPerson: Object.fromEntries(people.map((person) => [person.id, 1 / people.length])),
    },
    expenses: [],
    debts: [],
  }

  return {
    inputs,
    candidateRetirementMonth: '2026-08-01',
    projectionEndDate: '2026-08-01',
    retirementStartingState: {
      nonSuperInvestmentsBalanceNominal: 999_999,
      people: people.map(({ id }) => ({
        personId: id,
        accumulationSuperBalanceNominal: 0,
        retirementPhaseSuperBalanceNominal: 0,
        retirementPhaseCommenced: false,
      })),
      debts: [],
    },
    ...overrides,
  }
}

function mortgage(overrides: Partial<MortgageInput> = {}): MortgageInput {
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
    prioritiseOffsetDuringAccumulation: overrides.mortgageAtRetirement === 'pay_off',
    mortgageAtRetirement: 'continue_repayments',
    ...overrides,
    currentOffsetBalance: overrides.currentOffsetBalance ?? 0,
  }
}

function inputWithRetainedOffset(
  dateOfBirth = '1966-10-15',
  mortgageAtRetirement: MortgageInput['mortgageAtRetirement'] = 'continue_repayments',
): PostSuperFundingGapInput {
  const model = input({ projectionEndDate: '2027-12-01' })
  model.inputs.people = [person('older', dateOfBirth)]
  model.inputs.nonSuper.balance = 3_000
  model.inputs.nonSuper.currentUnrealisedCapitalGain = 1_200
  model.inputs.debts = [mortgage({
    currentPrincipalBalance: 10_000,
    scheduledMonthlyRepaymentExcludingFees: 1_000,
    annualInterestRate: 0.06,
    annualFees: 0,
    currentOffsetBalance: 10_000,
    minimumRingfencedOffsetBalance: 5_000,
    prioritiseOffsetDuringAccumulation: true,
    mortgageAtRetirement,
    debtRecycling: {
      enabled: true,
      currentDeductibleDebt: 2_000,
      currentDebtRecycledInvestmentsBalance: 3_000,
      ownershipShareByPerson: { older: 1 },
    },
  })]
  model.retirementStartingState.nonSuperInvestmentsBalanceNominal = 3_000
  model.retirementStartingState.debts = [{
    debtId: 'mortgage',
    principalBalanceNominal: 10_000,
    mortgageExcessOffsetNominal: 5_000,
  }]
  return model
}

describe('calculatePostSuperFundingGap', () => {
  it('assigns positive trial capital at first access to the future owner', () => {
    const model = input()
    model.inputs.household.relationshipStatus = 'couple'
    model.inputs.people = [person('a', '1960-01-01'), person('b', '1960-01-01')]
    model.inputs.nonSuper = {
      balance: 0,
      ownershipShareByPerson: { a: 1, b: 0 },
      futureAdditionsOwnershipShareByPerson: { a: 0, b: 1 },
    }
    model.retirementStartingState.people = model.inputs.people.map(({ id }) => ({
      ...model.retirementStartingState.people[0]!,
      personId: id,
    }))

    const result = evaluatePostSuperFundingGapCandidate(model, 100_000)

    expect(result.adjustmentApplied).toBe(true)
    expect(result.simulation!.months[0]!.openingNonSuperBalanceByPersonNominal).toEqual({ a: 0, b: 100_000 })
  })

  it('calculates a positive funding gap from the normalised zero baseline', () => {
    const model = input()
    model.inputs.expenses = [
      { id: 'living', name: 'Living', annualAmount: 1_200 },
    ]

    const result = calculatePostSuperFundingGap(model)

    expect(result.normalisedFirstAccessState.nonSuperInvestmentsBalanceNominal).toBe(0)
    expect(result.postSuperFundingGapAtFirstAccess).toBe(100)
  })

  it('starts an end-of-month solve after returns but before that month cash flows', () => {
    const model = input()
    model.inputs.people = [person('older', '1966-08-15')]
    model.inputs.expenses = [
      { id: 'living', name: 'Living', annualAmount: 1_200 },
    ]
    model.retirementStartingState.people[0]!.accumulationSuperBalanceNominal = 50

    const result = calculatePostSuperFundingGap(model)

    expect(result.firstAccessibleSuperPointAtCandidate).toMatchObject({
      month: '2026-08-01',
      instant: 'end_of_month',
      returnPeriodsFromCandidateStart: 1,
    })
    expect(result.normalisedFirstAccessState.people[0]).toMatchObject({
      accumulationSuperBalanceNominal: 0,
      retirementPhaseSuperBalanceNominal: 50,
      retirementPhaseCommenced: true,
    })
    expect(result.postSuperFundingGapAtFirstAccess).toBe(50)
  })

  it('applies the access-month accumulation return before the end-of-month access instant', () => {
    const model = input()
    model.inputs.people = [person('older', '1966-08-15')]
    model.inputs.assumptions.superNominalReturnAfterFeesBeforeTax = 0.12
    model.inputs.assumptions.incomeReturnShare = 1
    model.retirementStartingState.people[0]!.accumulationSuperBalanceNominal = 100

    const state = calculatePostSuperFundingGap(model).normalisedFirstAccessState

    // Accumulation super pays 15% tax on the income return, so this is
    // independently calculated as 100 * 1.102^(1/12). Retirement-phase
    // return must not apply retroactively to the newly accessible balance.
    expect(state.people[0]!.retirementPhaseSuperBalanceNominal).toBeCloseTo(
      100 * 1.102 ** (1 / 12),
      12,
    )
    expect(state.people[0]!.accumulationSuperBalanceNominal).toBe(0)
  })

  it('is independent of the candidate household non-super surplus', () => {
    const wealthyCandidate = input()
    wealthyCandidate.inputs.expenses = [
      { id: 'living', name: 'Living', annualAmount: 1_200 },
    ]
    const lessWealthyCandidate = structuredClone(wealthyCandidate)
    lessWealthyCandidate.retirementStartingState.nonSuperInvestmentsBalanceNominal = 1

    expect(
      calculatePostSuperFundingGap(wealthyCandidate).postSuperFundingGapAtFirstAccess,
    ).toBe(100)
    expect(
      calculatePostSuperFundingGap(lessWealthyCandidate)
        .postSuperFundingGapAtFirstAccess,
    ).toBe(100)
  })

  it('returns exactly zero when zero capital is sufficient and nothing is removable', () => {
    expect(calculatePostSuperFundingGap(input()).postSuperFundingGapAtFirstAccess).toBe(0)
  })

  it('preserves a negative funding gap', () => {
    const model = input()
    model.retirementStartingState.people[0]!.accumulationSuperBalanceNominal = 100

    expect(calculatePostSuperFundingGap(model).postSuperFundingGapAtFirstAccess).toBe(-100)
  })

  it('does not allow a negative removal to consume ring-fenced cash', () => {
    const model = input()
    const debt = mortgage({
      currentPrincipalBalance: 0,
      minimumRingfencedOffsetBalance: 500,
    })
    model.inputs.debts = [debt]
    model.retirementStartingState.people[0]!.accumulationSuperBalanceNominal = 100
    model.retirementStartingState.debts = [
      { debtId: debt.id, principalBalanceNominal: 0 },
    ]

    const result = calculatePostSuperFundingGap(model)
    const excessiveRemoval = evaluatePostSuperFundingGapCandidate(model, -101)

    expect(result.postSuperFundingGapAtFirstAccess).toBe(-100)
    expect(excessiveRemoval).toMatchObject({
      adjustmentApplied: false,
      removalWithdrawals: [],
      feasible: false,
    })
  })

  it('splits negative removal across accessible accounts in policy order', () => {
    const model = input()
    model.retirementStartingState = { ...model.retirementStartingState, people: [{
      personId: 'older',
      accumulationSuperBalanceNominal: 40,
      retirementPhaseSuperBalanceNominal: 60,
      retirementPhaseCommenced: true,
    }] }

    const result = calculatePostSuperFundingGap(model)

    expect(result.postSuperFundingGapAtFirstAccess).toBe(-100)
    expect(result.solutionEvaluation.removalWithdrawals).toEqual([
      {
        accountType: 'retirement_phase_super',
        personId: 'older',
        amount: 60,
      },
      {
        accountType: 'accessible_accumulation_super',
        personId: 'older',
        amount: 40,
      },
    ])
  })

  it('cannot remove an inaccessible younger partner super balance', () => {
    const model = input()
    model.inputs.household.relationshipStatus = 'couple'
    model.inputs.people.push(person('younger', '1967-08-15'))
    model.inputs.nonSuper.ownershipShareByPerson = { older: 1, younger: 0 }
    model.inputs.nonSuper.futureAdditionsOwnershipShareByPerson = { older: 1, younger: 0 }
    model.retirementStartingState.people = [
      {
        personId: 'older',
        accumulationSuperBalanceNominal: 50,
        retirementPhaseSuperBalanceNominal: 0,
        retirementPhaseCommenced: false,
      },
      {
        personId: 'younger',
        accumulationSuperBalanceNominal: 1_000,
        retirementPhaseSuperBalanceNominal: 0,
        retirementPhaseCommenced: false,
      },
    ]

    expect(calculatePostSuperFundingGap(model).postSuperFundingGapAtFirstAccess).toBe(-50)
  })

  it('requires liquidity for an intermediate month before younger-spouse access', () => {
    const model = input()
    model.inputs.household.relationshipStatus = 'couple'
    model.inputs.people = [
      person('older', '1960-01-01'),
      person('younger', '1966-09-15'),
    ]
    model.inputs.nonSuper.ownershipShareByPerson = { older: 1, younger: 0 }
    model.inputs.nonSuper.futureAdditionsOwnershipShareByPerson = { older: 1, younger: 0 }
    model.inputs.expenses = [
      { id: 'living', name: 'Living', annualAmount: 1_200 },
    ]
    model.projectionEndDate = '2026-09-01'
    model.retirementStartingState.people = [
      {
        personId: 'older',
        accumulationSuperBalanceNominal: 0,
        retirementPhaseSuperBalanceNominal: 0,
        retirementPhaseCommenced: false,
      },
      {
        personId: 'younger',
        accumulationSuperBalanceNominal: 1_000,
        retirementPhaseSuperBalanceNominal: 0,
        retirementPhaseCommenced: false,
      },
    ]

    const result = calculatePostSuperFundingGap(model)

    // August must be funded despite $1,000 becoming accessible in September.
    expect(result.postSuperFundingGapAtFirstAccess).toBe(100)
    expect(evaluatePostSuperFundingGapCandidate(model, 99).feasible).toBe(false)
    expect(evaluatePostSuperFundingGapCandidate(model, 100).feasible).toBe(true)
  })

  it('requires the target ending balance independently of monthly liquidity', () => {
    const model = input()
    model.inputs.assumptions.targetEndingBalanceReal = 250

    const belowTarget = evaluatePostSuperFundingGapCandidate(model, 249)
    const atTarget = evaluatePostSuperFundingGapCandidate(model, 250)

    expect(belowTarget.simulation).toMatchObject({
      allRequiredCashFlowsFunded: true,
      targetEndingBalanceMet: false,
    })
    expect(belowTarget.feasible).toBe(false)
    expect(atTarget.simulation).toMatchObject({
      allRequiredCashFlowsFunded: true,
      targetEndingBalanceMet: true,
    })
    expect(atTarget.feasible).toBe(true)
    expect(calculatePostSuperFundingGap(model).postSuperFundingGapAtFirstAccess).toBe(250)
  })

  it('includes later younger-spouse super in post-access feasibility', () => {
    const model = input()
    model.inputs.household.relationshipStatus = 'couple'
    model.inputs.people = [
      person('older', '1960-01-01'),
      person('younger', '1966-09-15'),
    ]
    model.inputs.nonSuper.ownershipShareByPerson = { older: 1, younger: 0 }
    model.inputs.nonSuper.futureAdditionsOwnershipShareByPerson = { older: 1, younger: 0 }
    model.inputs.expenses = [
      { id: 'living', name: 'Living', annualAmount: 1_200 },
    ]
    model.projectionEndDate = '2026-10-01'
    model.retirementStartingState.people = [
      {
        personId: 'older',
        accumulationSuperBalanceNominal: 100,
        retirementPhaseSuperBalanceNominal: 0,
        retirementPhaseCommenced: false,
      },
      {
        personId: 'younger',
        accumulationSuperBalanceNominal: 200,
        retirementPhaseSuperBalanceNominal: 0,
        retirementPhaseCommenced: false,
      },
    ]

    expect(calculatePostSuperFundingGap(model).postSuperFundingGapAtFirstAccess).toBe(0)
  })

  it('allows Age Pension to materially lower the required gap', () => {
    const withoutPension = input()
    withoutPension.inputs.people = [person('older', '1959-08-15')]
    withoutPension.retirementStartingState.people[0]!.personId = 'older'
    withoutPension.inputs.expenses = [
      { id: 'living', name: 'Living', annualAmount: 1_200 },
    ]
    const withPension = structuredClone(withoutPension)
    withPension.inputs.household.assumeAgePensionResidenceEligible = true

    expect(calculatePostSuperFundingGap(withoutPension).postSuperFundingGapAtFirstAccess).toBe(100)
    expect(calculatePostSuperFundingGap(withPension).postSuperFundingGapAtFirstAccess).toBe(0)
  })

  it('includes post-access continued mortgage payments', () => {
    const model = input()
    const debt = mortgage()
    model.inputs.debts = [debt]
    model.retirementStartingState.debts = [
      { debtId: debt.id, principalBalanceNominal: 1_000 },
    ]

    expect(calculatePostSuperFundingGap(model).postSuperFundingGapAtFirstAccess).toBe(120)
  })

  it('carries the bridge mortgage state into later first access', () => {
    const model = inputWithRetainedOffset()
    const result = calculatePostSuperFundingGap(model)

    expect(result.firstAccessibleSuperPointAtCandidate).toMatchObject({
      month: '2026-10-01',
      instant: 'end_of_month',
      returnPeriodsFromCandidateStart: 3,
    })
    const debt = result.normalisedFirstAccessState.debts[0]!
    expect(debt).toMatchObject({
      debtId: 'mortgage',
      principalBalanceNominal: 8_000,
      mortgageExcessOffsetNominal: 3_000,
    })
    const bridge = simulateRetirement({
      inputs: model.inputs,
      retirementStartDate: model.candidateRetirementMonth,
      projectionEndDate: '2026-10-01',
      startingState: {
        ...model.retirementStartingState,
        nonSuperInvestmentsBalanceNominal: 0,
        nonSuperBalanceByPersonNominal: { older: 0 },
        fireNonSuperState: createZeroFireNonSuperState(['older']),
      },
      enableProgressiveInvestmentTaxShadow: false,
    })
    expect(debt.debtCharacterState).toEqual(bridge.months[2]!.debts[0]!.openingDebtCharacterState)
    expect(debt.debtCharacterState!.privateDebtNominal + debt.debtCharacterState!.deductibleDebtNominal).toBe(8_000)
  })

  it('uses retained excess offset to fund repayments from later first access', () => {
    const result = calculatePostSuperFundingGap(inputWithRetainedOffset())

    // Offset releases cover October through December. Capital funds January through May.
    expect(result.postSuperFundingGapAtFirstAccess).toBe(5_000)
  })

  it('starts later first access with zero pools and adds trial capital to the ordinary pool', () => {
    const model = inputWithRetainedOffset()
    const result = calculatePostSuperFundingGap(model)

    expect(result.normalisedFirstAccessState.fireNonSuperState).toBeDefined()
    const zeroState = createZeroFireNonSuperState(['older'])
    expect(result.normalisedFirstAccessState.fireNonSuperState).toEqual(zeroState)
    const opening = result.solutionEvaluation.simulation!.months[0]!.openingFireNonSuperState
    expect(opening.debtRecycled.balanceByPersonNominal).toEqual({ older: 0 })
    expect(opening.debtRecycled.openingEmbeddedGainRemainingByPersonNominal).toEqual({ older: 0 })
    expect(opening.ordinary.openingEmbeddedGainRemainingByPersonNominal).toEqual({ older: 0 })
    expect(opening.ordinary.balanceByPersonNominal).toEqual({ older: 5_000 })

    const zeroTrial = evaluatePostSuperFundingGapCandidate(model, 0)
    expect(zeroTrial.simulation!.months[0]!.openingFireNonSuperState).toEqual(zeroState)
  })

  it('starts opening access with zero pools even without a supplied sub-ledger', () => {
    const model = inputWithRetainedOffset('1960-01-01')
    const result = calculatePostSuperFundingGap(model)

    expect(result.firstAccessibleSuperPointAtCandidate.instant).toBe('start_of_month')
    expect(result.normalisedFirstAccessState.fireNonSuperState).toBeDefined()
    const zeroState = createZeroFireNonSuperState(['older'])
    expect(result.normalisedFirstAccessState.fireNonSuperState).toEqual(zeroState)
    const zeroTrial = evaluatePostSuperFundingGapCandidate(model, 0)
    expect(zeroTrial.simulation!.months[0]!.openingFireNonSuperState).toEqual(zeroState)
  })

  it('carries the cleared mortgage state after a payoff before later first access', () => {
    const result = calculatePostSuperFundingGap(inputWithRetainedOffset('1966-10-15', 'pay_off'))

    expect(result.normalisedFirstAccessState.debts[0]).toMatchObject({
      debtId: 'mortgage',
      principalBalanceNominal: 0,
      mortgageExcessOffsetNominal: 0,
      debtCharacterState: {
        privateDebtNominal: 0,
        deductibleDebtNominal: 0,
      },
    })
  })

  it('carries the cleared payoff state when first access is later in the candidate month', () => {
    // The access-month row's opening character is the pre-payoff state, so
    // only the closing character is the cleared state MODEL §14.4 requires.
    const result = calculatePostSuperFundingGap(inputWithRetainedOffset('1966-08-15', 'pay_off'))

    expect(result.firstAccessibleSuperPointAtCandidate).toMatchObject({
      month: '2026-08-01',
      instant: 'end_of_month',
    })
    expect(result.normalisedFirstAccessState.debts[0]).toMatchObject({
      principalBalanceNominal: 0,
      mortgageExcessOffsetNominal: 0,
      debtCharacterState: {
        privateDebtNominal: 0,
        deductibleDebtNominal: 0,
        linkedDeductiblePrincipalNominal: 0,
      },
    })
    expect(result.postSuperFundingGapAtFirstAccess).toBe(0)
  })

  it('carries the opening mortgage state when first access is later in the candidate month', () => {
    const result = calculatePostSuperFundingGap(inputWithRetainedOffset('1966-08-15'))

    expect(result.normalisedFirstAccessState.debts[0]).toMatchObject({
      principalBalanceNominal: 10_000,
      mortgageExcessOffsetNominal: 5_000,
      debtCharacterState: {
        privateDebtNominal: 8_000,
        deductibleDebtNominal: 2_000,
        linkedDeductiblePrincipalNominal: 2_000,
      },
    })
    // Five releases cover August to December; capital funds January to May.
    expect(result.postSuperFundingGapAtFirstAccess).toBe(5_000)
  })

  it('lets opening-accessible super fund an opening mortgage payoff', () => {
    const model = input()
    const debt = mortgage({ mortgageAtRetirement: 'pay_off' })
    model.inputs.debts = [debt]
    model.retirementStartingState.people[0]!.accumulationSuperBalanceNominal = 1_000
    model.retirementStartingState.debts = [
      { debtId: debt.id, principalBalanceNominal: 500 },
    ]

    expect(calculatePostSuperFundingGap(model).postSuperFundingGapAtFirstAccess).toBe(-500)
  })

  it('is monotonic across withdrawal, pension, and accessibility transitions', () => {
    const model = input()
    model.inputs.people = [person('older', '1959-08-15')]
    model.inputs.household.assumeAgePensionResidenceEligible = true
    model.inputs.expenses = [
      { id: 'living', name: 'Living', annualAmount: 30_000 },
    ]
    model.projectionEndDate = '2026-10-01'
    model.retirementStartingState.people[0]!.accumulationSuperBalanceNominal = 2_000

    const candidates = [-2_001, -2_000, -1_000, 0, 1_000, 5_000]
    const feasibility = candidates.map(
      (x) => evaluatePostSuperFundingGapCandidate(model, x).feasible,
    )
    const firstFeasible = feasibility.indexOf(true)

    expect(firstFeasible).toBeGreaterThanOrEqual(0)
    expect(feasibility.slice(firstFeasible)).toEqual(
      feasibility.slice(firstFeasible).map(() => true),
    )
  })

  it('remains monotonic across the Age Pension homeowner asset threshold', () => {
    const model = input()
    model.inputs.people = [person('older', '1959-08-15')]
    model.inputs.household.assumeAgePensionResidenceEligible = true
    model.inputs.expenses = [
      { id: 'living', name: 'Living', annualAmount: 40_000 },
    ]
    model.inputs.assumptions.targetEndingBalanceReal = 334_000
    model.projectionEndDate = '2026-09-01'
    model.retirementStartingState.people[0]!.accumulationSuperBalanceNominal =
      332_500

    // Added x crosses the $333,000 single-homeowner assets threshold. These
    // are direct predicate observations, not values generated by the solver.
    const candidates = [0, 499, 500, 501, 1_000, 5_000, 20_000]
    const observations = candidates.map((x) => ({
      x,
      feasible: evaluatePostSuperFundingGapCandidate(model, x).feasible,
    }))

    expect(observations.some(({ feasible }) => !feasible)).toBe(true)
    expect(observations.some(({ feasible }) => feasible)).toBe(true)

    for (let index = 0; index < observations.length - 1; index += 1) {
      if (observations[index]!.feasible) {
        expect(observations[index + 1]!.feasible).toBe(true)
      }
    }
  })
})
