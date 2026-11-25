import { describe, expect, it } from 'vitest'

import { calculateFirePlan, type FireInputs, type PersonInputs } from '../../src/engine'
import { superRules2026_27 } from '../../src/rules/super/2026-27'
import { retirementCashFlowReference } from '../helpers/retirementCashFlowReference'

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
      targetAge: 61,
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
    expenses: [{ id: 'living', name: 'Living', annualAmount: 1_200 }],
    debts: [],
  }
}

function expectRequirement(
  result: ReturnType<typeof calculateFirePlan>,
  expected: {
    living: number
    mortgage: number
    signedPostSuper: number
    positivePostSuperAtFire: number
    total: number
  },
) {
  expect(result.capitalRequirementAtFire).not.toBeNull()
  expect(result.capitalRequirementAtFire).toMatchObject({
    preSuperLivingCapitalAtFireReal: expected.living,
    preSuperMortgageCapitalAtFireReal: expected.mortgage,
  })
  // The signed gap is solved to the model's $1 internal tolerance.
  expect(result.capitalRequirementAtFire!.postSuperFundingGapAtFirstAccessReal)
    .toBeCloseTo(expected.signedPostSuper, 0)
  expect(result.capitalRequirementAtFire!.positivePostSuperGapCapitalAtFireReal)
    .toBeCloseTo(expected.positivePostSuperAtFire, 0)
  expect(result.capitalRequirementAtFire!.totalRequiredAccessibleCapitalAtFireReal)
    .toBeCloseTo(expected.total, 0)
}

