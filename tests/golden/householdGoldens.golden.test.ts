import { afterEach, describe, expect, it, vi } from 'vitest'

import { calculateFirePlan, FireInputValidationError, type FireInputs, type PersonInputs } from '../../src/engine'
import * as accumulation from '../../src/model/accumulate'
import { firePlanInputs } from '../helpers/firePlanInputs'

function person(
  id: string,
  dateOfBirth: string,
  superBalance = 0,
): PersonInputs {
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
  people: PersonInputs[],
  targetAge: number,
  nonSuperBalance: number,
): FireInputs {
  return {
    asOfDate: '2026-08-01',
    household: {
      relationshipStatus: people.length === 1 ? 'single' : 'couple',
      homeownership: 'homeowner',
      assumeAgePensionResidenceEligible: false,
    },
    assumptions: {
      inflation: 0,
      nonSuperNominalReturnAfterFeesBeforeTax: 0,
      superNominalReturnAfterFeesBeforeTax: 0,
      incomeReturnShare: 0,
      frankingCreditRate: 0,
      targetAge,
      targetEndingBalanceReal: 0,
      retirementCashReserveMonths: 0,
      additionalWorkAfterFireMonths: 0,
    },
    people,
    nonSuper: {
      balance: nonSuperBalance,
      ownershipShareByPerson: Object.fromEntries(people.map((person) => [person.id, 1 / people.length])),
      futureAdditionsOwnershipShareByPerson: Object.fromEntries(people.map((person) => [person.id, 1 / people.length])),
    },
    expenses: [],
    debts: [],
  }
}

function openingGainInputs(): FireInputs {
  const modelInputs = inputs([person('single', '1966-08-01')], 70, 2_000_000)
  modelInputs.assumptions.inflation = 0.025
  modelInputs.assumptions.nonSuperNominalReturnAfterFeesBeforeTax = 0.05
  modelInputs.expenses = [{ id: 'living', name: 'Living', annualAmount: 80_000 }]
  return modelInputs
}

const owners = ['a', 'b'] as const
type Owner = typeof owners[number]

function soleOwnership(owner: Owner) {
  return { a: Number(owner === 'a'), b: Number(owner === 'b') }
}

// The continue_repayments household from fireDebtRecyclingOwnership.test.ts.
function couple(drOwner: Owner, futureOwner: Owner): FireInputs {
  const modelInputs = firePlanInputs()
  modelInputs.household = {
    relationshipStatus: 'couple',
    homeownership: 'homeowner',
    assumeAgePensionResidenceEligible: true,
  }
  modelInputs.people = owners.map((id) => ({
    ...modelInputs.people[0]!,
    id,
    dateOfBirth: '1959-01-15',
    annualSalaryExcludingSuper: 120_000,
  }))
  modelInputs.assumptions.targetAge = 69
  modelInputs.assumptions.additionalWorkAfterFireMonths = 3
  modelInputs.assumptions.nonSuperNominalReturnAfterFeesBeforeTax = 0.14
  modelInputs.assumptions.incomeReturnShare = 1
  modelInputs.nonSuper = {
    balance: 490_000,
    ownershipShareByPerson: { a: 0.5, b: 0.5 },
    futureAdditionsOwnershipShareByPerson: soleOwnership(futureOwner),
  }
  modelInputs.expenses = [{ id: 'living', name: 'Living', annualAmount: 24_000 }]
  modelInputs.debts = [{
    id: 'mortgage',
    name: 'Mortgage',
    type: 'mortgage',
    currentPrincipalBalance: 45_000,
    scheduledMonthlyRepaymentExcludingFees: 1_000,
    annualInterestRate: 0.06,
    annualFees: 0,
    repaymentType: 'principalAndInterest',
    currentOffsetBalance: 0,
    minimumRingfencedOffsetBalance: 0,
    prioritiseOffsetDuringAccumulation: false,
    mortgageAtRetirement: 'continue_repayments',
    debtRecycling: {
      enabled: true,
      currentDeductibleDebt: 20_000,
      currentDebtRecycledInvestmentsBalance: modelInputs.nonSuper.balance,
      ownershipShareByPerson: soleOwnership(drOwner),
    },
  }]
  return modelInputs
}

