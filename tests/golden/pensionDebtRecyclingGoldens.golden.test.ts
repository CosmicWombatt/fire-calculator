import { describe, expect, it, vi } from 'vitest'

import { calculateFirePlan, type FireInputs } from '../../src/engine'
import * as accumulation from '../../src/model/accumulate'
import * as retirementSimulation from '../../src/model/retirementSimulation'
import * as pension from '../../src/pension/calculateAgePension'

type Mortgage = FireInputs['debts'][number]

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

function inputs(mortgage: Partial<Mortgage> = {}): FireInputs {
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
      annualSalaryExcludingSuper: 0,
      annualBonus: 0,
      annualSalarySacrifice: 0,
      annualTaxDeductions: 0,
      bonusQualifiesForSuper: false,
    }],
    nonSuper: {
      balance: 24_000,
      ownershipShareByPerson: { p: 1 },
      futureAdditionsOwnershipShareByPerson: { p: 1 },
    },
    expenses: [{ id: 'living', name: 'Living', annualAmount: 1_200 }],
    debts: [{
      id: 'mortgage',
      name: 'Mortgage',
      type: 'mortgage',
      currentPrincipalBalance: 12_000,
      annualInterestRate: 0.12,
      scheduledMonthlyRepaymentExcludingFees: 500,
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

function runPlan(modelInputs: FireInputs) {
  const simulate = vi.spyOn(retirementSimulation, 'simulateRetirement')
  try {
    const result = calculateFirePlan(modelInputs)
    expect(result.fireDate).toBe(modelInputs.asOfDate)
    // Select the actual opening portfolio in final validation, ahead of the SOR reruns.
    const index = simulate.mock.calls.findLastIndex(([options]) =>
      options.retirementStartDate === result.fireDate &&
      options.startingState.nonSuperInvestmentsBalanceNominal === modelInputs.nonSuper.balance &&
      options.nonSuperTaxation === 'person_progressive_ytd' &&
      options.requireFullRetirementCashReserve === false,
    )
    expect(index).toBeGreaterThanOrEqual(0)
    const run = simulate.mock.results[index]!
    expect(run.type).toBe('return')
    const simulation = run.value as retirementSimulation.RetirementSimulationResult
    return { result, months: simulation.months, callOrder: simulate.mock.invocationCallOrder[index]! }
  } finally {
    simulate.mockRestore()
  }
}

describe('MODEL §23.3 pension and debt-recycling goldens', () => {
  it('23.3.11: the Emergency fund is excluded from FIRE assets and assessed for Age Pension', () => {
    const modelInputs = inputs({
      currentPrincipalBalance: 100_000,
      annualInterestRate: 0.06,
      scheduledMonthlyRepaymentExcludingFees: 1_000,
      currentOffsetBalance: 50_000,
      minimumRingfencedOffsetBalance: 50_000,
      mortgageAtRetirement: 'pay_off',
    })
    modelInputs.asOfDate = '2026-10-01'
    modelInputs.household.assumeAgePensionResidenceEligible = true
    modelInputs.people[0]!.dateOfBirth = '1956-08-01'
    modelInputs.assumptions.targetAge = 72
    modelInputs.expenses[0]!.annualAmount = 36_000
    modelInputs.nonSuper.balance = 400_000

    const assess = vi.spyOn(pension, 'calculateAgePension')
    try {
      const { result, months, callOrder } = runPlan(modelInputs)
      const contrast = runPlan({
        ...modelInputs,
        nonSuper: { ...modelInputs.nonSuper, balance: 300_000 },
        debts: [],
      })
      expect(months[0]!.openingMortgagePayoffFundedNominal).toBe(100_000)

      // Each synchronous simulation assesses the first month before advancing to the next.
      const firstAssessment = (simulationCallOrder: number) => {
        const index = assess.mock.invocationCallOrder.findIndex((order) => order > simulationCallOrder)
        expect(index).toBeGreaterThanOrEqual(0)
        return assess.mock.results[index]!.value as pension.AgePensionResult
      }
      const assessment = firstAssessment(callOrder)
      expect(assessment.assessableAssets.totalAssessableAssetsNominal).toBe(350_000)
      expect(assessment.deemedIncome.annualDeemedIncomeNominal).toBeCloseTo(11_789, 6)
      expect(assessment.assessableIncomePerFortnightNominal).toBeCloseTo(453.4230769, 6)
      const contrastAssessment = firstAssessment(contrast.callOrder)
      expect(contrastAssessment.assessableIncomePerFortnightNominal).toBeCloseTo(381.3076923, 6)
      expect(contrastAssessment.incomeTestPensionPerFortnightNominal).toBeCloseTo(1_160.0461538, 6)

      // Emergency cash is assessed alongside the $300,000 left after payoff.
      // Single tapers are $0.50 per excess income dollar and $3 per $1,000 of excess assets.
      const row = result.projection[0]!
      const contrastRow = contrast.result.projection[0]!
      expect({ assessment, row, contrastRow }).toMatchObject({
        assessment: {
          incomeTestPensionPerFortnightNominal: expect.closeTo(1_123.9884615, 6),
          assetsTestPensionPerFortnightNominal: expect.closeTo(1_186.70, 6),
        },
        row: {
          agePensionReal: expect.closeTo(2_435.3083333, 6),
          ringfencedOffsetEmergencyCashReal: 50_000,
          debtBalanceReal: 0,
          nonSuperBalanceReal: expect.closeTo(299_435.3083333, 6),
          accessibleInvestableAssetsReal: expect.closeTo(299_435.3083333, 6),
        },
        contrastRow: {
          agePensionReal: expect.closeTo(2_513.4333333, 6),
          nonSuperBalanceReal: expect.closeTo(299_513.4333333, 6),
        },
      })
      expect(contrastRow.agePensionReal! - row.agePensionReal!).toBeCloseTo(78.125, 6)
    } finally {
      assess.mockRestore()
    }
  })

  it('23.3.77: a DR-linked drawdown reclassifies the same fraction of deductible debt', () => {
    const { months } = runPlan(inputs({ debtRecycling: recycling(4_000, 4_000) }))
    // Scheduled principal is paid before the $600 withdrawal reclassifies debt.
    const expectedMonths = [
      { privateInterest: 80, deductibleInterest: 40, afterPayment: 3_873.3333333, reclassified: 96.8333333,
        deductibleDebt: 3_776.5, privateDebt: 7_843.5, principal: 11_620, recycled: 3_900, ordinary: 19_500 },
      { privateInterest: 78.435, deductibleInterest: 37.765, afterPayment: 3_651.765, reclassified: 93.635,
        deductibleDebt: 3_558.13, privateDebt: 7_678.07, principal: 11_236.2, recycled: 3_800, ordinary: 19_000 },
    ]

    for (const [index, expected] of expectedMonths.entries()) {
      const month = months[index]!
      const debt = month.debts[0]!
      const opening = debt.openingDebtCharacterState
      const closing = debt.closingDebtCharacterState
      const afterPayment = opening.deductibleDebtNominal * debt.closingPrincipalBalanceNominal /
        (opening.privateDebtNominal + opening.deductibleDebtNominal)
      expect(debt.privateInterestNominal).toBeCloseTo(expected.privateInterest, 6)
      expect(debt.deductibleInterestNominal).toBeCloseTo(expected.deductibleInterest, 6)
      expect(afterPayment).toBeCloseTo(expected.afterPayment, 6)
      expect(afterPayment - closing.deductibleDebtNominal).toBeCloseTo(expected.reclassified, 6)
      expect(closing.deductibleDebtNominal).toBeCloseTo(expected.deductibleDebt, 6)
      expect(closing.privateDebtNominal).toBeCloseTo(expected.privateDebt, 6)
      expect(debt.closingPrincipalBalanceNominal).toBeCloseTo(expected.principal, 6)
      expect(month.grossPortfolioWithdrawalsNominal).toBeCloseTo(600, 6)
      expect(month.closingFireNonSuperState.debtRecycled.balanceByPersonNominal.p).toBeCloseTo(expected.recycled, 6)
      expect(month.closingFireNonSuperState.ordinary.balanceByPersonNominal.p).toBeCloseTo(expected.ordinary, 6)
    }

    for (const month of months) {
      const debt = month.debts[0]!
      if (debt.openingPrincipalBalanceNominal === 0) break
      const { privateDebtNominal, deductibleDebtNominal } = debt.closingDebtCharacterState
      expect(privateDebtNominal + deductibleDebtNominal, month.month)
        .toBeCloseTo(debt.closingPrincipalBalanceNominal, 9)
    }
  })

  it('23.3.83: reclassification uses the gross DR sale when opening gain is realised', () => {
    const modelInputs = inputs({ debtRecycling: recycling(4_000, 4_000) })
    modelInputs.nonSuper.currentUnrealisedCapitalGain = 4_800
    const { months } = runPlan(modelInputs)

    // The 30% tax floor on the 20% embedded gain leaves 94% of each sale for spending.
    const first = months[0]!
    const firstDebt = first.debts[0]!
    const firstClosing = firstDebt.closingDebtCharacterState
    expect(first.grossPortfolioWithdrawalsNominal).toBeCloseTo(638.2978723, 6)
    expect(first.closingFireNonSuperState.debtRecycled.balanceByPersonNominal.p).toBeCloseTo(3_893.6170213, 6)
    expect(first.closingFireNonSuperState.ordinary.balanceByPersonNominal.p).toBeCloseTo(19_468.0851064, 6)
    expect(firstClosing.deductibleDebtNominal).toBeCloseTo(3_770.3191489, 6)
    expect(firstClosing.privateDebtNominal).toBeCloseTo(7_849.6808511, 6)
    expect(3_873.3333333 - firstClosing.deductibleDebtNominal).toBeCloseTo(103.0141844, 6)

    const second = months[1]!
    const secondDebt = second.debts[0]!
    const secondClosing = secondDebt.closingDebtCharacterState
    expect(secondDebt.deductibleInterestNominal).toBeCloseTo(37.7031915, 6)
    expect(secondClosing.deductibleDebtNominal).toBeCloseTo(3_546.1765957, 6)
    expect(secondClosing.privateDebtNominal).toBeCloseTo(7_690.0234043, 6)
    expect(3_645.7882979 - secondClosing.deductibleDebtNominal).toBeCloseTo(99.6117021, 6)
    expect(second.closingFireNonSuperState.debtRecycled.balanceByPersonNominal.p).toBeCloseTo(3_787.2340426, 6)
    expect(second.closingFireNonSuperState.ordinary.balanceByPersonNominal.p).toBeCloseTo(18_936.1702128, 6)
  })

  it('23.3.79: the cumulative DR tax benefit to FIRE reconciles in today’s dollars', () => {
    const modelInputs = inputs({
      currentPrincipalBalance: 150_000,
      annualInterestRate: 0.06,
      scheduledMonthlyRepaymentExcludingFees: 1_500,
      debtRecycling: recycling(100_000, 100_000),
    })
    modelInputs.people[0]!.dateOfBirth = '1970-08-01'
    modelInputs.people[0]!.annualSalaryExcludingSuper = 100_000
    modelInputs.assumptions.inflation = 0.03
    modelInputs.assumptions.targetAge = 61
    modelInputs.expenses[0]!.annualAmount = 20_000
    // All opening non-super is DR-linked, delaying FIRE beyond twelve working months.
    modelInputs.nonSuper.balance = 100_000

    const build = vi.spyOn(accumulation, 'buildWorkingAccumulationPath')
    try {
      const result = calculateFirePlan(modelInputs)
      expect(build).toHaveBeenCalledTimes(1)
      const path = build.mock.results[0]!.value as accumulation.WorkingAccumulationPath
      const { fireDate } = result
      expect(fireDate).not.toBeNull()
      const workingMonths = path.months.filter(({ month }) => month < fireDate!)
      expect(workingMonths.length).toBeGreaterThanOrEqual(12)
      expect(workingMonths[0]!.month).toBe(modelInputs.asOfDate)
      expect(workingMonths[0]!.debts[0]!.deductibleInterestNominal).toBeCloseTo(500, 6)
      // $500 monthly deductible interest saves 30% income tax plus 2% Medicare.
      expect(workingMonths[0]!.deductibleInterestTaxBenefitNominal).toBeCloseTo(160, 6)

      let nominalSum = 0
      let realSum = 0
      for (const [monthsFromAsOf, month] of workingMonths.entries()) {
        const benefit = month.deductibleInterestTaxBenefitNominal
        expect(benefit, month.month).toBeTypeOf('number')
        nominalSum += benefit!
        realSum += benefit! / 1.03 ** (monthsFromAsOf / 12)
      }
      const reported = result.estimatedDebtRecyclingTaxBenefitToFireReal
      expect(reported).toBeCloseTo(realSum, 6)
      expect(Math.abs(reported! - nominalSum)).toBeGreaterThan(1)
    } finally {
      build.mockRestore()
    }
  })
})