describe('MODEL §23.3 access and working-cash formula goldens', () => {
  it('23.3.4: each partner funds spending only after their own access date', () => {
    const result = calculateFirePlan(inputs([
      person('older', '1966-08-01', 3_600),
      person('younger', '1969-08-01', 1_300),
    ], 0))

    // The older partner funds 36 × $100 from Aug 2026 through Jul 2029.
    // The younger partner funds the final 13 × $100 from Aug 2029 through Aug 2030.
    expect(result.fireDate).toBe('2026-08-01')
    expectRequirement(result, {
      living: 0,
      mortgage: 0,
      signedPostSuper: 0,
      positivePostSuperAtFire: 0,
      total: 0,
    })
    expect(result.projection).toHaveLength(49)
    expect(result.projection[35]!.date).toBe('2029-07-01')
    expect(result.projection[36]!.date).toBe('2029-08-01')
    expect(result.projection[48]!.date).toBe('2030-08-01')

    for (const [month, row] of result.projection.entries()) {
      const older = row.people.find(({ id }) => id === 'older')!
      const younger = row.people.find(({ id }) => id === 'younger')!
      expect(older.canAccessSuper, row.date).toBe(true)
      expect(older.superAccumulationBalanceReal + older.superRetirementBalanceReal, row.date)
        .toBe(Math.max(0, 3_600 - 100 * (month + 1)))
      expect(younger.canAccessSuper, row.date).toBe(month >= 36)
      expect(younger.superAccumulationBalanceReal + younger.superRetirementBalanceReal, row.date)
        .toBe(1_300 - 100 * Math.max(0, month - 35))
    }
  })

  it('23.3.5: later access to younger-partner super reduces the funding gap', () => {
    const older = person('older', '1966-08-01')
    const withoutSuper = calculateFirePlan(inputs([older, person('younger', '1972-08-01')], 10_000))
    const withSuper = calculateFirePlan(inputs([older, person('younger', '1972-08-01', 1_000)], 10_000))

    // Aug 2026 through Aug 2033 costs 85 × $100. From Aug 2032 there are
    // 13 payments left, so all $1,000 of later-access super can reduce the gap.
    expect(withoutSuper.fireDate).toBe('2026-08-01')
    expectRequirement(withoutSuper, {
      living: 0,
      mortgage: 0,
      signedPostSuper: 8_500,
      positivePostSuperAtFire: 8_500,
      total: 8_500,
    })
    expect(withoutSuper.projectedEndingBalanceAtFireReal).toBe(1_500)
    expect(withSuper.fireDate).toBe('2026-08-01')
    expectRequirement(withSuper, {
      living: 0,
      mortgage: 0,
      signedPostSuper: 7_500,
      positivePostSuperAtFire: 7_500,
      total: 7_500,
    })
    expect(withSuper.projectedEndingBalanceAtFireReal).toBe(2_500)
  })

  it('23.3.32: insufficient liquidity before the younger partner gains access delays FIRE', () => {
    const worker = { ...person('older', '1966-08-01'), annualSalaryExcludingSuper: 2_400 }
    const result = calculateFirePlan(inputs([worker, person('younger', '1969-08-01', 100_000)], 3_000))

    // Retiring after m working months needs (36 − m) × $100 before the
    // younger partner gains access. Accessible assets are $3,000 + $100m
    // plus the older partner's net SG. October still fails with at most
    // $3,240.80 against $3,400. November has $3,300 before SG and needs $3,300.
    expect(result.financialIndependenceDate).toBe('2026-11-01')
    expect(result.fireDate).toBe('2026-11-01')
    // The older partner is accessible at FIRE, so there is no pre-super bridge:
    // the shortfall is intermediate liquidity, not a bridge requirement.
    expect(result.capitalRequirementAtFire).toMatchObject({
      preSuperLivingCapitalAtFireReal: 0,
      preSuperMortgageCapitalAtFireReal: 0,
    })
  })

  it('23.3.43: negative saving draws down non-super during work', () => {
    const worker = { ...person('single', '1966-08-01'), annualSalaryExcludingSuper: 600 }
    const result = calculateFirePlan(inputs([worker], 1_000))

    // Each working month nets $50 − $100 = −$50 and adds $5.10 net SG.
    // After five months, $750 + $25.50 falls short of $800. After six,
    // $700 + $30.60 covers the remaining seven $100 payments.
    expect(result.fireDate).toBe('2027-02-01')
    expect(result.accessibleNonSuperAtFireReal).toBe(700)
    const workingMonths = result.projection.filter((row) => !row.hasRetired)
    expect(workingMonths.map((row) => row.date)).toEqual([
      '2026-08-01', '2026-09-01', '2026-10-01', '2026-11-01', '2026-12-01', '2027-01-01',
    ])
    for (const [month, row] of workingMonths.entries()) {
      expect(Math.abs(row.nonSuperBalanceReal - (1_000 - 50 * (month + 1))), row.date)
        .toBeLessThanOrEqual(1e-9)
    }
  })

  it('23.3.58: readiness waits until non-super can fund the full reserve', () => {
    const worker = { ...person('single', '1966-08-01', 1_300), annualSalaryExcludingSuper: 18_000 }
    const modelInputs = inputs([worker], 0)
    modelInputs.assumptions.retirementCashReserveMonths = 12
    const result = calculateFirePlan(modelInputs)

    // Super covers 13 × $100 at August core FI, with $0 non-super to fund
    // the 12 × $100 reserve. Working in August adds $1,500 − $100 = $1,400
    // to non-super, so September can fund the full $1,200.
    expect(result.financialIndependenceDate).toBe('2026-08-01')
    expect(result.strategyReadyDate).toBe('2026-09-01')
    expect(result.fireDate).toBe('2026-09-01')
    expect(result.sequenceOfReturns!.openingRetirementCashReserveAtFireReal).toBe(1_200)
    expect(result.sequenceOfReturns!.targetRetirementCashReserveAtFireReal).toBe(1_200)
    expect(result.sequenceOfReturns!.retirementCashReserveShortfallAtFireReal).toBe(0)
  })

  it('23.3.53: mid-month super access funds the retirement month', () => {
    const modelInputs = inputs([person('single', '1966-08-15', 1_300)], 0)
    const result = calculateFirePlan(modelInputs)

    // The access-date transition on 15 August precedes the month-end $100
    // withdrawal. The August closing balance is $1,300 − $100 = $1,200.
    expect(result.fireDate).toBe('2026-08-01')
    expectRequirement(result, {
      living: 0,
      mortgage: 0,
      signedPostSuper: 0,
      positivePostSuperAtFire: 0,
      total: 0,
    })
    expect(result.superAccessByPerson.single!.accessDate).toBe('2026-08-15')
    expect(result.superAccessByPerson.single!.projectedBalanceAtAccessReal).toBe(1_200)

    // With a positive return, the reference applies accumulation growth
    // in August before the access transition and retirement-phase growth thereafter.
    modelInputs.assumptions.superNominalReturnAfterFeesBeforeTax = 0.06
    const withReturn = calculateFirePlan(modelInputs)
    const reference = retirementCashFlowReference({
      asOfMonth: '2026-08-01',
      fireMonth: '2026-08-01',
      projectionEndMonth: '2027-08-01',
      dateOfBirth: '1966-08-15',
      openingNonSuper: 0,
      openingSuper: 1_300,
      annualLivingExpenseToday: 1_200,
      retirementMultiplier: 1,
      inflation: 0,
      nonSuperNominalReturn: 0,
      superNominalReturn: 0.06,
      retirementCashReserveMonths: 0,
      targetEndingBalanceReal: 0,
      transferBalanceCapAtCommencement: superRules2026_27.generalTransferBalanceCap.value,
    })

    expect(withReturn.fireDate).toBe('2026-08-01')
    expect(reference.feasible).toBe(true)
    expect(withReturn.projection).toHaveLength(reference.months.length)
    for (const [month, expected] of reference.months.entries()) {
      const row = withReturn.projection[month]!
      const projected = row.people.find(({ id }) => id === 'single')!
      expect(row.date).toBe(expected.month)
      expect(Math.abs(projected.superAccumulationBalanceReal - expected.accumulationSuper.closing), row.date)
        .toBeLessThanOrEqual(1e-6)
      expect(Math.abs(projected.superRetirementBalanceReal - expected.retirementPhaseSuper.closing), row.date)
        .toBeLessThanOrEqual(1e-6)
    }
  })
})