describe('MODEL §23.3 whole-household goldens', () => {
  afterEach(() => vi.restoreAllMocks())

  it('23.3.41: aligns financial independence, strategy readiness and FIRE with zero additional work', () => {
    const modelInputs = inputs([{
      ...person('single', '1966-08-01'),
      annualSalaryExcludingSuper: 2_400,
    }], 61, 1_150)
    modelInputs.expenses = [{ id: 'living', name: 'Living', annualAmount: 1_200 }]

    const result = calculateFirePlan(modelInputs)

    // August retirement needs 13 × $100, more than the opening $1,150.
    // August's untaxed $200 pay leaves $100 after expenses, so September
    // starts with $1,250 plus August's SG and needs only 12 × $100.
    expect(result.financialIndependenceDate).toBe('2026-09-01')
    expect(result.strategyReadyDate).toBe('2026-09-01')
    expect(result.fireDate).toBe('2026-09-01')
  })

  it('23.3.74: rejects Prioritise offset with debt recycling before building the working path', () => {
    const modelInputs = inputs([person('single', '1966-08-01')], 61, 1_000)
    modelInputs.debts = [{
      id: 'mortgage',
      name: 'Mortgage',
      type: 'mortgage',
      currentPrincipalBalance: 1_000,
      scheduledMonthlyRepaymentExcludingFees: 100,
      annualInterestRate: 0,
      annualFees: 0,
      repaymentType: 'principalAndInterest',
      currentOffsetBalance: 0,
      minimumRingfencedOffsetBalance: 0,
      prioritiseOffsetDuringAccumulation: true,
      mortgageAtRetirement: 'continue_repayments',
      debtRecycling: {
        enabled: true,
        currentDeductibleDebt: 100,
        currentDebtRecycledInvestmentsBalance: 100,
        ownershipShareByPerson: { single: 1 },
      },
    }]
    const build = vi.spyOn(accumulation, 'buildWorkingAccumulationPath')

    let error: unknown
    try {
      calculateFirePlan(modelInputs)
    } catch (caught) {
      error = caught
    }

    // MODEL §5.5 makes the working strategies mutually exclusive. MODEL §19
    // assigns the validation error to the debt recycling flag.
    expect(error).toBeInstanceOf(FireInputValidationError)
    expect(error).toMatchObject({
      errors: expect.arrayContaining([expect.objectContaining({
        code: 'INCOMPATIBLE_WORKING_MORTGAGE_STRATEGIES',
        path: 'debts[0].debtRecycling.enabled',
      })]),
    })
    expect(build).not.toHaveBeenCalled()
  })

  it('23.3.80: gives identical plans for omitted, undefined and zero opening gain', () => {
    const base = openingGainInputs()
    const omitted = { ...base, nonSuper: { ...base.nonSuper } }
    delete omitted.nonSuper.currentUnrealisedCapitalGain
    const undefinedGain = { ...base, nonSuper: { ...base.nonSuper, currentUnrealisedCapitalGain: undefined } }
    const zeroGain = { ...base, nonSuper: { ...base.nonSuper, currentUnrealisedCapitalGain: 0 } }

    // MODEL §7.9.4A treats the missing opening gain as zero.
    const expected = calculateFirePlan(zeroGain)
    expect(calculateFirePlan(omitted)).toEqual(expected)
    expect(calculateFirePlan(undefinedGain)).toEqual(expected)
  })

  it('23.3.81: requires more accessible capital with a higher opening gain', () => {
    const base = openingGainInputs()
    const lowGain = calculateFirePlan({
      ...base, nonSuper: { ...base.nonSuper, currentUnrealisedCapitalGain: 100_000 },
    })
    const highGain = calculateFirePlan({
      ...base, nonSuper: { ...base.nonSuper, currentUnrealisedCapitalGain: 1_500_000 },
    })

    // At the opening ratios, $80,000 of sales realises $60,000 of gain at 75%
    // versus $4,000 at 5%. The 30% income-tax floor in MODEL §7.9.4A applies
    // to both. The larger tax bill needs larger gross sales to fund spending.
    expect(lowGain.fireDate).toBe('2026-08-01')
    expect(highGain.fireDate).toBe('2026-08-01')
    expect(highGain.capitalRequirementAtFire!.totalRequiredAccessibleCapitalAtFireReal)
      .toBeGreaterThan(lowGain.capitalRequirementAtFire!.totalRequiredAccessibleCapitalAtFireReal)
  })

  it('23.3.35: compares the homeowner and non-homeowner Age Pension', () => {
    const modelInputs = inputs([person('single', '1958-01-15')], 70, 433_000)
    modelInputs.asOfDate = '2026-10-01'
    modelInputs.household.assumeAgePensionResidenceEligible = true
    const homeowner = calculateFirePlan(modelInputs)
    const nonHomeowner = calculateFirePlan({
      ...modelInputs, household: { ...modelInputs.household, homeownership: 'nonHomeowner' },
    })

    // September deeming gives $14,901.50/year ($66,800 × 1.75% +
    // $366,200 × 3.75%). The income test gives $1,064.132692 per fortnight
    // after tapering $1,237.70 by half the deemed income above $226.
    // The homeowner assets test deducts $3 per $1,000 above $333,000,
    // leaving $937.70. The non-homeowner is below $600,000, so the income
    // test binds. Convert each binding rate to a month by multiplying by 26 / 12.
    expect(homeowner.fireDate).toBe('2026-10-01')
    expect(nonHomeowner.fireDate).toBe('2026-10-01')
    expect(homeowner.projection[0]!.date).toBe('2026-10-01')
    expect(nonHomeowner.projection[0]!.date).toBe('2026-10-01')
    expect(homeowner.projection[0]!.agePensionReal).toBeCloseTo(2_031.683333333333, 6)
    expect(nonHomeowner.projection[0]!.agePensionReal).toBeCloseTo(2_305.620833333333, 6)
  })

  it('23.3.72: directs additions wholly to the future owner once private debt reaches zero', () => {
    const build = vi.spyOn(accumulation, 'buildWorkingAccumulationPath')

    for (const [drOwner, futureOwner] of [['a', 'b'], ['b', 'a']] as const) {
      build.mockClear()
      const result = calculateFirePlan(couple(drOwner, futureOwner))
      expect(result.fireDate).not.toBeNull()
      expect(build).toHaveBeenCalledTimes(1)
      const path = build.mock.results[0]!.value as accumulation.WorkingAccumulationPath
      const working = path.months.filter(({ month }) => month < result.fireDate!)
      const firstDirectIndex = working.findIndex(({ workingDirectAdditionNominal }) =>
        workingDirectAdditionNominal! > 0,
      )

      // Surplus first converts the remaining private debt. Any remainder
      // and later contributions go entirely to the selected ordinary owner.
      expect(firstDirectIndex).toBeGreaterThan(0)
      expect(working[firstDirectIndex - 1]!.debts[0]!.closingDebtCharacterState!.privateDebtNominal)
        .toBeGreaterThan(0)

      for (const month of working.slice(firstDirectIndex)) {
        expect(month.debts[0]!.closingDebtCharacterState!.privateDebtNominal).toBe(0)
        const openingOrdinary = month.openingFireNonSuperState!.ordinary.balanceByPersonNominal[futureOwner]!
        const closingOrdinary = month.closingFireNonSuperState!.ordinary.balanceByPersonNominal
        // Both owners have the same working marginal rates (MODEL §7.9.2, §7.9.5),
        // so apportion the return by opening balance before measuring additions.
        const ordinaryReturn = month.nonSuperInvestmentReturnNominal *
          (openingOrdinary / month.openingNonSuperBalanceNominal)
        const ordinaryAddition = closingOrdinary[futureOwner]! - openingOrdinary - ordinaryReturn
        expect(Math.abs(ordinaryAddition - month.workingDirectAdditionNominal!)).toBeLessThanOrEqual(1e-6)
        expect(Math.abs(closingOrdinary[drOwner]!)).toBeLessThanOrEqual(1e-6)
      }
    }
  })
})
