import { describe, expect, it, vi } from 'vitest'

import { calculateFirePlan, type FireInputs } from '../../src/engine'
import * as accumulation from '../../src/model/accumulate'
import * as retirementSimulation from '../../src/model/retirementSimulation'
import { mortgageOffsetReference } from '../helpers/mortgageOffsetReference'

type Mortgage = FireInputs['debts'][number]

function inputs(
  mortgage: Partial<Mortgage> = {},
  annualLiving = 1_200,
  nonSuperBalance = 0,
): FireInputs {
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
      targetAge: 50,
      targetEndingBalanceReal: 0,
      retirementCashReserveMonths: 0,
      additionalWorkAfterFireMonths: 0,
    },
    people: [{
      id: 'p',
      dateOfBirth: '1980-08-01',
      superBalance: 0,
      annualSalaryExcludingSuper: 12_000,
      annualBonus: 0,
      annualSalarySacrifice: 0,
      annualTaxDeductions: 0,
      bonusQualifiesForSuper: false,
    }],
    nonSuper: {
      balance: nonSuperBalance,
      ownershipShareByPerson: { p: 1 },
      futureAdditionsOwnershipShareByPerson: { p: 1 },
    },
    expenses: [{ id: 'living', name: 'Living', annualAmount: annualLiving }],
    debts: [{
      id: 'mortgage',
      name: 'Mortgage',
      type: 'mortgage',
      currentPrincipalBalance: 10_000,
      annualInterestRate: 0.12,
      scheduledMonthlyRepaymentExcludingFees: 400,
      annualFees: 0,
      repaymentType: 'principalAndInterest',
      currentOffsetBalance: 0,
      minimumRingfencedOffsetBalance: 0,
      prioritiseOffsetDuringAccumulation: false,
      mortgageAtRetirement: 'continue_repayments',
      ...mortgage,
    }],
  }
}

function recycling(
  currentDeductibleDebt: number,
  currentDebtRecycledInvestmentsBalance: number,
): NonNullable<Mortgage['debtRecycling']> {
  return {
    enabled: true,
    currentDeductibleDebt,
    currentDebtRecycledInvestmentsBalance,
    ownershipShareByPerson: { p: 1 },
  }
}

function runPlan(modelInputs: FireInputs) {
  const build = vi.spyOn(accumulation, 'buildWorkingAccumulationPath')
  try {
    const result = calculateFirePlan(modelInputs)
    expect(build).toHaveBeenCalledTimes(1)
    const path = build.mock.results[0]!.value as accumulation.WorkingAccumulationPath
    expect(path.months).toHaveLength(49)
    expect(result.projection).toHaveLength(49)
    expect(result.projection[0]!.date).toBe('2026-08-01')
    expect(result.projection[48]!.date).toBe('2030-08-01')
    return { result, months: path.months }
  } finally {
    build.mockRestore()
  }
}

function reference(mortgage: Mortgage, monthlyPositiveWorkingSurplus?: number[]) {
  return mortgageOffsetReference({
    principal: mortgage.currentPrincipalBalance,
    annualInterestRate: mortgage.annualInterestRate,
    scheduledMonthlyRepaymentExcludingFees: mortgage.scheduledMonthlyRepaymentExcludingFees,
    annualFees: mortgage.annualFees,
    currentOffsetBalance: mortgage.currentOffsetBalance,
    emergencyFund: mortgage.minimumRingfencedOffsetBalance,
    prioritiseOffsetDuringAccumulation: mortgage.prioritiseOffsetDuringAccumulation,
    debtRecycling: mortgage.debtRecycling,
    monthlyPositiveWorkingSurplus,
    months: 49,
  })
}

