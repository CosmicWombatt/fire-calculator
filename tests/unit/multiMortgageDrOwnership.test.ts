import { describe, expect, it } from 'vitest'

import { buildAuthoritativeCapitalTrialState } from '../../src/model/authoritativeCapitalTrialState'
import {
  createFireMortgageDebtCharacterState,
  createFireNonSuperState,
  fireNonSuperBalanceByPerson,
} from '../../src/model/fireInfrastructureState'
import {
  commitFireRetirementNonSuperSale,
  planFireRetirementNonSuperSale,
  type FireRetirementSaleState,
} from '../../src/model/fireRetirementSale'
import { simulateRetirement, type RetirementStartingState } from '../../src/model/retirementSimulation'
import type { FireInputs, MortgageInput } from '../../src/types/inputs'

const people = [
  {
    id: 'you', dateOfBirth: '1950-01-01', superBalance: 0,
    annualSalaryExcludingSuper: 0, annualBonus: 0,
    annualSalarySacrifice: 0, annualTaxDeductions: 0,
    bonusQualifiesForSuper: false,
  },
  {
    id: 'partner', dateOfBirth: '1950-01-01', superBalance: 0,
    annualSalaryExcludingSuper: 0, annualBonus: 0,
    annualSalarySacrifice: 0, annualTaxDeductions: 0,
    bonusQualifiesForSuper: false,
  },
] as const

function debt(
  id: string,
  owner: Readonly<Record<string, number>>,
  rate: number,
  overrides: Partial<MortgageInput> = {},
): MortgageInput {
  return {
    id,
    name: id,
    type: 'mortgage',
    currentPrincipalBalance: 100_000,
    scheduledMonthlyRepaymentExcludingFees: Math.max(1, 100_000 * rate / 12),
    annualInterestRate: rate,
    annualFees: 0,
    repaymentType: 'principalAndInterest',
    currentOffsetBalance: 0,
    minimumRingfencedOffsetBalance: 0,
    prioritiseOffsetDuringAccumulation: false,
    mortgageAtRetirement: 'continue_repayments',
    debtRecycling: {
      enabled: true,
      currentDeductibleDebt: 100_000,
      currentDebtRecycledInvestmentsBalance: 100_000,
      ownershipShareByPerson: { ...owner },
    },
    ...overrides,
  }
}

function inputs(debts: MortgageInput[]): FireInputs {
  return {
    asOfDate: '2026-08-01',
    household: {
      relationshipStatus: 'couple',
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
      additionalWorkAfterFireMonths: 0,
      retirementCashReserveMonths: 0,
    },
    people: people.map((person) => ({ ...person })),
    nonSuper: {
      balance: 1_000_000,
      currentUnrealisedCapitalGain: 0,
      ownershipShareByPerson: { you: 0.5, partner: 0.5 },
      futureAdditionsOwnershipShareByPerson: { you: 0.5, partner: 0.5 },
    },
    expenses: [],
    debts,
  }
}

function startingState(modelInputs: FireInputs): RetirementStartingState {
  const fireNonSuperState = createFireNonSuperState(modelInputs)
  return {
    nonSuperInvestmentsBalanceNominal: 1_000_000,
    nonSuperBalanceByPersonNominal:
      fireNonSuperBalanceByPerson(fireNonSuperState),
    fireNonSuperState,
    people: people.map(({ id }) => ({
      personId: id,
      accumulationSuperBalanceNominal: 0,
      retirementPhaseSuperBalanceNominal: 0,
      retirementPhaseCommenced: true,
    })),
    debts: modelInputs.debts.map((item) => ({
      debtId: item.id,
      principalBalanceNominal: item.currentPrincipalBalance,
      debtCharacterState: createFireMortgageDebtCharacterState(item),
    })),
  }
}

function oneMonth(modelInputs: FireInputs, state = startingState(modelInputs)) {
  return simulateRetirement({
    inputs: modelInputs,
    retirementStartDate: '2026-08-01',
    projectionEndDate: '2026-08-01',
    startingState: state,
    nonSuperTaxation: 'person_progressive_ytd',
  }).months[0]!
}

