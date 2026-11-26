import { describe, expect, it, vi } from 'vitest'

import { buildWorkingAccumulationPath } from '../../src/model/accumulate'
import { toRetirementOpeningState } from '../../src/model/candidateFireSearch'
import * as debt from '../../src/model/debt'
import { calculateNonSuperMonthlyReturn } from '../../src/model/nonSuperReturnSchedule'
import { createProjectedAustralianRuleRepository, createProjectedRuleRepository } from '../../src/rules/continuation'
import { medicareRules2026_27 } from '../../src/rules/medicare/2026-27'
import type { SuperRuleSet } from '../../src/rules/repository'
import { superRules2026_27 } from '../../src/rules/super/2026-27'
import { residentIncomeTaxRules2026_27 } from '../../src/rules/tax/2026-27'
import type { FireInputs, MortgageInput, PersonInputs } from '../../src/types/inputs'
import { ruleRepositoryForTest } from '../helpers/ruleRepositoryForTest'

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
      nonSuperNominalReturnAfterFeesBeforeTax: 0,
      superNominalReturnAfterFeesBeforeTax: 0,
      incomeReturnShare: 0,
      frankingCreditRate: 0,
      targetAge: 100,
      targetEndingBalanceReal: 0,
      retirementCashReserveMonths: 0,
      additionalWorkAfterFireMonths: 0,
    },
    people: [person()],
    nonSuper: {
      balance: 12_000,
      ownershipShareByPerson: { "person-1": 1 },
      futureAdditionsOwnershipShareByPerson: { "person-1": 1 },
    },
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

function debtRecyclingReturnInputs(): FireInputs {
  const modelInputs = inputs()
  modelInputs.household.relationshipStatus = 'couple'
  modelInputs.people = [
    person({ id: 'A', annualSalaryExcludingSuper: 200_000 }),
    person({ id: 'B', annualSalaryExcludingSuper: 0 }),
  ]
  modelInputs.assumptions.inflation = 0.025
  modelInputs.assumptions.nonSuperNominalReturnAfterFeesBeforeTax = 0.07
  modelInputs.assumptions.incomeReturnShare = 0.3
  modelInputs.nonSuper = {
    balance: 100_000,
    ownershipShareByPerson: { A: 1, B: 0 },
    futureAdditionsOwnershipShareByPerson: { A: 1, B: 0 },
  }
  modelInputs.debts = [{
    id: 'mortgage', name: 'Mortgage', type: 'mortgage',
    currentPrincipalBalance: 300_000, scheduledMonthlyRepaymentExcludingFees: 2_000,
    annualInterestRate: 0.06, annualFees: 0, repaymentType: 'principalAndInterest',
    currentOffsetBalance: 0, minimumRingfencedOffsetBalance: 0,
    prioritiseOffsetDuringAccumulation: false, mortgageAtRetirement: 'continue_repayments',
    debtRecycling: {
      enabled: true,
      currentDeductibleDebt: 40_000,
      currentDebtRecycledInvestmentsBalance: 40_000,
      ownershipShareByPerson: { A: 0, B: 1 },
    },
  }]
  return modelInputs
}

// A: 45% income tax and 2% Medicare. B: 0% of both, with the 30% future-CGT floor.
const monthlyWorkingReturnByPerson = { A: 0.003982436062860195, B: 0.005088480474269685 }