// Hand calculations from MODEL §12.1, §12.2, §13.1 and §13.4 at zero returns
// and inflation. Net pay is $1,000/month, living costs default to $100/month,
// and loan interest is 1% of the opening balance after useful offset.
// H1 independently checks mortgage schedules where continuous recycling is absent.
describe('MODEL §23.3 mortgage, offset and debt-recycling goldens', () => {
  it('23.3.9: the ring-fenced offset repays the mortgage earlier', () => {
    const cases = [{
      offset: 0,
      fireDate: '2028-03-01',
      payoffIndex: 22,
      payoffDate: '2028-06-01',
      payoffMonth: 23,
      finalRepayment: 256.17511927535287,
      totalInterest: 1_456.175119275352,
      firstInterest: 120,
      firstClosingPrincipal: 11_520,
    }, {
      offset: 6_000,
      fireDate: '2028-02-01',
      payoffIndex: 20,
      payoffDate: '2028-04-01',
      payoffMonth: 21,
      finalRepayment: 353.90928007290677,
      totalInterest: 353.9092800729061,
      firstInterest: 60,
      firstClosingPrincipal: 11_460,
    }]

    for (const expected of cases) {
      const modelInputs = inputs({
        currentPrincipalBalance: 12_000,
        scheduledMonthlyRepaymentExcludingFees: 600,
        currentOffsetBalance: expected.offset,
        minimumRingfencedOffsetBalance: expected.offset,
      })
      const { result, months } = runPlan(modelInputs)
      const h1 = reference(modelInputs.debts[0]!)

      expect(result.fireDate).toBe(expected.fireDate)
      expect(result.projection.findIndex(({ debtBalanceReal }) => debtBalanceReal === 0))
        .toBe(expected.payoffIndex)
      expect(result.projection[expected.payoffIndex]!.date).toBe(expected.payoffDate)
      expect(h1.payoffMonth).toBe(expected.payoffMonth)
      expect(h1.months[expected.payoffIndex]!.cashRepaymentExcludingFees)
        .toBeCloseTo(expected.finalRepayment, 9)
      expect(h1.totalInterest).toBeCloseTo(expected.totalInterest, 9)
      expect(months[0]!.debts[0]).toMatchObject({
        interestNominal: expected.firstInterest,
        closingPrincipalBalanceNominal: expected.firstClosingPrincipal,
      })

      // Continued repayments follow the same schedule through retirement.
      for (const [index, row] of result.projection.entries()) {
        const debt = months[index]!.debts[0]!
        const expectedMonth = h1.months[index]!
        expect(debt.closingPrincipalBalanceNominal, row.date)
          .toBeCloseTo(expectedMonth.closingPrincipal, 6)
        expect(row.debtBalanceReal, row.date).toBeCloseTo(expectedMonth.closingPrincipal, 6)
        expect(row.ringfencedOffsetEmergencyCashReal, row.date).toBe(expected.offset)
      }
    }
  })

  it('23.3.19: with Prioritise offset off the opening excess moves to non-super at once', () => {
    const modelInputs = inputs({ currentOffsetBalance: 5_000, minimumRingfencedOffsetBalance: 2_000 })
    const { result, months } = runPlan(modelInputs)
    const h1 = reference(modelInputs.debts[0]!)

    const first = months[0]!
    expect(first).toMatchObject({
      openingDirectRemainderNominal: 3_000,
      openingRecycledNominal: 0,
      openingNonSuperBalanceNominal: 3_000,
      workingDirectAdditionNominal: 500,
      closingNonSuperBalanceNominal: 3_500,
    })
    expect(first.debts[0]).toMatchObject({
      openingOffsetBalanceNominal: 2_000,
      interestNominal: 80,
      closingPrincipalBalanceNominal: 9_680,
    })
    for (const month of months.slice(1)) {
      expect(month.openingDirectRemainderNominal, month.month).toBe(0)
    }

    expect(result.projection[0]!.nonSuperBalanceReal).toBe(3_500)
    expect(result.projection.findIndex(({ debtBalanceReal }) => debtBalanceReal === 0)).toBe(27)
    expect(result.projection[27]!.date).toBe('2028-11-01')
    expect(result.mortgageExcessOffsetAtFireReal).toBe(0)
    for (const row of result.projection) {
      expect(row.mortgageExcessOffsetReal, row.date).toBe(0)
      expect(row.ringfencedOffsetEmergencyCashReal, row.date).toBe(2_000)
    }

    expect(h1.opening).toMatchObject({
      openingToOrdinaryNonSuper: 3_000,
      openingOffsetBalance: 2_000,
    })
    for (const [index, month] of months.slice(0, 12).entries()) {
      const debt = month.debts[0]!
      const expected = h1.months[index]!
      expect(debt.interestNominal, month.month).toBeCloseTo(expected.interest, 6)
      expect(debt.closingPrincipalBalanceNominal, month.month).toBeCloseTo(expected.closingPrincipal, 6)
    }
  })

  it('23.3.20: with Prioritise offset on, excess is retained, then filled, then surplus is invested', () => {
    const modelInputs = inputs({
      currentOffsetBalance: 5_000,
      minimumRingfencedOffsetBalance: 2_000,
      prioritiseOffsetDuringAccumulation: true,
    })
    const { result, months } = runPlan(modelInputs)
    const filling = [
      { offset: 5_000, closingExcess: 3_500, interest: 50 },
      { offset: 5_500, closingExcess: 4_000, interest: 41.5 },
      { offset: 6_000, closingExcess: 4_500, interest: 32.915 },
      { offset: 6_500, closingExcess: 5_000, interest: 24.24415 },
      { offset: 7_000, closingExcess: 5_500, interest: 15.4865915 },
    ]
    for (const [index, expected] of filling.entries()) {
      const month = months[index]!
      expect(month, month.month).toMatchObject({
        workingOffsetAllocationNominal: 500,
        workingDirectAdditionNominal: 0,
        releasedExcessOffsetNominal: 0,
        closingMortgageExcessOffsetNominal: expected.closingExcess,
      })
      expect(month.debts[0]!.openingOffsetBalanceNominal, month.month).toBe(expected.offset)
      expect(month.debts[0]!.interestNominal, month.month).toBeCloseTo(expected.interest, 9)
    }

    const full = months[5]!
    expect(full.month).toBe('2027-01-01')
    expect(full.debts[0]!.closingPrincipalBalanceNominal).toBeCloseTo(7_770.787198915002, 9)
    expect(full.workingOffsetAllocationNominal).toBeCloseTo(270.7871989150017, 9)
    expect(full.workingDirectAdditionNominal).toBeCloseTo(229.21280108499832, 9)
    expect(full.closingMortgageExcessOffsetNominal).toBeCloseTo(5_770.787198915002, 9)
    expect(full.closingMortgageExcessOffsetNominal + full.ringfencedOffsetEmergencyCashNominal)
      .toBeCloseTo(7_770.787198915002, 9)

    for (const month of months.slice(6, 12)) {
      expect(month.debts[0]!.interestNominal, month.month).toBe(0)
      expect(month, month.month).toMatchObject({
        workingOffsetAllocationNominal: 0,
        releasedExcessOffsetNominal: 400,
        workingDirectAdditionNominal: 500,
      })
      expect(month.closingNonSuperBalanceNominal - month.openingNonSuperBalanceNominal, month.month)
        .toBeCloseTo(900, 9)
    }
    expect(months[6]!.closingNonSuperBalanceNominal).toBeCloseTo(1_129.2128010849983, 9)
    expect(months[11]!.closingNonSuperBalanceNominal).toBeCloseTo(5_629.212801084998, 9)

    expect(result.projection[0]).toMatchObject({ mortgageExcessOffsetReal: 3_500, nonSuperBalanceReal: 0 })
    expect(result.fireDate).toBe('2027-09-01')
    expect(result.mortgageExcessOffsetAtFireReal).toBeCloseTo(2_970.7871989150017, 9)

    // H1 takes surplus as an input. Pin it to net pay less living costs and the actual repayment.
    const surplus = months.map((month) => {
      expect(month.workingCashSurplusNominal, month.month)
        .toBeCloseTo(900 - month.debts[0]!.repaymentExcludingFeesNominal, 9)
      return month.workingCashSurplusNominal
    })
    const h1 = reference(modelInputs.debts[0]!, surplus)
    expect(h1.payoffMonth).not.toBeNull()
    for (const [index, month] of months.slice(0, h1.payoffMonth!).entries()) {
      const debt = month.debts[0]!
      const expected = h1.months[index]!
      expect(debt.openingOffsetBalanceNominal, month.month).toBeCloseTo(expected.openingOffsetBalance, 6)
      expect(month.closingMortgageExcessOffsetNominal + month.ringfencedOffsetEmergencyCashNominal, month.month)
        .toBeCloseTo(expected.closingOffsetBalance, 6)
      expect(month.releasedExcessOffsetNominal, month.month).toBeCloseTo(expected.releasedExcessOffset, 6)
      expect(month.workingOffsetAllocationNominal, month.month).toBeCloseTo(expected.surplusToOffset, 6)
      expect(month.workingDirectAdditionNominal, month.month).toBeCloseTo(expected.surplusToNonSuper, 6)
      expect(debt.closingPrincipalBalanceNominal, month.month).toBeCloseTo(expected.closingPrincipal, 6)
    }
  })

  it('23.3.70: continued repayments keep private and deductible debt summing to gross principal', () => {
    const modelInputs = inputs({
      currentPrincipalBalance: 12_000,
      scheduledMonthlyRepaymentExcludingFees: 500,
      debtRecycling: recycling(4_000, 4_000),
    }, 6_000, 20_000)
    const simulate = vi.spyOn(retirementSimulation, 'simulateRetirement')
    try {
      const { result, months } = runPlan(modelInputs)
      const h1 = reference(modelInputs.debts[0]!)

      const first = months[0]!.debts[0]!
      expect(first.privateInterestNominal).toBe(80)
      expect(first.deductibleInterestNominal).toBe(40)
      expect(first.closingDebtCharacterState!.privateDebtNominal).toBeCloseTo(7_746.666666666667, 9)
      expect(first.closingDebtCharacterState!.deductibleDebtNominal).toBeCloseTo(3_873.333333333333, 9)
      const second = months[1]!.debts[0]!
      expect(second.privateInterestNominal).toBeCloseTo(77.46666666666667, 9)
      expect(second.deductibleInterestNominal).toBeCloseTo(38.73333333333333, 9)
      expect(second.closingDebtCharacterState!.privateDebtNominal).toBeCloseTo(7_490.8, 9)
      expect(second.closingDebtCharacterState!.deductibleDebtNominal).toBeCloseTo(3_745.4, 9)

      expect(months.findIndex(({ debts }) => debts[0]!.closingPrincipalBalanceNominal === 0)).toBe(27)
      expect(months[27]!.month).toBe('2028-11-01')
      expect(h1.payoffMonth).toBe(28)
      expect(h1.months[27]!.cashRepaymentExcludingFees).toBeCloseTo(290.9432578664683, 9)
      for (const [index, month] of months.slice(0, 28).entries()) {
        const debt = month.debts[0]!
        const state = debt.closingDebtCharacterState!
        const expected = h1.months[index]!
        expect(state.privateDebtNominal + state.deductibleDebtNominal, month.month)
          .toBeCloseTo(debt.closingPrincipalBalanceNominal, 9)
        expect(debt.closingPrincipalBalanceNominal, month.month).toBeCloseTo(expected.closingPrincipal, 6)
        expect(debt.privateInterestNominal, month.month).toBeCloseTo(expected.privateInterest, 6)
        expect(debt.deductibleInterestNominal, month.month).toBeCloseTo(expected.deductibleInterest, 6)
        expect(state.privateDebtNominal, month.month).toBeCloseTo(expected.closingPrivateDebt, 6)
        expect(state.deductibleDebtNominal, month.month).toBeCloseTo(expected.closingDeductibleDebt, 6)
        expect(month.workingRecycledNominal, month.month).toBe(0)
        expect(month.closingFireNonSuperState!.debtRecycled.balanceByPersonNominal.p, month.month).toBe(4_000)
      }
      for (const month of months.slice(0, 27)) {
        expect(month.closingFireNonSuperState!.ordinary.balanceByPersonNominal.p, month.month).toBe(16_000)
      }
      const payoff = months[27]!
      expect(payoff.debts[0]!.repaymentExcludingFeesNominal).toBeCloseTo(290.9432578664683, 9)
      expect(payoff.workingRecycledNominal).toBe(0)
      expect(payoff.workingDirectAdditionNominal)
        .toBeCloseTo(500 - payoff.debts[0]!.repaymentExcludingFeesNominal, 9)
      expect(payoff.workingDirectAdditionNominal).toBeCloseTo(209.0567421335317, 9)
      expect(payoff.closingFireNonSuperState!.ordinary.balanceByPersonNominal.p)
        .toBeCloseTo(16_209.05674213353, 9)
      for (const month of months.slice(28)) {
        expect(month.debts[0]!.closingDebtCharacterState!.privateDebtNominal, month.month).toBe(0)
        expect(month.workingDirectAdditionNominal, month.month).toBe(500)
        expect(month.workingRecycledNominal, month.month).toBe(0)
      }

      expect(result.fireDate).toBe('2028-03-01')
      expect(result.projection[19]!.date).toBe('2028-03-01')
      expect(result.projection[27]!.date).toBe('2028-11-01')
      for (const [index, row] of result.projection.entries()) {
        expect(row.debtBalanceReal, row.date).toBeCloseTo(h1.months[index]!.closingPrincipal, 6)
        if (index >= 27) {
          expect(row.debtBalanceReal, row.date).toBe(0)
        } else if (index >= 19) {
          expect(row.debtBalanceReal, row.date).toBeGreaterThan(0)
        }
      }

      expect(simulate).toHaveBeenCalled()
      let actualPortfolioCalls = 0
      for (const [index, call] of simulate.mock.calls.entries()) {
        expect(simulate.mock.results[index]!.type).toBe('return')
        const simulation = simulate.mock.results[index]!.value as retirementSimulation.RetirementSimulationResult
        for (const month of simulation.months) {
          expect(month.debts).toHaveLength(1)
          const debt = month.debts[0]!
          const closing = debt.closingDebtCharacterState
          expect(debt.strategy, month.month).toBe('continue_repayments')
          expect(closing.privateDebtNominal + closing.deductibleDebtNominal, month.month)
            .toBeCloseTo(debt.closingPrincipalBalanceNominal, 9)
          expect(closing.privateDebtNominal, month.month).toBeGreaterThanOrEqual(0)
          expect(closing.deductibleDebtNominal, month.month).toBeGreaterThanOrEqual(0)
          expect(closing.deductibleDebtNominal, month.month)
            .toBeLessThanOrEqual(debt.openingDebtCharacterState.deductibleDebtNominal)
        }
        const firstRetired = simulation.months[0]!
        const openingPortfolio = firstRetired.openingFireNonSuperState
        if (call[0].retirementStartDate === '2028-03-01' &&
          openingPortfolio.debtRecycled.balanceByPersonNominal.p === 4_000 &&
          openingPortfolio.ordinary.balanceByPersonNominal.p === 16_000) {
          actualPortfolioCalls += 1
          expect(firstRetired.month).toBe('2028-03-01')
          const debt = firstRetired.debts[0]!
          expect(debt.openingDebtCharacterState.privateDebtNominal).toBeCloseTo(2_727.906588763868, 9)
          expect(debt.openingDebtCharacterState.deductibleDebtNominal).toBeCloseTo(1_363.953294381934, 9)
          expect(debt.privateInterestNominal).toBeCloseTo(27.27906588763868, 9)
          expect(debt.deductibleInterestNominal).toBeCloseTo(13.63953294381934, 9)
          expect(debt.closingPrincipalBalanceNominal).toBeCloseTo(3_632.77848197726, 9)
          // MODEL §13.5 reclassifies deductible debt when recycled assets fund drawdown.
          expect(debt.closingDebtCharacterState.deductibleDebtNominal).toBeLessThan(1_210.9261606590867)
        }
      }
      expect(actualPortfolioCalls).toBeGreaterThan(0)
    } finally {
      simulate.mockRestore()
    }

    const paidOff = calculateFirePlan({
      ...modelInputs,
      debts: [{ ...modelInputs.debts[0]!, mortgageAtRetirement: 'pay_off' }],
    })
    expect(paidOff.fireDate).toBe('2028-03-01')
    for (const row of paidOff.projection.slice(19)) {
      expect(row.debtBalanceReal, row.date).toBe(0)
    }
  })

  it('23.3.73: Emergency cash is never recycled and offsets deductible debt once private debt is covered', () => {
    const { result, months } = runPlan(inputs({
      currentPrincipalBalance: 20_000,
      currentOffsetBalance: 6_000,
      minimumRingfencedOffsetBalance: 6_000,
      debtRecycling: recycling(16_000, 1_000),
    }, 1_200, 1_000))

    const first = months[0]!.debts[0]!
    expect(first).toMatchObject({
      offsetAgainstPrivateNominal: 4_000,
      offsetAgainstDeductibleNominal: 2_000,
      privateInterestNominal: 0,
      deductibleInterestNominal: 140,
      closingDebtCharacterState: { privateDebtNominal: 3_420, deductibleDebtNominal: 16_320 },
    })
    expect(months[0]!.workingRecycledNominal).toBe(500)
    const second = months[1]!.debts[0]!
    expect(second.offsetAgainstPrivateNominal).toBe(3_420)
    expect(second.offsetAgainstDeductibleNominal).toBe(2_580)
    expect(second.deductibleInterestNominal).toBeCloseTo(137.4, 9)
    expect(second.closingDebtCharacterState!.privateDebtNominal).toBeCloseTo(2_850.6990881458964, 9)
    expect(second.closingDebtCharacterState!.deductibleDebtNominal).toBeCloseTo(16_626.700911854103, 9)

    for (const month of months) {
      const debt = month.debts[0]!
      expect(debt.openingOffsetBalanceNominal, month.month).toBe(6_000)
      expect(month.ringfencedOffsetEmergencyCashNominal, month.month).toBe(6_000)
      expect(month.openingRecycledNominal, month.month).toBe(0)
      expect(debt.privateInterestNominal, month.month).toBe(0)
      expect(debt.offsetAgainstPrivateNominal! + debt.offsetAgainstDeductibleNominal!, month.month)
        .toBeCloseTo(Math.min(6_000, debt.openingPrincipalBalanceNominal), 9)
      if (debt.closingDebtCharacterState!.privateDebtNominal > 0 && debt.repaymentExcludingFeesNominal === 400) {
        expect(month.workingRecycledNominal, month.month).toBe(500)
      }
    }
    expect(result.fireDate).toBe('2028-08-01')
    for (const row of result.projection) {
      expect(row.ringfencedOffsetEmergencyCashReal, row.date).toBe(6_000)
      expect(row.mortgageExcessOffsetReal, row.date).toBe(0)
    }
  })

  it('23.3.76: opening excess offset is recycled up to private debt and the remainder invested once', () => {
    const modelInputs = inputs({
      currentOffsetBalance: 9_000,
      minimumRingfencedOffsetBalance: 2_000,
      debtRecycling: recycling(7_000, 1_000),
    }, 1_200, 1_000)
    const { months } = runPlan(modelInputs)
    const h1 = reference(modelInputs.debts[0]!)

    const first = months[0]!
    expect(first).toMatchObject({
      openingRecycledNominal: 3_000,
      openingDirectRemainderNominal: 4_000,
      openingNonSuperBalanceNominal: 8_000,
    })
    expect(first.debts[0]).toMatchObject({
      offsetAgainstPrivateNominal: 0,
      offsetAgainstDeductibleNominal: 2_000,
      deductibleInterestNominal: 80,
      closingDebtCharacterState: { privateDebtNominal: 0, deductibleDebtNominal: 9_680 },
    })
    expect(first.closingFireNonSuperState!.ordinary.balanceByPersonNominal.p).toBe(4_500)
    expect(first.closingFireNonSuperState!.debtRecycled.balanceByPersonNominal.p).toBe(4_000)
    expect(h1.opening).toEqual({
      openingRecycledAmount: 3_000,
      openingToOrdinaryNonSuper: 4_000,
      openingPrivateDebt: 0,
      openingDeductibleDebt: 10_000,
      openingOffsetBalance: 2_000,
    })

    const payoff = months[27]!
    expect(months.findIndex(({ debts }) => debts[0]!.closingPrincipalBalanceNominal === 0)).toBe(27)
    expect(payoff.debts[0]!.repaymentExcludingFeesNominal).toBeCloseTo(170.78341285023384, 9)
    expect(payoff.workingRecycledNominal).toBe(0)
    expect(payoff.workingDirectAdditionNominal).toBeCloseTo(900 - 170.78341285023384, 9)
    expect(payoff.workingDirectAdditionNominal).toBeCloseTo(729.2165871497662, 9)

    for (const month of months.slice(1)) {
      expect(month, month.month).toMatchObject({
        openingRecycledNominal: 0,
        openingDirectRemainderNominal: 0,
        workingRecycledNominal: 0,
      })
      const debt = month.debts[0]!
      expect(debt.closingDebtCharacterState!.privateDebtNominal, month.month).toBe(0)
      if (debt.repaymentExcludingFeesNominal === 400) {
        expect(month.workingDirectAdditionNominal, month.month).toBe(500)
      }
    }
  })
})