describe('multi-mortgage FIRE DR ownership', () => {
  it('attributes different-rate debt interest to the debt that incurred it', () => {
    const month = oneMonth(inputs([
      debt('a', { you: 1, partner: 0 }, 0.12),
      debt('b', { you: 0, partner: 1 }, 0),
    ]))

    expect(month.debts.map((item) => item.deductibleInterestNominal))
      .toEqual([1_000, 0])
    expect(month.progressiveInvestmentTax!.byPerson.you!.deductibleInterestYtd)
      .toBe(1_000)
    expect(month.progressiveInvestmentTax!.byPerson.partner!.deductibleInterestYtd)
      .toBe(0)
  })

  it('attributes interest after each debt applies its own offset', () => {
    const month = oneMonth(inputs([
      debt('a', { you: 1, partner: 0 }, 0.12, {
        currentOffsetBalance: 100_000,
        minimumRingfencedOffsetBalance: 100_000,
        scheduledMonthlyRepaymentExcludingFees: 1,
      }),
      debt('b', { you: 0, partner: 1 }, 0.12),
    ]))

    expect(month.debts.map((item) => item.deductibleInterestNominal))
      .toEqual([0, 1_000])
    expect(month.progressiveInvestmentTax!.byPerson.you!.deductibleInterestYtd)
      .toBe(0)
    expect(month.progressiveInvestmentTax!.byPerson.partner!.deductibleInterestYtd)
      .toBe(1_000)
  })

  it('applies an owner-specific sale only to that owner linked debts', () => {
    const modelInputs = inputs([
      debt('a', { you: 1, partner: 0 }, 0),
      debt('b', { you: 0, partner: 1 }, 0),
    ])
    const state = startingState(modelInputs)
    const saleState: FireRetirementSaleState = {
      nonSuper: state.fireNonSuperState!,
      debtById: Object.fromEntries(state.debts.map((item) => [
        item.debtId,
        item.debtCharacterState!,
      ])),
    }
    const plan = planFireRetirementNonSuperSale(
      saleState,
      50_000,
      'you',
    )
    const closing = commitFireRetirementNonSuperSale(saleState, plan)

    expect(closing.debtById.a).toMatchObject({
      privateDebtNominal: 10_000,
      deductibleDebtNominal: 90_000,
      linkedDeductiblePrincipalNominal: 90_000,
      linkedDeductiblePrincipalByPersonNominal: { you: 90_000, partner: 0 },
    })
    expect(closing.debtById.b).toEqual(saleState.debtById.b)
  })

  it('uses evolved joint linkage after an asymmetric owner sale', () => {
    const modelInputs = inputs([
      debt('joint', { you: 0.5, partner: 0.5 }, 0.12),
    ])
    modelInputs.nonSuper.balance = 100_000
    const state = startingState(modelInputs)
    state.nonSuperInvestmentsBalanceNominal = 100_000
    state.nonSuperBalanceByPersonNominal = { you: 50_000, partner: 50_000 }
    const saleState: FireRetirementSaleState = {
      nonSuper: state.fireNonSuperState!,
      debtById: { joint: state.debts[0]!.debtCharacterState! },
    }
    const plan = planFireRetirementNonSuperSale(saleState, 25_000, 'you')
    const closing = commitFireRetirementNonSuperSale(saleState, plan)
    const evolved: RetirementStartingState = {
      ...state,
      nonSuperInvestmentsBalanceNominal: 75_000,
      nonSuperBalanceByPersonNominal:
        fireNonSuperBalanceByPerson(closing.nonSuper),
      fireNonSuperState: closing.nonSuper,
      debts: [{
        ...state.debts[0]!,
        debtCharacterState: closing.debtById.joint,
      }],
    }
    const month = oneMonth(modelInputs, evolved)

    expect(closing.debtById.joint
      .linkedDeductiblePrincipalByPersonNominal).toEqual({
      you: 25_000,
      partner: 50_000,
    })
    expect(month.progressiveInvestmentTax!.byPerson.you!.deductibleInterestYtd)
      .toBeCloseTo(250, 8)
    expect(month.progressiveInvestmentTax!.byPerson.partner!.deductibleInterestYtd)
      .toBeCloseTo(500, 8)
  })

  it('clears only the paid debt and preserves the continuing debt owner', () => {
    const modelInputs = inputs([
      debt('payoff', { you: 1, partner: 0 }, 0, {
        currentOffsetBalance: 100_000,
        mortgageAtRetirement: 'pay_off',
      }),
      debt('continue', { you: 0, partner: 1 }, 0.12),
    ])
    const state = startingState(modelInputs)
    const transitionState: RetirementStartingState = {
      ...state,
      debts: state.debts.map((item, index) => index === 0
        ? { ...item, mortgageExcessOffsetNominal: 100_000 }
        : item),
    }
    const result = simulateRetirement({
      inputs: modelInputs,
      retirementStartDate: '2026-08-01',
      projectionEndDate: '2026-09-01',
      startingState: transitionState,
      nonSuperTaxation: 'person_progressive_ytd',
    })
    const first = result.months[0]!
    const second = result.months[1]!

    expect(first.debts[0]!.closingDebtCharacterState
      .linkedDeductiblePrincipalNominal).toBe(0)
    expect(first.debts[1]!.openingDebtCharacterState
      .linkedDeductiblePrincipalByPersonNominal).toEqual({
      you: 0,
      partner: 100_000,
    })
    expect(first.debts[1]!.closingDebtCharacterState
      .linkedDeductiblePrincipalByPersonNominal.you).toBe(0)
    expect(first.debts[1]!.closingDebtCharacterState
      .linkedDeductiblePrincipalByPersonNominal.partner).toBeGreaterThan(0)
    expect(second.progressiveInvestmentTax!.byPerson.you!.deductibleInterestYtd)
      .toBe(0)
    expect(second.progressiveInvestmentTax!.byPerson.partner!.deductibleInterestYtd)
      .toBeGreaterThan(0)
  })

  it('preserves debt/person linkage below, at and above a capital candidate', () => {
    const modelInputs = inputs([
      debt('a', { you: 1, partner: 0 }, 0),
      debt('b', { you: 0, partner: 1 }, 0),
    ])
    const candidate = startingState(modelInputs)
    for (const [total, scale] of [
      [500_000, 0.5],
      [1_000_000, 1],
      [1_200_000, 1],
    ] as const) {
      const trial = buildAuthoritativeCapitalTrialState({
        inputs: modelInputs,
        candidateState: candidate,
        trialNonSuperNominal: total,
      })
      expect(trial.debts[0]!.debtCharacterState!
        .linkedDeductiblePrincipalByPersonNominal).toEqual({
        you: 100_000 * scale,
        partner: 0,
      })
      expect(trial.debts[1]!.debtCharacterState!
        .linkedDeductiblePrincipalByPersonNominal).toEqual({
        you: 0,
        partner: 100_000 * scale,
      })
      for (const item of trial.debts) {
        const character = item.debtCharacterState!
        expect(character.privateDebtNominal + character.deductibleDebtNominal)
          .toBe(item.principalBalanceNominal)
        expect(Object.values(
          character.linkedDeductiblePrincipalByPersonNominal,
        ).reduce((sum, value) => sum + value, 0))
          .toBe(character.linkedDeductiblePrincipalNominal)
      }
    }
    expect(candidate).toEqual(startingState(modelInputs))
  })
})
