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

function runPlan(modelInputs: FireInputs, scenarioId?: Exclude<SequenceOfReturnsScenarioId, 'expected'>) {
  const simulate = vi.spyOn(retirementSimulation, 'simulateRetirement')
  try {
    const result = calculateFirePlan(modelInputs)
    expect(result.financialIndependenceDate, 'financialIndependenceDate').toBe(asOfDate)
    expect(result.strategyReadyDate, 'strategyReadyDate').toBe(asOfDate)
    expect(result.fireDate, 'fireDate').toBe(asOfDate)

    const isSelectedRun = ([options]: (typeof simulate.mock.calls)[number]) =>
      options.retirementStartDate === result.fireDate &&
      options.sequenceOfReturnsScenario === scenarioId &&
      (scenarioId !== undefined || options.requireFullRetirementCashReserve === true)
    expect(simulate.mock.calls.filter(isSelectedRun)).toHaveLength(scenarioId === undefined ? 3 : 1)
    const index = simulate.mock.calls.findLastIndex(isSelectedRun)
    const run = simulate.mock.results[index]!
    expect(run.type).toBe('return')
    const simulation = run.value as retirementSimulation.RetirementSimulationResult
    return { result, months: simulation.months }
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

describe('MODEL §23.3 reserve recovery and opening-gain goldens', () => {
  it('23.3.65: Market crash keeps the same reference path after non-super runs out', () => {
    const modelInputs = inputs([person('p', '1965-03-01', 200_000)], 30_000, 24_000, 6)
    modelInputs.assumptions.targetAge = 65
    const { months } = runPlan(modelInputs, 'market_crash')
    const { months: contrastMonths } = runPlan({
      ...modelInputs,
      nonSuper: { ...modelInputs.nonSuper, balance: 300_000 },
    }, 'market_crash')

    expect(months).toHaveLength(44)
    expect(months[10]!.closingNonSuperBalanceNominal, 'month 11 closing non-super').toBeGreaterThan(0)
    for (const month of months.slice(11)) {
      expect(month.closingNonSuperBalanceNominal, month.month).toBe(0)
    }
    for (const month of months) {
      expect(month.reserveProtectionActive, month.month).toBe(true)
    }
    expect(months[11]!.referenceMarketIndex, 'month 12 reference index').toBeCloseTo(0.6, 6)
    // Month 44 is 32 months into the 108-month recovery from the 40% loss.
    expect(months[43]!.referenceMarketIndex, 'month 44 reference index')
      .toBeCloseTo(0.6 * (1 / 0.6) ** (32 / 108), 6)
    for (let index = 12; index < months.length; index++) {
      const month = months[index]!
      expect(month.referenceMarketIndex, month.month).toBeGreaterThan(months[index - 1]!.referenceMarketIndex!)
    }

    expect(months.map(({ referenceMarketIndex }) => referenceMarketIndex))
      .toEqual(contrastMonths.map(({ referenceMarketIndex }) => referenceMarketIndex))
    for (const month of contrastMonths) {
      expect(month.closingNonSuperBalanceNominal, month.month).toBeGreaterThan(0)
    }
  })

  it('23.3.66: Early downturn switches to non-super withdrawals in the exact recovery month', () => {
    const { result, months } = runPlan(
      inputs([person('p', '1975-09-15')], 264_000, 12_000, 132), 'early_downturn',
    )
    expect(result.projectionEndDate).toBe('2036-09-01')
    expect(months).toHaveLength(122)

    for (const month of months.slice(0, 119)) {
      expect(month.reserveProtectionActive, month.month).toBe(true)
      expect(month.referenceMarketIndex, month.month).toBeLessThan(1)
      expect(month.retirementCashWithdrawalNominal, month.month).toBe(1_000)
      expectWithdrawals(month, [{ accountType: 'retirement_cash_reserve', amount: 1_000 }])
    }
    // At the end of month 119, $132,000 less 119 monthly draws leaves $13,000.
    expect(months[118]!.closingRetirementCashReserveNominal, 'month 119 closing reserve').toBe(13_000)

    // The index recovers from 0.9 after 12 flat months and 96 months of recovery growth.
    const recoveryMonth = months[119]!
    expect(recoveryMonth.month).toBe('2036-07-01')
    expect(recoveryMonth.referenceMarketIndex, 'month 120 reference index').toBeCloseTo(1, 12)
    expect(recoveryMonth.referenceMarketIndex, 'month 120 reference index').toBeGreaterThanOrEqual(1)
    for (const month of months.slice(119)) {
      expect(month.reserveProtectionActive, month.month).toBe(false)
      expect(month.retirementCashWithdrawalNominal, month.month).toBe(0)
      expectWithdrawals(month, [{ accountType: 'non_super', amount: 1_000 }])
      expect(month.closingRetirementCashReserveNominal, month.month).toBe(13_000)
    }
    const stressed = result.sequenceOfReturns!.scenarios.find(({ id }) => id === 'early_downturn')!
    expect(stressed.retirementCashRemainingReal).toBe(13_000)
    expect(stressed.retirementCashExhausted).toBe(false)
  })

  it('23.3.82: opening gain grosses up mortgage and reserve sales without adding to future CGT drag', () => {
    const modelInputs = inputs([person('p', '1970-07-15')], 200_000, 12_000, 6)
    modelInputs.nonSuper.currentUnrealisedCapitalGain = 100_000
    modelInputs.assumptions.nonSuperNominalReturnAfterFeesBeforeTax = 0.07
    modelInputs.debts = [{
      id: 'mortgage',
      name: 'Mortgage',
      type: 'mortgage',
      currentPrincipalBalance: 20_000,
      annualInterestRate: 0.06,
      scheduledMonthlyRepaymentExcludingFees: 1_000,
      annualFees: 0,
      repaymentType: 'principalAndInterest',
      currentOffsetBalance: 0,
      minimumRingfencedOffsetBalance: 0,
      prioritiseOffsetDuringAccumulation: false,
      mortgageAtRetirement: 'pay_off',
    }]
    const { months: [first] } = runPlan(modelInputs)
    const { months: [contrast] } = runPlan({
      ...modelInputs,
      nonSuper: { ...modelInputs.nonSuper, currentUnrealisedCapitalGain: 0 },
    })

    // The opening sales realise $15,294.12 of gain in total, below the Medicare levy threshold.
    // With zero ordinary income, the 30% floor on the 50% gain leaves 85% of each gross sale.
    const afterTaxShare = 1 - 0.3 * 0.5
    const grossPayoffSale = 20_000 / afterTaxShare
    const grossReserveSale = 6_000 / afterTaxShare
    const openingBalance = first!.returnBearingOpeningNonSuperBalanceByPersonNominal.p!
    const contrastOpeningBalance = contrast!.returnBearingOpeningNonSuperBalanceByPersonNominal.p!
    expect(first!.openingMortgagePayoffFundedNominal, 'opening mortgage payoff').toBe(20_000)
    expect(first!.openingRetirementCashReserveNominal, 'opening reserve').toBeCloseTo(6_000, 6)
    expect(openingBalance, 'return-bearing opening non-super with gain')
      .toBeCloseTo(200_000 - grossPayoffSale - grossReserveSale, 6)
    expect(contrastOpeningBalance, 'return-bearing opening non-super without gain').toBe(174_000)

    expect(first!.estimatedFutureCgtDragNominal / openingBalance, 'future CGT drag per dollar of opening non-super')
      .toBeCloseTo(contrast!.estimatedFutureCgtDragNominal / contrastOpeningBalance, 12)
    expect(first!.nonSuperInvestmentReturnNominal / openingBalance, 'investment return per dollar of opening non-super')
      .toBeCloseTo(contrast!.nonSuperInvestmentReturnNominal / contrastOpeningBalance, 12)

    expectWithdrawals(contrast!, [{ accountType: 'non_super', amount: 1_000 }])
    const nonSuperWithdrawal = first!.withdrawals.find(({ accountType }) => accountType === 'non_super')!
    expect(nonSuperWithdrawal.amount, 'non-super withdrawal with gain')
      .toBeGreaterThan(contrast!.withdrawals[0]!.amount)
  })
})
