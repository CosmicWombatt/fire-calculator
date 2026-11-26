import { describe, expect, it, vi } from 'vitest'

import {
  calculateFirePlan,
  type FireInputs,
  type PersonInputs,
  type SequenceOfReturnsScenarioId,
} from '../../src/engine'
import * as retirementSimulation from '../../src/model/retirementSimulation'

const asOfDate = '2026-08-01'

function person(id: string, dateOfBirth: PersonInputs['dateOfBirth'], superBalance = 0): PersonInputs {
  return {
    id,
    dateOfBirth,
    superBalance,
    annualSalaryExcludingSuper: 0,
    annualBonus: 0,
    annualSalarySacrifice: 0,
    annualTaxDeductions: 0,
    bonusQualifiesForSuper: false,
  }
}

function inputs(
  people: FireInputs['people'],
  balance: number,
  annualLivingExpenses: number,
  reserveMonths: number,
): FireInputs {
  const ownership: Record<string, number> = people.length === 2 ? { a: 0.5, b: 0.5 } : { p: 1 }
  return {
    asOfDate,
    household: {
      relationshipStatus: people.length === 2 ? 'couple' : 'single',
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
      retirementCashReserveMonths: reserveMonths,
      additionalWorkAfterFireMonths: 0,
    },
    people,
    nonSuper: {
      balance,
      ownershipShareByPerson: { ...ownership },
      futureAdditionsOwnershipShareByPerson: { ...ownership },
    },
    expenses: [{ id: 'living', name: 'Living', annualAmount: annualLivingExpenses }],
    debts: [],
  }
}

function mortgageInputs(): FireInputs {
  const modelInputs = inputs([person('p', '1970-07-15')], 150_000, 12_000, 12)
  modelInputs.debts = [{
    id: 'mortgage',
    name: 'Mortgage',
    type: 'mortgage',
    currentPrincipalBalance: 50_000,
    annualInterestRate: 0.06,
    scheduledMonthlyRepaymentExcludingFees: 1_000,
    annualFees: 0,
    repaymentType: 'principalAndInterest',
    currentOffsetBalance: 20_000,
    minimumRingfencedOffsetBalance: 20_000,
    prioritiseOffsetDuringAccumulation: false,
    mortgageAtRetirement: 'continue_repayments',
  }]
  return modelInputs
}

function runPlan(modelInputs: FireInputs, scenarioId: Exclude<SequenceOfReturnsScenarioId, 'expected'>) {
  const simulate = vi.spyOn(retirementSimulation, 'simulateRetirement')
  try {
    const result = calculateFirePlan(modelInputs)
    expect(result.financialIndependenceDate, 'financialIndependenceDate').toBe(asOfDate)
    expect(result.strategyReadyDate, 'strategyReadyDate').toBe(asOfDate)
    expect(result.fireDate, 'fireDate').toBe(asOfDate)

    const isStressedRun = ([options]: (typeof simulate.mock.calls)[number]) =>
      options.sequenceOfReturnsScenario === scenarioId && options.retirementStartDate === result.fireDate
    expect(simulate.mock.calls.filter(isStressedRun)).toHaveLength(1)
    const index = simulate.mock.calls.findLastIndex(isStressedRun)
    const run = simulate.mock.results[index]!
    expect(run.type).toBe('return')
    const simulation = run.value as retirementSimulation.RetirementSimulationResult

    const sor = result.sequenceOfReturns!
    const expected = sor.scenarios.find(({ id }) => id === 'expected')!
    const stressed = sor.scenarios.find(({ id }) => id === scenarioId)!
    return { result, sor, expected, stressed, months: simulation.months }
  } finally {
    simulate.mockRestore()
  }
}

type RetirementMonth = retirementSimulation.RetirementSimulationMonth

function expectWithdrawals(month: RetirementMonth, expected: RetirementMonth['withdrawals']) {
  expect(month.withdrawals, month.month).toHaveLength(expected.length)
  for (const [index, withdrawal] of expected.entries()) {
    const actual = month.withdrawals[index]!
    expect(actual.accountType, month.month).toBe(withdrawal.accountType)
    expect(actual.personId, month.month).toBe(withdrawal.personId)
    expect(actual.amount, month.month).toBeCloseTo(withdrawal.amount, 6)
  }
}

