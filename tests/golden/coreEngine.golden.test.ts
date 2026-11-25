import { describe, expect, it } from 'vitest'

import { calculateFirePlan } from '../../src/model/calculateFirePlan'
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

function inputs(people: PersonInputs[], targetAge: number): FireInputs {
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
      balance: 0,
      ownershipShareByPerson: Object.fromEntries(people.map((person) => [person.id, 1 / people.length])),
      futureAdditionsOwnershipShareByPerson: Object.fromEntries(people.map((person) => [person.id, 1 / people.length])),
    },
    expenses: [],
    debts: [],
  }
}

function mortgage(
  strategy: 'continue_repayments' | 'pay_off',
  offset = 0,
): MortgageInput {
  return {
    id: 'mortgage',
    name: 'Synthetic mortgage',
    type: 'mortgage',
    currentPrincipalBalance: 1_000,
    scheduledMonthlyRepaymentExcludingFees: 110,
    annualInterestRate: 0.12,
    annualFees: 120,
    repaymentType: 'principalAndInterest',
    currentOffsetBalance: offset,
    minimumRingfencedOffsetBalance: offset,
    prioritiseOffsetDuringAccumulation: strategy === 'pay_off',
    mortgageAtRetirement: strategy,
  }
}

describe('privacy-safe complete-engine golden scenarios', () => {
  it('scenario 1: a single person reaches FIRE before age 60 without a mortgage', () => {
    const modelInputs = inputs([person('single', '1990-01-15')], 61)

    const result = calculateFirePlan(modelInputs)

    // No spending and a zero terminal target require exactly zero capital, so
    // the first projection month is independently known to be feasible.
    expect(result.fireDate).toBe('2026-08-01')
    expect(result.fireAgeByPerson).toEqual({ single: 36 })
    expect(result.projectionEndDate).toBe('2051-01-01')
    expect(result.validation.authoritativeRetirementSimulationValidated).toBe(true)
  })

  it('scenarios 2 and 3: a couple FIREs before 60 and shares an access month', () => {
    const modelInputs = inputs(
      [
        person('a', '1990-01-05'),
        person('b', '1990-01-20'),
      ],
      61,
    )

    const result = calculateFirePlan(modelInputs)

    expect(result.fireDate).toBe('2026-08-01')
    expect(result.fireAgeByPerson).toEqual({ a: 36, b: 36 })
    expect(result.superAccessByPerson.a!.accessDate).toBe('2050-01-05')
    expect(result.superAccessByPerson.b!.accessDate).toBe('2050-01-20')
    expect(
      result.superAccessByPerson.a!.accessDate.slice(0, 7),
    ).toBe(result.superAccessByPerson.b!.accessDate.slice(0, 7))
  })

  it('scenario 4: a three-year age gap keeps the younger spouse locked', () => {
    const modelInputs = inputs(
      [
        person('older', '1966-08-15'),
        person('younger', '1969-08-15'),
      ],
      61,
    )

    const result = calculateFirePlan(modelInputs)

    expect(result.fireDate).toBe('2026-08-01')
    expect(result.superAccessByPerson.older!.accessDate).toBe('2026-08-15')
    expect(result.superAccessByPerson.younger!.accessDate).toBe('2029-08-15')
    const august = result.projection[0]!
    expect(august.people.find(({ id }) => id === 'older')!.canAccessSuper).toBe(true)
    expect(august.people.find(({ id }) => id === 'younger')!.canAccessSuper).toBe(false)
  })

  it('scenarios 7 and 8: continued mortgage interest uses only the minimum offset', () => {
    const withoutOffset = inputs([person('single', '1960-01-15')], 68)
    withoutOffset.nonSuper.balance = 10_000
    withoutOffset.debts = [mortgage('continue_repayments')]
    const withOffset = structuredClone(withoutOffset)
    withOffset.debts[0]!.minimumRingfencedOffsetBalance = 400
    withOffset.debts[0]!.currentOffsetBalance = 400

    const noOffsetResult = calculateFirePlan(withoutOffset)
    const offsetResult = calculateFirePlan(withOffset)

    expect(noOffsetResult.fireDate).toBe('2026-08-01')
    expect(offsetResult.fireDate).toBe('2026-08-01')
    // Month one: 12% / 12 on $1,000 is $10; with $400 ring-fenced offset it is $6.
    expect(noOffsetResult.projection[0]!.debtRepaymentsReal).toBe(120)
    expect(offsetResult.projection[0]!.debtRepaymentsReal).toBe(120)
    expect(noOffsetResult.projection[0]!.debtBalanceReal).toBe(900)
    expect(offsetResult.projection[0]!.debtBalanceReal).toBe(896)
    expect(offsetResult.ringfencedOffsetEmergencyCashAtFireReal).toBe(400)
    expect(offsetResult.accessibleNonSuperAtFireReal).toBe(10_000)
  })

  it('scenarios 16–18 and 47: opening payoff uses accessible assets and preserves offset', () => {
    const modelInputs = inputs([person('single', '1960-01-15')], 68)
    modelInputs.nonSuper.balance = 2_000
    modelInputs.debts = [mortgage('pay_off', 400)]

    const result = calculateFirePlan(modelInputs)
    const firstMonth = result.projection[0]!

    expect(result.fireDate).toBe('2026-08-01')
    expect(result.capitalRequirementAtFire).toMatchObject({
      preSuperMortgageCapitalAtFireReal: 0,
    })
    expect(firstMonth.debtBalanceReal).toBe(0)
    expect(firstMonth.debtRepaymentsReal).toBe(0)
    expect(firstMonth.ringfencedOffsetEmergencyCashReal).toBe(400)
    expect(result.projection.slice(1).every(({ debtRepaymentsReal }) => debtRepaymentsReal === 0)).toBe(true)
  })

  it('scenario 40: a positive target legacy is independently preserved', () => {
    const modelInputs = inputs([person('single', '1960-01-15')], 68)
    modelInputs.nonSuper.balance = 500
    modelInputs.assumptions.targetEndingBalanceReal = 500

    const result = calculateFirePlan(modelInputs)

    expect(result.fireDate).toBe('2026-08-01')
    expect(result.capitalRequirementAtFire!.totalRequiredAccessibleCapitalAtFireReal).toBe(500)
    expect(result.projectedEndingBalanceAtFireReal).toBe(500)
  })
})