describe('buildWorkingAccumulationPath', () => {
  describe('future ordinary non-super ownership', () => {
    function couple() {
      const modelInputs = inputs()
      modelInputs.household.relationshipStatus = 'couple'
      modelInputs.people = [
        person({ id: 'a', annualSalaryExcludingSuper: 12_000 }),
        person({ id: 'b', annualSalaryExcludingSuper: 0 }),
      ]
      modelInputs.nonSuper = {
        balance: 100_000,
        ownershipShareByPerson: { a: 1, b: 0 },
        futureAdditionsOwnershipShareByPerson: { a: 0, b: 1 },
      }
      return modelInputs
    }

    function mortgageWithExcessOffset(): MortgageInput {
      return {
        id: 'mortgage', name: 'Mortgage', type: 'mortgage',
        currentPrincipalBalance: 100_000, scheduledMonthlyRepaymentExcludingFees: 1_000,
        annualInterestRate: 0, annualFees: 0, repaymentType: 'principalAndInterest',
        currentOffsetBalance: 45_000, minimumRingfencedOffsetBalance: 5_000,
        prioritiseOffsetDuringAccumulation: false,
        mortgageAtRetirement: 'continue_repayments',
      }
    }

    it('keeps the opening balance with a and assigns each working surplus to b', () => {
      const { months } = build(couple(), '2027-07-01')

      expect(months).toHaveLength(12)
      expect(months[0]!.openingNonSuperBalanceByPersonNominal).toEqual({ a: 100_000, b: 0 })
      let cumulativeSurplus = 0
      for (const month of months) {
        expect(month.workingCashSurplusNominal).toBeGreaterThan(0)
        cumulativeSurplus += month.workingCashSurplusNominal
        expect(month.closingNonSuperBalanceByPersonNominal).toEqual({ a: 100_000, b: cumulativeSurplus })
      }
    })

    it('invests opening excess offset with the future owner when recycling is off', () => {
      const modelInputs = couple()
      modelInputs.debts = [mortgageWithExcessOffset()]

      const month = build(modelInputs).months[0]!

      expect(month.openingNonSuperBalanceByPersonNominal).toEqual({ a: 100_000, b: 40_000 })
    })

    it('routes opening recycled cash and its direct remainder to their separate owners', () => {
      const modelInputs = couple()
      modelInputs.debts = [{
        ...mortgageWithExcessOffset(),
        currentPrincipalBalance: 10_000,
        debtRecycling: {
          enabled: true,
          currentDeductibleDebt: 0,
          currentDebtRecycledInvestmentsBalance: 0,
          ownershipShareByPerson: { a: 1, b: 0 },
        },
      }]

      const month = build(modelInputs).months[0]!

      expect(month.openingRecycledNominal).toBe(10_000)
      expect(month.openingDirectRemainderNominal).toBe(30_000)
      expect(month.openingFireNonSuperState!.debtRecycled.balanceByPersonNominal).toEqual({ a: 10_000, b: 0 })
      expect(month.openingFireNonSuperState!.ordinary.balanceByPersonNominal).toEqual({ a: 100_000, b: 30_000 })
    })

    it('routes the working direct remainder and later surplus to the future owner', () => {
      const modelInputs = couple()
      modelInputs.people[0]!.annualSalaryExcludingSuper = 120_000
      modelInputs.people[1]!.annualSalaryExcludingSuper = 120_000
      modelInputs.debts = [{
        ...mortgageWithExcessOffset(),
        // The scheduled $1,000 payment leaves $10,000 available to recycle.
        currentPrincipalBalance: 11_000,
        currentOffsetBalance: 0,
        minimumRingfencedOffsetBalance: 0,
        debtRecycling: {
          enabled: true,
          currentDeductibleDebt: 0,
          currentDebtRecycledInvestmentsBalance: 0,
          ownershipShareByPerson: { a: 1, b: 0 },
        },
      }]

      const { months } = build(modelInputs, '2026-10-01')

      const monthlySurplus = 14_630
      expect(months[0]!.openingRecycledNominal).toBe(0)
      expect(months[0]!.openingDirectRemainderNominal).toBe(0)
      expect(months[0]!.openingFireNonSuperState!.debtRecycled.balanceByPersonNominal).toEqual({ a: 0, b: 0 })
      expect(months.map(({ workingCashSurplusNominal }) => workingCashSurplusNominal))
        .toEqual([monthlySurplus, monthlySurplus, monthlySurplus])
      expect(months.map(({ workingRecycledNominal }) => workingRecycledNominal))
        .toEqual([10_000, 0, 0])
      expect(months.map(({ closingFireNonSuperState }) => closingFireNonSuperState!.debtRecycled.balanceByPersonNominal))
        .toEqual([{ a: 10_000, b: 0 }, { a: 10_000, b: 0 }, { a: 10_000, b: 0 }])
      expect(months.map(({ closingFireNonSuperState }) => closingFireNonSuperState!.ordinary.balanceByPersonNominal))
        .toEqual([
          { a: 100_000, b: monthlySurplus - 10_000 },
          { a: 100_000, b: 2 * monthlySurplus - 10_000 },
          { a: 100_000, b: 3 * monthlySurplus - 10_000 },
        ])
    })

    it('invests released prioritised offset with the future owner', () => {
      const modelInputs = couple()
      modelInputs.debts = [{
        ...mortgageWithExcessOffset(),
        currentPrincipalBalance: 5_000,
        currentOffsetBalance: 5_000,
        minimumRingfencedOffsetBalance: 1_000,
        prioritiseOffsetDuringAccumulation: true,
      }]

      const month = build(modelInputs).months[0]!

      expect(month.workingCashSurplusNominal).toBe(0)
      expect(month.releasedExcessOffsetNominal).toBe(1_000)
      expect(month.openingFireNonSuperState!.ordinary.balanceByPersonNominal).toEqual({ a: 100_000, b: 0 })
      expect(month.closingFireNonSuperState!.ordinary.balanceByPersonNominal).toEqual({ a: 100_000, b: 1_000 })
    })

    it('invests released legacy offset with the future owner after funding a working shortfall', () => {
      const modelInputs = couple()
      modelInputs.expenses = [{ id: 'living', name: 'Living', annualAmount: 6_000 }]
      modelInputs.debts = [{
        ...mortgageWithExcessOffset(),
        currentPrincipalBalance: 5_000,
        currentOffsetBalance: 1_000,
        minimumRingfencedOffsetBalance: 0,
      }]
      // Opening allocation normally invests all legacy excess immediately. Seed retained offset to exercise the fallback.
      const openingOffset = vi.spyOn(debt, 'allocateOpeningMortgageOffset').mockReturnValueOnce({
        retainedExcessOffset: 1_000,
        openingOffset: 1_000,
        cashForInvestment: 0,
      })

      try {
        const month = build(modelInputs).months[0]!

        expect(month.workingCashSurplusNominal).toBe(-500)
        expect(month.workingNonSuperGrossSaleNominal).toBe(500)
        expect(month.releasedExcessOffsetNominal).toBe(1_000)
        expect(month.openingFireNonSuperState!.ordinary.balanceByPersonNominal).toEqual({ a: 100_000, b: 0 })
        expect(month.closingFireNonSuperState!.ordinary.balanceByPersonNominal).toEqual({ a: 99_500, b: 1_000 })
      } finally {
        openingOffset.mockRestore()
      }
    })
  })

  it('applies a new super earnings tax rate from its first working month', () => {
    const earningsTax = superRules2026_27.accumulationEarningsTaxRate
    const metadata = { ...earningsTax.metadata, effectiveFrom: '2027-07-01', effectiveTo: '2028-06-30' }
    const nextSuperRules = {
      ...superRules2026_27,
      accumulationEarningsTaxRate: { ...earningsTax, value: 0.10, metadata },
    }
    const rules = ruleRepositoryForTest({
      super: [
        { value: superRules2026_27, metadata: superRules2026_27.sgRate.metadata, futurePolicy: 'hold_nominal' },
        { value: nextSuperRules, metadata, futurePolicy: 'hold_nominal' },
      ],
    })
    const modelInputs = inputs()
    modelInputs.assumptions.superNominalReturnAfterFeesBeforeTax = 0.08
    modelInputs.assumptions.incomeReturnShare = 1
    const { months } = buildWorkingAccumulationPath({
      inputs: modelInputs, projectionStartDate: '2027-06-01', projectionEndDate: '2027-07-01', rules,
    })
    const [june, july] = months.map(({ people: [person] }) =>
      person!.superInvestmentReturnNominal / person!.openingSuperBalanceNominal,
    )

    expect(june).toBeCloseTo((1 + 0.08 * (1 - 0.15)) ** (1 / 12) - 1, 15)
    expect(july).toBeCloseTo((1 + 0.08 * (1 - 0.10)) ** (1 / 12) - 1, 15)
  })

  it('warns when July first uses projected rules and when a statutory method is unsupported', () => {
    const superRules: SuperRuleSet = {
      ...superRules2026_27,
      division293Threshold: { ...superRules2026_27.division293Threshold, futurePolicy: 'statutory_indexation' },
    }
    const custom = createProjectedRuleRepository(ruleRepositoryForTest({
      super: [{ value: superRules, metadata: superRules.sgRate.metadata, futurePolicy: 'hold_nominal' }],
    }), 0.03)

    for (const [rules, hasUnsupportedMethod] of [
      [createProjectedAustralianRuleRepository(0.03), false],
      [custom, true],
    ] as const) {
      const path = buildWorkingAccumulationPath({
        inputs: inputs(), projectionStartDate: '2027-06-01', projectionEndDate: '2027-07-01', rules,
      })
      const [june, july] = path.months.map(({ warnings }) => warnings.map(({ code }) => code))
      expect(june).not.toContain('RULES_PROJECTED_BEYOND_KNOWN_HORIZON')
      expect(june).not.toContain('UNSUPPORTED_RULE_INDEXATION')
      expect(july).toContain('RULES_PROJECTED_BEYOND_KNOWN_HORIZON')
      expect(july?.includes('UNSUPPORTED_RULE_INDEXATION')).toBe(hasUnsupportedMethod)
    }
  })

  it('reports a Medicare rule gap at the working month transaction date', () => {
    const rules = ruleRepositoryForTest({ medicare: [] })

    expect(() => buildWorkingAccumulationPath({
      inputs: inputs(),
      projectionStartDate: '2026-08-01',
      projectionEndDate: '2026-08-01',
      rules,
    })).toThrow(expect.objectContaining({
      ruleKind: 'medicare',
      transactionDate: '2026-08-31',
      message: 'No medicare rule coverage for 2026-08-31',
    }))
  })

  it('builds a single-person working month with no debt', () => {
    const month = build(inputs()).months[0]!

    // The standard deduction reduces taxable income to $119,000.
    expect(month.people).toHaveLength(1)
    expect(month.householdNetEmploymentCashNominal).toBe(7_815)
    expect(month.mortgageCashOutflowNominal).toBe(0)
    expect(month.closingNonSuperBalanceNominal).toBe(19_815)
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
    modelInputs.nonSuper.ownershipShareByPerson = { 'person-1': 1, 'person-2': 0 }
    modelInputs.nonSuper.futureAdditionsOwnershipShareByPerson = { 'person-1': 1, 'person-2': 0 }

    const month = build(modelInputs).months[0]!

    // Person 1: $7,790/month. Person 2 tax: $8,520/year => $4,290/month.
    expect(month.householdNetEmploymentCashNominal).toBeCloseTo(12_139.583333333332, 10)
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
    expect(month.workingCashSurplusNominal).toBe(5_815)
    expect(month.closingNonSuperBalanceNominal).toBe(17_815)
  })

  it('accumulates super returns and net contributions', () => {
    const modelInputs = inputs()
    modelInputs.assumptions.superNominalReturnAfterFeesBeforeTax = 0.12

    const month = build(modelInputs).months[0]!
    // Gross SG is $14,400; after 15% contributions tax, $1,020 is added monthly.
    expect(month.people[0]!.monthlyGrossConcessionalContributionsNominal).toBe(
      1_200,
    )
    expect(month.people[0]!.monthlyNetConcessionalContributionsNominal).toBe(
      1_020,
    )
    // The 12% all-growth return has the simplified 10% super CGT drag.
    expect(month.people[0]!.closingSuperBalanceNominal).toBeCloseTo(
      12_000 * 1.108 ** (1 / 12) + 1_020,
      10,
    )
  })

  it('uses inflation when salary growth above inflation is zero', () => {
    const modelInputs = inputs()
    modelInputs.assumptions.inflation = 0.025
    modelInputs.people[0]!.realSalaryGrowth = 0

    const monthAfterOneYear = build(modelInputs, '2027-08-01').months[12]!
    // $120,000 × (1 + 2.5%) × 12% SG / 12 months = $1,230.
    expect(monthAfterOneYear.people[0]!.monthlyGrossConcessionalContributionsNominal).toBeCloseTo(1_230, 10)
  })

  it('adds inflation and real salary growth without compounding', () => {
    const modelInputs = inputs()
    modelInputs.assumptions.inflation = 0.025
    modelInputs.people[0]!.realSalaryGrowth = 0.01

    const monthAfterOneYear = build(modelInputs, '2027-08-01').months[12]!
    // Simple 3.5% growth gives $124,200 salary and $1,242 monthly gross SG.
    // Compounding 2.5% and 1% would incorrectly produce $1,242.30.
    expect(monthAfterOneYear.people[0]!.monthlyGrossConcessionalContributionsNominal).toBeCloseTo(1_242, 10)
    // August 2027 is FY2027-28; Medicare is stubbed to zero in this file.
    // Taxable $123,200 after the $1,000 standard deduction: $3,752 + 30% ×
    // $78,200 = $27,212, less $250 WATO (LITO is 0) = $26,962.
    // Monthly cash is ($124,200 - $26,962) / 12 = $8,103.1667.
    expect(monthAfterOneYear.householdNetEmploymentCashNominal).toBeCloseTo(8_103.166666666665, 10)

    modelInputs.assumptions.inflation = 0.04
    const higherInflationMonth = build(modelInputs, '2027-08-01').months[12]!
    expect(modelInputs.people[0]!.realSalaryGrowth).toBe(0.01)
    expect(higherInflationMonth.people[0]!.monthlyGrossConcessionalContributionsNominal).toBeCloseTo(1_260, 10)
  })

  it('grows bonus additively, like salary (MODEL §4.6)', () => {
    const modelInputs = inputs()
    modelInputs.assumptions.inflation = 0.025
    modelInputs.people[0] = person({
      realSalaryGrowth: 0.01,
      annualBonus: 12_000,
      bonusQualifiesForSuper: true,
    })

    const monthAfterOneYear = build(modelInputs, '2027-08-01').months[12]!
    // Salary and bonus both use additive 3.5% growth: $124,200 and $12,420.
    // Combined SG is 12% x $136,620 / 12 = $1,366.20/month.
    expect(monthAfterOneYear.people[0]!.monthlyGrossConcessionalContributionsNominal).toBeCloseTo(1_366.2, 10)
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
        currentOffsetBalance: 0,
        minimumRingfencedOffsetBalance: 0,
        prioritiseOffsetDuringAccumulation: false,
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
        currentOffsetBalance: 400,
        minimumRingfencedOffsetBalance: 400,
        prioritiseOffsetDuringAccumulation: false,
        mortgageAtRetirement: 'continue_repayments',
      },
    ]

    const month = build(modelInputs).months[0]!

    expect(month.openingNonSuperBalanceNominal).toBe(12_000)
    expect(month.ringfencedOffsetEmergencyCashNominal).toBe(400)
    expect(month.debts[0]!.interestBearingBalanceNominal).toBe(600)
  })

  it('fills a pay-off reserve before non-super and uses it as offset', () => {
    const modelInputs = inputs()
    modelInputs.nonSuper.balance = 0
    modelInputs.debts = [{
      id: 'mortgage', name: 'Mortgage', type: 'mortgage',
      currentPrincipalBalance: 1_000, scheduledMonthlyRepaymentExcludingFees: 110,
      annualInterestRate: 0.12, annualFees: 0, repaymentType: 'principalAndInterest',
      currentOffsetBalance: 100,
      minimumRingfencedOffsetBalance: 100, prioritiseOffsetDuringAccumulation: true, mortgageAtRetirement: 'pay_off',
    }]
    const path = build(modelInputs, '2026-09-01')
    expect(path.months[0]!.closingMortgageExcessOffsetNominal).toBe(799)
    expect(path.months[0]!.closingNonSuperBalanceNominal).toBeGreaterThan(0)
    expect(path.months[1]!.debts[0]!.interestNominal).toBe(0)
  })

  it('never builds a pay-off reserve for continue repayments', () => {
    const modelInputs = inputs()
    modelInputs.debts = [{
      id: 'mortgage', name: 'Mortgage', type: 'mortgage',
      currentPrincipalBalance: 1_000, scheduledMonthlyRepaymentExcludingFees: 110,
      annualInterestRate: 0.12, annualFees: 0, repaymentType: 'principalAndInterest',
      currentOffsetBalance: 100,
      minimumRingfencedOffsetBalance: 100, prioritiseOffsetDuringAccumulation: false, mortgageAtRetirement: 'continue_repayments',
    }]
    expect(build(modelInputs).months[0]!.closingMortgageExcessOffsetNominal).toBe(0)
  })

  it('moves current excess offset to non-super under continue repayments without double counting', () => {
    const modelInputs = inputs()
    modelInputs.people[0]!.annualSalaryExcludingSuper = 0
    modelInputs.nonSuper.balance = 1_000
    modelInputs.debts = [{
      id: 'mortgage', name: 'Mortgage', type: 'mortgage',
      currentPrincipalBalance: 10_000, scheduledMonthlyRepaymentExcludingFees: 100,
      annualInterestRate: 0, annualFees: 0, repaymentType: 'principalAndInterest',
      currentOffsetBalance: 4_000, minimumRingfencedOffsetBalance: 1_000,
      prioritiseOffsetDuringAccumulation: false,
      mortgageAtRetirement: 'continue_repayments',
    }]
    const month = build(modelInputs).months[0]!
    expect(month.openingNonSuperBalanceNominal).toBe(4_000)
    expect(month.openingMortgageExcessOffsetNominal).toBe(0)
    expect(month.ringfencedOffsetEmergencyCashNominal).toBe(1_000)
    expect(month.debts[0]!.interestBearingBalanceNominal).toBe(9_000)
  })

  it('retains useful current excess offset under pay off and releases cash above principal', () => {
    const modelInputs = inputs()
    modelInputs.people[0]!.annualSalaryExcludingSuper = 0
    modelInputs.nonSuper.balance = 1_000
    modelInputs.debts = [{
      id: 'mortgage', name: 'Mortgage', type: 'mortgage',
      currentPrincipalBalance: 5_000, scheduledMonthlyRepaymentExcludingFees: 100,
      annualInterestRate: 0, annualFees: 0, repaymentType: 'principalAndInterest',
      currentOffsetBalance: 7_000, minimumRingfencedOffsetBalance: 1_000,
      prioritiseOffsetDuringAccumulation: true,
      mortgageAtRetirement: 'pay_off',
    }]
    const month = build(modelInputs).months[0]!
    expect(month.openingNonSuperBalanceNominal).toBe(3_000)
    expect(month.openingMortgageExcessOffsetNominal).toBe(4_000)
    expect(month.debts[0]!.interestNominal).toBe(0)
    expect(month.closingMortgageExcessOffsetNominal).toBe(3_900)
    expect(month.closingNonSuperBalanceNominal).toBe(3_000)
  })

  it('treats explicit ordinary mode independently from retirement payoff', () => {
    const modelInputs = inputs()
    modelInputs.people[0]!.annualSalaryExcludingSuper = 0
    modelInputs.nonSuper.balance = 1_000
    modelInputs.debts = [{
      id: 'mortgage', name: 'Mortgage', type: 'mortgage',
      currentPrincipalBalance: 5_000, scheduledMonthlyRepaymentExcludingFees: 100,
      annualInterestRate: 0, annualFees: 0, repaymentType: 'principalAndInterest',
      currentOffsetBalance: 4_000, minimumRingfencedOffsetBalance: 1_000,
      prioritiseOffsetDuringAccumulation: false,
      mortgageAtRetirement: 'pay_off',
    }]

    const month = build(modelInputs).months[0]!
    expect(month.openingNonSuperBalanceNominal).toBe(4_000)
    expect(month.openingMortgageExcessOffsetNominal).toBe(0)
  })

  it('invests the $30,000 opening excess when offset prioritisation is off and retirement payoff is selected', () => {
    const modelInputs = inputs()
    modelInputs.nonSuper.balance = 0
    modelInputs.debts = [{
      id: 'mortgage', name: 'Mortgage', type: 'mortgage',
      currentPrincipalBalance: 100_000, scheduledMonthlyRepaymentExcludingFees: 100,
      annualInterestRate: 0, annualFees: 0, repaymentType: 'principalAndInterest',
      currentOffsetBalance: 50_000, minimumRingfencedOffsetBalance: 20_000,
      prioritiseOffsetDuringAccumulation: false,
      mortgageAtRetirement: 'pay_off',
    }]

    const month = build(modelInputs).months[0]!
    expect(month.debts[0]!.openingOffsetBalanceNominal).toBe(20_000)
    expect(month.openingNonSuperBalanceNominal).toBe(30_000)
    expect(month.openingMortgageExcessOffsetNominal).toBe(0)
  })

  it('activates opening DR allocation before the first return and reconciles interest', () => {
    const modelInputs = inputs()
    modelInputs.nonSuper = {
      balance: 300_000,
      currentUnrealisedCapitalGain: 120_000,
      ownershipShareByPerson: { 'person-1': 1 },
      futureAdditionsOwnershipShareByPerson: { 'person-1': 1 },
    }
    modelInputs.debts = [{
      id: 'mortgage', name: 'Mortgage', type: 'mortgage',
      currentPrincipalBalance: 600_000,
      scheduledMonthlyRepaymentExcludingFees: 4_000,
      annualInterestRate: 0.06,
      annualFees: 0,
      repaymentType: 'principalAndInterest',
      currentOffsetBalance: 180_000,
      minimumRingfencedOffsetBalance: 30_000,
      prioritiseOffsetDuringAccumulation: false,
      mortgageAtRetirement: 'continue_repayments',
      debtRecycling: {
        enabled: true,
        currentDeductibleDebt: 200_000,
        currentDebtRecycledInvestmentsBalance: 100_000,
        ownershipShareByPerson: { 'person-1': 1 },
      },
    }]

    const month = build(modelInputs).months[0]!
    const debt = month.debts[0]!
    expect(month.openingRecycledNominal).toBe(150_000)
    expect(month.openingDirectRemainderNominal).toBe(0)
    expect(month.openingMortgageExcessOffsetNominal).toBe(0)
    expect(debt.openingDebtCharacterState).toMatchObject({
      privateDebtNominal: 250_000,
      deductibleDebtNominal: 350_000,
      linkedDeductiblePrincipalNominal: 350_000,
    })
    expect(debt.offsetAgainstPrivateNominal).toBe(30_000)
    expect(debt.offsetAgainstDeductibleNominal).toBe(0)
    expect(debt.privateInterestNominal).toBe(1_100)
    expect(debt.deductibleInterestNominal).toBe(1_750)
    expect(debt.interestNominal).toBe(2_850)
    expect(debt.baselinePrincipalPaidNominal).toBe(1_000)
    expect(debt.additionalPrivatePrincipalPaidNominal).toBe(150)
    expect(month.openingFireNonSuperState!.debtRecycled.balanceByPersonNominal['person-1']).toBe(250_000)
    expect(Object.values(month.openingFireNonSuperState!.ordinary.openingEmbeddedGainRemainingByPersonNominal).reduce((sum, value) => sum + value, 0) + Object.values(month.openingFireNonSuperState!.debtRecycled.openingEmbeddedGainRemainingByPersonNominal).reduce((sum, value) => sum + value, 0)).toBe(120_000)
    expect(Object.values(month.openingFireNonSuperState!.ordinary.openingGainLinkedMarketValueByPersonNominal).reduce((sum, value) => sum + value, 0) + Object.values(month.openingFireNonSuperState!.debtRecycled.openingGainLinkedMarketValueByPersonNominal).reduce((sum, value) => sum + value, 0)).toBe(300_000)
    expect(month.workingRecycledNominal).toBe(month.workingCashSurplusNominal)
    expect(debt.closingDebtCharacterState!.privateDebtNominal + debt.closingDebtCharacterState!.deductibleDebtNominal).toBe(debt.closingPrincipalBalanceNominal)
  })

  it('routes opening excess beyond NDD to direct investments only once', () => {
    const modelInputs = inputs()
    modelInputs.nonSuper.balance = 100_000
    modelInputs.debts = [{
      id: 'mortgage', name: 'Mortgage', type: 'mortgage',
      currentPrincipalBalance: 300_000, scheduledMonthlyRepaymentExcludingFees: 3_000,
      annualInterestRate: 0, annualFees: 0, repaymentType: 'principalAndInterest',
      currentOffsetBalance: 180_000, minimumRingfencedOffsetBalance: 30_000,
      prioritiseOffsetDuringAccumulation: false,
      mortgageAtRetirement: 'continue_repayments',
      debtRecycling: {
        enabled: true,
        currentDeductibleDebt: 200_000,
        currentDebtRecycledInvestmentsBalance: 50_000,
        ownershipShareByPerson: { 'person-1': 1 },
      },
    }]

    const month = build(modelInputs).months[0]!
    expect(month.openingRecycledNominal).toBe(100_000)
    expect(month.openingDirectRemainderNominal).toBe(50_000)
    expect(month.openingNonSuperBalanceNominal).toBe(250_000)
    expect(month.debts[0]!.openingDebtCharacterState).toMatchObject({
      privateDebtNominal: 0,
      deductibleDebtNominal: 300_000,
    })
    expect(month.workingRecycledNominal).toBe(0)
    expect(month.workingDirectAdditionNominal).toBe(
      month.workingCashSurplusNominal,
    )
  })

  it('prioritises useful offset and releases principal-created excess', () => {
    const modelInputs = inputs()
    modelInputs.nonSuper.balance = 0
    modelInputs.debts = [{
      id: 'mortgage', name: 'Mortgage', type: 'mortgage',
      currentPrincipalBalance: 1_000, scheduledMonthlyRepaymentExcludingFees: 100,
      annualInterestRate: 0, annualFees: 0, repaymentType: 'principalAndInterest',
      currentOffsetBalance: 1_000, minimumRingfencedOffsetBalance: 100,
      prioritiseOffsetDuringAccumulation: true,
      mortgageAtRetirement: 'continue_repayments',
    }]

    const month = build(modelInputs).months[0]!
    expect(month.openingMortgageExcessOffsetNominal).toBe(900)
    expect(month.releasedExcessOffsetNominal).toBe(100)
    expect(month.closingMortgageExcessOffsetNominal).toBe(800)
    expect(month.closingMortgageExcessOffsetNominal + 100).toBe(
      month.debts[0]!.closingPrincipalBalanceNominal,
    )
    expect(month.workingOffsetAllocationNominal).toBe(0)
    expect(month.workingDirectAdditionNominal).toBe(
      month.workingCashSurplusNominal,
    )
  })

  it.each([
    ['below principal', 4_000, 3_000, 0],
    ['exactly principal', 5_000, 4_000, 0],
    ['above principal', 7_000, 4_000, 2_000],
  ])('sets opening Prioritise Offset correctly when offset is %s', (_, currentOffset, expectedExcess, expectedDirect) => {
    const modelInputs = inputs()
    modelInputs.people[0]!.annualSalaryExcludingSuper = 0
    modelInputs.nonSuper.balance = 1_000
    modelInputs.debts = [{
      id: 'mortgage', name: 'Mortgage', type: 'mortgage',
      currentPrincipalBalance: 5_000, scheduledMonthlyRepaymentExcludingFees: 100,
      annualInterestRate: 0, annualFees: 0, repaymentType: 'principalAndInterest',
      currentOffsetBalance: currentOffset, minimumRingfencedOffsetBalance: 1_000,
      prioritiseOffsetDuringAccumulation: true,
      mortgageAtRetirement: 'continue_repayments',
    }]
    const month = build(modelInputs).months[0]!
    expect(month.openingMortgageExcessOffsetNominal).toBe(expectedExcess)
    expect(month.openingNonSuperBalanceNominal).toBe(1_000 + expectedDirect)
  })

  it('fills Prioritise Offset capacity before investing working surplus', () => {
    const modelInputs = inputs()
    modelInputs.nonSuper.balance = 0
    modelInputs.debts = [{
      id: 'mortgage', name: 'Mortgage', type: 'mortgage',
      currentPrincipalBalance: 10_000, scheduledMonthlyRepaymentExcludingFees: 100,
      annualInterestRate: 0, annualFees: 0, repaymentType: 'principalAndInterest',
      currentOffsetBalance: 100, minimumRingfencedOffsetBalance: 100,
      prioritiseOffsetDuringAccumulation: true,
      mortgageAtRetirement: 'continue_repayments',
    }]
    const month = build(modelInputs).months[0]!
    expect(month.workingOffsetAllocationNominal).toBe(
      month.workingCashSurplusNominal,
    )
    expect(month.workingDirectAdditionNominal).toBe(0)
    expect(month.closingNonSuperBalanceNominal).toBe(0)
  })

  it('mechanically differentiates direct, Prioritise Offset and DR strategies', () => {
    const base = inputs()
    base.nonSuper.balance = 0
    const baseMortgage = {
      id: 'mortgage', name: 'Mortgage', type: 'mortgage' as const,
      currentPrincipalBalance: 10_000, scheduledMonthlyRepaymentExcludingFees: 100,
      annualInterestRate: 0.12, annualFees: 0,
      repaymentType: 'principalAndInterest' as const,
      currentOffsetBalance: 1_000, minimumRingfencedOffsetBalance: 100,
      prioritiseOffsetDuringAccumulation: false,
      mortgageAtRetirement: 'continue_repayments' as const,
    }
    const direct = structuredClone(base)
    direct.debts = [{ ...baseMortgage, prioritiseOffsetDuringAccumulation: false }]
    const prioritised = structuredClone(base)
    prioritised.debts = [{ ...baseMortgage, prioritiseOffsetDuringAccumulation: true }]
    const recycled = structuredClone(base)
    recycled.debts = [{
      ...baseMortgage,
      prioritiseOffsetDuringAccumulation: false,
      debtRecycling: {
        enabled: true,
        currentDeductibleDebt: 0,
        currentDebtRecycledInvestmentsBalance: 0,
        ownershipShareByPerson: { 'person-1': 1 },
      },
    }]

    const directMonth = build(direct).months[0]!
    const prioritisedMonth = build(prioritised).months[0]!
    const recycledMonth = build(recycled).months[0]!
    expect(directMonth.debts[0]!.interestNominal).toBe(99)
    expect(prioritisedMonth.debts[0]!.interestNominal).toBe(90)
    expect(recycledMonth.debts[0]!.interestNominal).toBe(99)
    expect(directMonth.openingFireNonSuperState!.ordinary.balanceByPersonNominal['person-1']).toBe(900)
    expect(prioritisedMonth.openingNonSuperBalanceNominal).toBe(0)
    expect(recycledMonth.openingFireNonSuperState!.debtRecycled.balanceByPersonNominal['person-1']).toBe(900)
    expect(recycledMonth.debts[0]!.openingDebtCharacterState).toMatchObject({
      privateDebtNominal: 9_100,
      deductibleDebtNominal: 900,
    })
    expect(directMonth.debts[0]!.closingPrincipalBalanceNominal).toBe(
      recycledMonth.debts[0]!.closingPrincipalBalanceNominal,
    )
    expect(prioritisedMonth.debts[0]!.closingPrincipalBalanceNominal).toBeLessThan(
      directMonth.debts[0]!.closingPrincipalBalanceNominal,
    )
  })

  it('retains the Emergency fund when it exceeds remaining principal', () => {
    const modelInputs = inputs()
    modelInputs.debts = [{
      id: 'mortgage', name: 'Mortgage', type: 'mortgage',
      currentPrincipalBalance: 50, scheduledMonthlyRepaymentExcludingFees: 100,
      annualInterestRate: 0, annualFees: 0, repaymentType: 'principalAndInterest',
      currentOffsetBalance: 100, minimumRingfencedOffsetBalance: 100,
      prioritiseOffsetDuringAccumulation: true,
      mortgageAtRetirement: 'continue_repayments',
    }]
    const month = build(modelInputs).months[0]!
    expect(month.debts[0]!.closingPrincipalBalanceNominal).toBe(0)
    expect(month.closingMortgageExcessOffsetNominal).toBe(0)
    expect(month.ringfencedOffsetEmergencyCashNominal).toBe(100)
  })

  it('continuously recycles until NDD is exhausted, then invests directly', () => {
    const modelInputs = inputs()
    modelInputs.nonSuper.balance = 5_000
    modelInputs.debts = [{
      id: 'mortgage', name: 'Mortgage', type: 'mortgage',
      currentPrincipalBalance: 25_000, scheduledMonthlyRepaymentExcludingFees: 1_000,
      annualInterestRate: 0, annualFees: 0, repaymentType: 'principalAndInterest',
      currentOffsetBalance: 0, minimumRingfencedOffsetBalance: 0,
      prioritiseOffsetDuringAccumulation: false,
      mortgageAtRetirement: 'continue_repayments',
      debtRecycling: {
        enabled: true,
        currentDeductibleDebt: 5_000,
        currentDebtRecycledInvestmentsBalance: 5_000,
        ownershipShareByPerson: { 'person-1': 1 },
      },
    }]

    const months = build(modelInputs, '2026-11-01').months
    expect(months).toHaveLength(4)
    for (let index = 0; index < months.length; index += 1) {
      const month = months[index]!
      const debt = month.debts[0]!
      expect(
        debt.closingDebtCharacterState!.privateDebtNominal +
        debt.closingDebtCharacterState!.deductibleDebtNominal,
      ).toBeCloseTo(debt.closingPrincipalBalanceNominal, 10)
      expect(debt.closingDebtCharacterState!.linkedDeductiblePrincipalNominal).toBeLessThanOrEqual(
        debt.closingDebtCharacterState!.deductibleDebtNominal,
      )
      if (index > 0) {
        expect(debt.openingDebtCharacterState).toEqual(
          months[index - 1]!.debts[0]!.closingDebtCharacterState,
        )
      }
    }
    const exhaustionMonth = months.find((month) =>
      month.debts[0]!.closingDebtCharacterState!.privateDebtNominal === 0)
    expect(exhaustionMonth).toBeDefined()
    expect(exhaustionMonth!.workingRecycledNominal! +
      exhaustionMonth!.workingDirectAdditionNominal!).toBeCloseTo(
      exhaustionMonth!.workingCashSurplusNominal,
      10,
    )
    const afterExhaustion = months.slice(
      months.indexOf(exhaustionMonth!) + 1,
    )
    expect(afterExhaustion.every((month) =>
      month.workingRecycledNominal === 0 &&
      month.workingDirectAdditionNominal === month.workingCashSurplusNominal)).toBe(true)

    const candidateState = toRetirementOpeningState(months[1]!)
    expect(candidateState.fireNonSuperState).toEqual(
      months[1]!.openingFireNonSuperState,
    )
    expect(candidateState.debts[0]!.debtCharacterState).toEqual(
      months[1]!.debts[0]!.openingDebtCharacterState,
    )
    candidateState.fireNonSuperState!.ordinary.balanceByPersonNominal['person-1'] = 1
    expect(candidateState.fireNonSuperState).not.toEqual(
      months[1]!.openingFireNonSuperState,
    )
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
    modelInputs.assumptions.nonSuperNominalReturnAfterFeesBeforeTax = 0.12
    modelInputs.assumptions.incomeReturnShare = 1
    const path = build(modelInputs, '2026-09-01')
    // The dated marginal income-tax and Medicare context is applied before
    // converting the annual effective return to a monthly rate.
    const monthlyReturn = path.months[0]!.nonSuperInvestmentReturnNominal / 12_000
    expect(path.months[0]!.closingNonSuperBalanceNominal).toBeCloseTo(
      19_893.698363238713,
      10,
    )
    expect(path.months[1]!.closingNonSuperBalanceNominal).toBeCloseTo(
      19_893.698363238713 * (1 + monthlyReturn) + 7_815,
      10,
    )
    expect(path.months[0]!.nonSuperInvestmentReturnNominal).not.toBeCloseTo(
      12_000 * (0.12 / 12),
      6,
    )
  })

  it('applies each owner’s return and tax drags to their opening non-super holdings', () => {
    const modelInputs = debtRecyclingReturnInputs()
    const rates = calculateNonSuperMonthlyReturn(
      modelInputs, '2026-08-01', residentIncomeTaxRules2026_27, medicareRules2026_27,
      { A: 199_000, B: 0 }, 199_000,
    )
    expect(rates.monthlyEffectiveReturnByPerson.A).toBeCloseTo(monthlyWorkingReturnByPerson.A, 15)
    expect(rates.monthlyEffectiveReturnByPerson.B).toBeCloseTo(monthlyWorkingReturnByPerson.B, 15)

    const month = buildWorkingAccumulationPath({
      inputs: modelInputs, projectionStartDate: '2026-08-01', projectionEndDate: '2026-08-01',
    }).months[0]!
    expect(month.openingNonSuperBalanceByPersonNominal).toEqual({ A: 60_000, B: 40_000 })
    expect(month.nonSuperInvestmentReturnNominal).toBeCloseTo(442.4853827424, 6)
    expect(month.nonSuperInvestmentTaxDragNominal).toBeCloseTo(48.2783753618, 6)
    expect(month.estimatedFutureCgtDragNominal).toBeCloseTo(78.5109927614, 6)

    // Remove the month's contributions to recover the ledger just after the return.
    expect(month.closingNonSuperBalanceByPersonNominal.A! - month.workingDirectAdditionNominal!)
      .toBeCloseTo(60_000 * (1 + monthlyWorkingReturnByPerson.A), 6)
    expect(month.closingNonSuperBalanceByPersonNominal.B! - month.workingRecycledNominal!)
      .toBeCloseTo(40_000 * (1 + monthlyWorkingReturnByPerson.B), 6)
  })

  it('sums owner returns on the evolving opening ledger throughout working accumulation', () => {
    const { months } = buildWorkingAccumulationPath({
      inputs: debtRecyclingReturnInputs(), projectionStartDate: '2026-08-01', projectionEndDate: '2026-11-01',
    })
    expect(months).toHaveLength(4)
    for (const month of months) {
      expect(month.workingCashSurplusNominal).toBeGreaterThan(0)
      expect(month.workingRecycledNominal).toBeGreaterThan(0)
      const opening = month.openingNonSuperBalanceByPersonNominal
      const expectedReturn = opening.A! * monthlyWorkingReturnByPerson.A +
        opening.B! * monthlyWorkingReturnByPerson.B
      expect(Math.abs(month.nonSuperInvestmentReturnNominal - expectedReturn) / expectedReturn)
        .toBeLessThanOrEqual(1e-9)
    }
  })

  it('keeps the working return and tax drags for a single owner', () => {
    const couple = debtRecyclingReturnInputs()
    const modelInputs = inputs({
      assumptions: couple.assumptions,
      people: [couple.people[0]!],
      nonSuper: {
        balance: 100_000,
        ownershipShareByPerson: { A: 1 },
        futureAdditionsOwnershipShareByPerson: { A: 1 },
      },
    })
    const month = buildWorkingAccumulationPath({
      inputs: modelInputs, projectionStartDate: '2026-08-01', projectionEndDate: '2026-08-01',
    }).months[0]!

    expect(month.nonSuperInvestmentReturnNominal).toBeCloseTo(398.2436062860, 6)
    expect(month.nonSuperInvestmentTaxDragNominal).toBeCloseTo(80.4639589364, 6)
    expect(month.estimatedFutureCgtDragNominal).toBeCloseTo(91.9588102130, 6)
  })

  it('carries each owner’s closing non-super balance into the next month', () => {
    const modelInputs = inputs()
    modelInputs.household.relationshipStatus = 'couple'
    modelInputs.people.push(person({ id: 'person-2', annualSalaryExcludingSuper: 0, superBalance: 0 }))
    modelInputs.nonSuper.ownershipShareByPerson = { 'person-1': 0.5, 'person-2': 0.5 }
    modelInputs.nonSuper.futureAdditionsOwnershipShareByPerson = { 'person-1': 0.5, 'person-2': 0.5 }
    modelInputs.assumptions.nonSuperNominalReturnAfterFeesBeforeTax = 0.12
    modelInputs.assumptions.incomeReturnShare = 1

    const path = build(modelInputs, '2026-09-01')
    const first = path.months[0]!
    const second = path.months[1]!

    expect(Object.keys(first.openingNonSuperBalanceByPersonNominal)).toEqual(['person-1', 'person-2'])
    expect(first.openingNonSuperBalanceByPersonNominal).toEqual({ 'person-1': 6_000, 'person-2': 6_000 })
    expect(first.closingNonSuperBalanceByPersonNominal['person-1']).not.toBe(
      first.closingNonSuperBalanceByPersonNominal['person-2'],
    )
    expect(Object.values(first.closingNonSuperBalanceByPersonNominal).reduce((sum, value) => sum + value, 0)).toBe(
      first.closingNonSuperBalanceNominal,
    )
    expect(second.openingNonSuperBalanceByPersonNominal).toEqual(
      first.closingNonSuperBalanceByPersonNominal,
    )
    expect(second.openingNonSuperBalanceByPersonNominal).not.toBe(
      first.closingNonSuperBalanceByPersonNominal,
    )
  })
})
