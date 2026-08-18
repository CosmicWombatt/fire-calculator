import { describe, expect, it } from 'vitest'

import { buildWorkingAccumulationPath } from '../../src/model/accumulate'
import type { FireInputs, PersonInputs } from '../../src/types/inputs'

function person(overrides: Partial<PersonInputs> = {}): PersonInputs {
  return {
    id: 'person-1',
    dateOfBirth: '1990-01-01',
    superBalance: 12_000,
    annualSalaryExcludingSuper: 120_000,
    annualBonus: 0,
    annualSalarySacrifice: 0,
    annualTaxDeductions: 0,
    bonusQualifiesForSuper: false,
    ...overrides,
  }
}

function inputs(overrides: Partial<FireInputs> = {}): FireInputs {
  return {
    asOfDate: '2026-08-01',
    household: {
      relationshipStatus: 'single',
      homeownership: 'homeowner',
      assumeAgePensionResidenceEligible: true,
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
    people: [person()],
    nonSuper: { balance: 12_000 },
    expenses: [],
    debts: [],
    ...overrides,
  }
}

function build(modelInputs: FireInputs, end = '2026-08-01') {
  return buildWorkingAccumulationPath({
    inputs: modelInputs,
    projectionStartDate: '2026-08-01',
    projectionEndDate: end,
    calculateMedicareLevy: () => 0,
  })
}

describe('buildWorkingAccumulationPath', () => {
  it('builds a single-person working month with no debt', () => {
    const month = build(inputs()).months[0]!

    // Tax on $120,000 is $26,520, so monthly net cash is $7,790.
    expect(month.people).toHaveLength(1)
    expect(month.householdNetEmploymentCashNominal).toBe(7_790)
    expect(month.mortgageCashOutflowNominal).toBe(0)
    expect(month.closingNonSuperBalanceNominal).toBe(19_790)
  })

  it('sums independent employment cash flow for a couple', () => {
    const modelInputs = inputs()
    modelInputs.household.relationshipStatus = 'couple'
    modelInputs.people.push(
      person({
        id: 'person-2',
        annualSalaryExcludingSuper: 60_000,
        superBalance: 5_000,
      }),
    )

    const month = build(modelInputs).months[0]!

    // Person 1: $7,790/month. Person 2 tax: $8,520/year => $4,290/month.
    expect(month.householdNetEmploymentCashNominal).toBe(12_080)
    expect(month.people.map((state) => state.id)).toEqual([
      'person-1',
      'person-2',
    ])
  })

  it('applies salary, expenses, and non-super accumulation in order', () => {
    const modelInputs = inputs()
    modelInputs.expenses = [
      { id: 'living', name: 'Living', annualAmount: 24_000 },
    ]

    const month = build(modelInputs).months[0]!

    expect(month.livingExpensesNominal).toBe(2_000)
    expect(month.workingCashSurplusNominal).toBe(5_790)
    expect(month.closingNonSuperBalanceNominal).toBe(17_790)
  })

  it('accumulates super returns and net contributions', () => {
    const modelInputs = inputs()
    modelInputs.assumptions.superAccumulationNominalReturnAfterTaxFees = 0.12

    const month = build(modelInputs).months[0]!
    const monthlyReturn = 1.12 ** (1 / 12) - 1

    // Gross SG is $14,400; after 15% contributions tax, $1,020 is added monthly.
    expect(month.people[0]!.monthlyGrossConcessionalContributionsNominal).toBe(
      1_200,
    )
    expect(month.people[0]!.monthlyNetConcessionalContributionsNominal).toBe(
      1_020,
    )
    expect(month.people[0]!.closingSuperBalanceNominal).toBeCloseTo(
      12_000 * (1 + monthlyReturn) + 1_020,
      10,
    )
  })

  it('amortises a mortgage while working', () => {
    const modelInputs = inputs()
    modelInputs.debts = [
      {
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
      },
    ]

    const month = build(modelInputs).months[0]!

    expect(month.debts[0]).toMatchObject({
      openingPrincipalBalanceNominal: 1_000,
      interestNominal: 10,
      repaymentExcludingFeesNominal: 110,
      feesNominal: 10,
      closingPrincipalBalanceNominal: 900,
    })
    expect(month.mortgageCashOutflowNominal).toBe(120)
  })

  it('keeps ring-fenced offset separate from non-super state', () => {
    const modelInputs = inputs()
    modelInputs.debts = [
      {
        id: 'mortgage',
        name: 'Mortgage',
        type: 'mortgage',
        currentPrincipalBalance: 1_000,
        scheduledMonthlyRepaymentExcludingFees: 110,
        annualInterestRate: 0.12,
        annualFees: 0,
        repaymentType: 'principalAndInterest',
        minimumRingfencedOffsetBalance: 400,
        mortgageAtRetirement: 'continue_repayments',
      },
    ]

    const month = build(modelInputs).months[0]!

    expect(month.openingNonSuperBalanceNominal).toBe(12_000)
    expect(month.ringfencedOffsetEmergencyCashNominal).toBe(400)
    expect(month.debts[0]!.interestBearingBalanceNominal).toBe(600)
  })

  it('attributes Division 293 paid from cash separately', () => {
    const cashInputs = inputs()
    cashInputs.people = [
      person({
        annualSalaryExcludingSuper: 300_000,
        division293PaymentSource: 'cash',
      }),
    ]
    const superInputs: FireInputs = structuredClone(cashInputs)
    superInputs.people[0]!.division293PaymentSource = 'super'

    const cashMonth = build(cashInputs).months[0]!
    const superMonth = build(superInputs).months[0]!

    expect(cashMonth.cashPaidDivision293Nominal).toBeCloseTo(406.245, 10)
    expect(superMonth.cashPaidDivision293Nominal).toBe(0)
    expect(
      superMonth.closingNonSuperBalanceNominal -
        cashMonth.closingNonSuperBalanceNominal,
    ).toBeCloseTo(406.245, 10)
  })

  it('attributes Division 293 paid from super to that person only', () => {
    const modelInputs = inputs()
    modelInputs.people = [
      person({
        annualSalaryExcludingSuper: 300_000,
        division293PaymentSource: 'super',
      }),
    ]

    const month = build(modelInputs).months[0]!

    expect(month.people[0]!.monthlyDivision293TaxNominal).toBeCloseTo(
      406.245,
      10,
    )
    expect(month.people[0]!.closingSuperBalanceNominal).toBeCloseTo(
      12_000 + 2_302.055 - 406.245,
      10,
    )
  })

  it('uses non-super to fund a negative working surplus', () => {
    const modelInputs = inputs()
    modelInputs.people = [
      person({ annualSalaryExcludingSuper: 0, superBalance: 0 }),
    ]
    modelInputs.nonSuper.balance = 2_000
    modelInputs.expenses = [
      { id: 'living', name: 'Living', annualAmount: 12_000 },
    ]

    const month = build(modelInputs).months[0]!

    expect(month.workingCashSurplusNominal).toBe(-1_000)
    expect(month.closingNonSuperBalanceNominal).toBe(1_000)
    expect(month.unfundedWorkingCashFlowNominal).toBe(0)
    expect(month.warnings.map((warning) => warning.code)).toContain(
      'NEGATIVE_INVESTABLE_SURPLUS',
    )
  })

  it('exposes unfunded cash requirements without a negative balance', () => {
    const modelInputs = inputs()
    modelInputs.people = [
      person({ annualSalaryExcludingSuper: 0, superBalance: 0 }),
    ]
    modelInputs.nonSuper.balance = 500
    modelInputs.expenses = [
      { id: 'living', name: 'Living', annualAmount: 12_000 },
    ]

    const month = build(modelInputs).months[0]!

    expect(month.closingNonSuperBalanceNominal).toBe(0)
    expect(month.unfundedWorkingCashFlowNominal).toBe(500)
  })

  it('builds one reusable opening/closing state per month', () => {
    const path = build(inputs(), '2026-10-01')

    expect(path.months.map((month) => month.month)).toEqual([
      '2026-08-01',
      '2026-09-01',
      '2026-10-01',
    ])
    expect(path.months[1]!.openingNonSuperBalanceNominal).toBe(
      path.months[0]!.closingNonSuperBalanceNominal,
    )
    expect(path.months[2]!.openingNonSuperBalanceNominal).toBe(
      path.months[1]!.closingNonSuperBalanceNominal,
    )
  })

  it('matches a manually calculated two-month effective-return scenario', () => {
    const modelInputs = inputs()
    modelInputs.assumptions.nonSuperNominalReturnAfterTaxFees = 0.12
    const path = build(modelInputs, '2026-09-01')
    const monthlyReturn = 1.12 ** (1 / 12) - 1

    // Each month adds $7,790 after applying return to the opening balance.
    const expectedMonthOne = 12_000 * (1 + monthlyReturn) + 7_790
    const expectedMonthTwo = expectedMonthOne * (1 + monthlyReturn) + 7_790

    expect(path.months[0]!.closingNonSuperBalanceNominal).toBeCloseTo(
      expectedMonthOne,
      10,
    )
    expect(path.months[1]!.closingNonSuperBalanceNominal).toBeCloseTo(
      expectedMonthTwo,
      10,
    )
    expect(path.months[0]!.nonSuperInvestmentReturnNominal).not.toBeCloseTo(
      12_000 * (0.12 / 12),
      6,
    )
  })
})