describe('MODEL §23.3 sequence-of-returns stress goldens', () => {
  it('23.3.59: Early downturn uses a 96-month reserve through flat and rising underwater markets', () => {
    const { result, sor, expected, stressed, months } = runPlan(
      inputs([person('p', '1975-07-15')], 226_000, 12_000, 96), 'early_downturn',
    )
    expect(result.projectionEndDate).toBe('2036-07-01')
    expect(months).toHaveLength(120)
    expect(sor.targetRetirementCashReserveAtFireReal).toBe(96_000)
    expect(sor.openingRetirementCashReserveAtFireReal).toBe(96_000)
    expect(sor.retirementCashReserveShortfallAtFireReal).toBe(0)
    expect(expected.passed).toBe(true)
    expect(expected.retirementCashUsedReal).toBe(0)
    expect(expected.retirementCashRemainingReal).toBe(96_000)

    for (const month of months.slice(0, 96)) {
      expect(month.retirementCashWithdrawalNominal, month.month).toBe(1_000)
      expectWithdrawals(month, [{ accountType: 'retirement_cash_reserve', amount: 1_000 }])
      expect(month.reserveProtectionActive, month.month).toBe(true)
    }
    for (let index = 12; index < 24; index++) {
      const month = months[index]!
      expect(month.referenceMarketIndex, month.month).toBeCloseTo(0.9, 6)
      expect(month.referenceMarketIndex, month.month).toBe(months[index - 1]!.referenceMarketIndex)
    }
    for (let index = 24; index < 96; index++) {
      const month = months[index]!
      expect(month.referenceMarketIndex, month.month).toBeGreaterThan(months[index - 1]!.referenceMarketIndex!)
      expect(month.referenceMarketIndex, month.month).toBeLessThan(1)
    }

    // After 72 of 96 recovery months the index is 0.9 × (1/0.9)^(72/96).
    const closingMonth96 = 130_000 * 0.9 ** 0.25
    const recoveryFactor = (1 / 0.9) ** (1 / 96)
    expect(months[95]!.closingRetirementCashReserveNominal).toBe(0)
    expect(months[95]!.closingNonSuperBalanceNominal).toBeCloseTo(closingMonth96, 6)
    let closingNonSuper = closingMonth96
    for (const month of months.slice(96)) {
      expect(month.retirementCashWithdrawalNominal, month.month).toBe(0)
      expectWithdrawals(month, [{ accountType: 'non_super', amount: 1_000 }])
      closingNonSuper = closingNonSuper * recoveryFactor - 1_000
    }
    expect(months[119]!.closingNonSuperBalanceNominal).toBeCloseTo(closingNonSuper, 6)
    expect(stressed.passed).toBe(true)
    expect(stressed.retirementCashUsedReal).toBe(96_000)
    expect(stressed.retirementCashRemainingReal).toBe(0)
    expect(stressed.retirementCashExhausted).toBe(true)
    expect(stressed.projectedEndingAssetsReal).toBeCloseTo(closingNonSuper, 6)
  })

  it('23.3.60: Early downturn funds continuing mortgage payments while Emergency cash stays ring-fenced', () => {
    const { stressed, months } = runPlan(mortgageInputs(), 'early_downturn')
    expect(months).toHaveLength(60)
    for (const month of months) {
      expect(month.ringfencedOffsetEmergencyCashNominal, month.month).toBe(20_000)
      expect(month.withdrawals.every(({ accountType }) =>
        accountType === 'retirement_cash_reserve' || accountType === 'non_super',
      ), month.month).toBe(true)
    }

    // The 0.5% monthly interest applies to principal less the $20,000 offset.
    const firstDebt = months[0]!.debts[0]!
    expect(firstDebt.interestNominal).toBeCloseTo(150, 6)
    expect(firstDebt.repaymentExcludingFeesNominal).toBe(1_000)
    expect(firstDebt.closingPrincipalBalanceNominal).toBeCloseTo(49_150, 6)
    const secondDebt = months[1]!.debts[0]!
    expect(secondDebt.interestNominal).toBeCloseTo(145.75, 6)
    expect(secondDebt.closingPrincipalBalanceNominal).toBeCloseTo(48_295.75, 6)

    for (const month of months.slice(0, 6)) {
      expect(month.retirementCashWithdrawalNominal, month.month).toBe(2_000)
      expect(month.mortgageCashOutflowNominal, month.month).toBe(1_000)
      expectWithdrawals(month, [{ accountType: 'retirement_cash_reserve', amount: 2_000 }])
    }
    expect(months[5]!.closingRetirementCashReserveNominal).toBe(0)
    const seventh = months[6]!
    expect(seventh.retirementCashWithdrawalNominal).toBe(0)
    expect(seventh.reserveProtectionActive).toBe(true)
    expectWithdrawals(seventh, [{ accountType: 'non_super', amount: 2_000 }])
    expect(stressed.passed).toBe(true)
    expect(stressed.retirementCashUsedReal).toBe(12_000)
  })

  it('23.3.61: Market crash starts after mortgage payoff and the reserve split', () => {
    const modelInputs = mortgageInputs()
    const mortgage = modelInputs.debts[0]!
    mortgage.currentOffsetBalance = 0
    mortgage.minimumRingfencedOffsetBalance = 0
    mortgage.mortgageAtRetirement = 'pay_off'
    const { sor, months } = runPlan(modelInputs, 'market_crash')
    expect(months).toHaveLength(60)

    const first = months[0]!
    expect(first.openingMortgagePayoffFundedNominal).toBe(50_000)
    expect(first.openingRetirementCashReserveNominal).toBe(12_000)
    // The $150,000 portfolio pays off $50,000 and sets aside $12,000 before returns.
    expect(first.closingNonSuperBalanceNominal).toBeCloseTo(88_000 * 0.6 ** (1 / 12), 6)
    for (const month of months) {
      expect(month.mortgageCashOutflowNominal, month.month).toBe(0)
    }
    for (const month of months.slice(0, 12)) {
      expect(month.retirementCashWithdrawalNominal, month.month).toBe(1_000)
      expectWithdrawals(month, [{ accountType: 'retirement_cash_reserve', amount: 1_000 }])
    }
    expect(sor.targetRetirementCashReserveAtFireReal).toBe(12_000)
    expect(sor.openingRetirementCashReserveAtFireReal).toBe(12_000)
  })

  it('23.3.62: Extended downturn draws from the older partner while the younger partner’s super is locked', () => {
    const { result, stressed, months } = runPlan(
      inputs([person('a', '1966-03-01', 100_000), person('b', '1968-11-01', 100_000)], 34_000, 24_000, 12),
      'extended_downturn',
    )
    expect(result.projectionEndDate).toBe('2029-11-01')
    expect(months).toHaveLength(40)
    expect(months[0]!.people[0]!.superAccessibleAtOpening).toBe(true)
    for (const month of months.slice(0, 12)) {
      expect(month.retirementCashWithdrawalNominal, month.month).toBe(2_000)
      expectWithdrawals(month, [{ accountType: 'retirement_cash_reserve', amount: 2_000 }])
    }

    // The $10,000 invested balance takes the first-year loss while the reserve funds spending.
    const yearTwoFactor = 0.83 ** (1 / 12)
    let closingNonSuper = 10_000 * 0.87
    for (const month of months.slice(12, 16)) {
      expectWithdrawals(month, [{ accountType: 'non_super', amount: 2_000 }])
      closingNonSuper = closingNonSuper * yearTwoFactor - 2_000
    }
    const month17NonSuper = closingNonSuper * yearTwoFactor
    expectWithdrawals(months[16]!, [
      { accountType: 'non_super', amount: month17NonSuper },
      { accountType: 'retirement_phase_super', personId: 'a', amount: 2_000 - month17NonSuper },
    ])
    expectWithdrawals(months[17]!, [{ accountType: 'retirement_phase_super', personId: 'a', amount: 2_000 }])

    for (const month of months.slice(0, 27)) {
      expect(month.people[1]!.superAccessibleAtOpening, month.month).toBe(false)
      expect(month.withdrawals.some(({ personId }) => personId === 'b'), month.month).toBe(false)
    }
    expect(months[26]!.people[1]!.closingAccumulationSuperBalanceNominal)
      .toBeCloseTo(100_000 * 0.87 * 0.83 * 0.8 ** (3 / 12), 6)
    expect(months[27]!.month).toBe('2028-11-01')
    for (const month of months.slice(27)) {
      expect(month.people[1]!.superAccessibleAtOpening, month.month).toBe(true)
    }
    expect(stressed.passed).toBe(true)
  })

  it('23.3.63: Market crash spends the reserve and non-super before already-accessible super', () => {
    const modelInputs = inputs([person('p', '1965-03-01', 200_000)], 30_000, 24_000, 6)
    modelInputs.assumptions.targetAge = 65
    const { stressed, months } = runPlan(modelInputs, 'market_crash')
    expect(months).toHaveLength(44)
    expect(months[0]!.people[0]!.superAccessibleAtOpening).toBe(true)
    for (const month of months.slice(0, 6)) {
      expectWithdrawals(month, [{ accountType: 'retirement_cash_reserve', amount: 2_000 }])
    }

    const crashFactor = 0.6 ** (1 / 12)
    let closingNonSuper = 18_000 * crashFactor ** 6
    for (const month of months.slice(6, 11)) {
      expectWithdrawals(month, [{ accountType: 'non_super', amount: 2_000 }])
      closingNonSuper = closingNonSuper * crashFactor - 2_000
    }
    const month12NonSuper = closingNonSuper * crashFactor
    const month12Super = 2_000 - month12NonSuper
    expectWithdrawals(months[11]!, [
      { accountType: 'non_super', amount: month12NonSuper },
      { accountType: 'retirement_phase_super', personId: 'p', amount: month12Super },
    ])

    const recoveryFactor = (1 / 0.6) ** (1 / 108)
    let closingSuper = 200_000 * 0.6 - month12Super
    for (const month of months.slice(12)) {
      expectWithdrawals(month, [{ accountType: 'retirement_phase_super', personId: 'p', amount: 2_000 }])
      closingSuper = closingSuper * recoveryFactor - 2_000
    }
    expect(months[43]!.people[0]!.closingRetirementPhaseSuperBalanceNominal).toBeCloseTo(closingSuper, 6)
    expect(stressed.passed).toBe(true)
  })

  it('23.3.67: Early downturn funds every month but misses the positive ending target', () => {
    const modelInputs = inputs([person('p', '1970-07-15')], 112_000, 12_000, 12)
    modelInputs.assumptions.targetEndingBalanceReal = 50_000
    const { expected, stressed, months } = runPlan(modelInputs, 'early_downturn')
    expect(months).toHaveLength(60)
    expect(expected.passed).toBe(true)
    expect(expected.projectedEndingAssetsReal).toBeCloseTo(40_000 + 12_000, 6)

    for (const month of months) {
      expect(month.unfundedCashFlowNominal, month.month).toBe(0)
    }
    const closingMonth12 = 100_000 * 0.9
    const closingMonth24 = closingMonth12 - 12 * 1_000
    expect(months[11]!.closingNonSuperBalanceNominal).toBeCloseTo(closingMonth12, 6)
    expect(months[23]!.closingNonSuperBalanceNominal).toBeCloseTo(closingMonth24, 6)

    const recoveryFactor = (1 / 0.9) ** (1 / 96)
    let closingNonSuper = closingMonth24
    for (let month = 25; month <= 60; month++) {
      closingNonSuper = closingNonSuper * recoveryFactor - 1_000
    }
    expect(stressed.projectedEndingAssetsReal).toBeCloseTo(closingNonSuper, 6)
    expect(stressed.passed).toBe(false)
    expect(stressed.failureReason).toBe('target_ending_balance')
  })
})
