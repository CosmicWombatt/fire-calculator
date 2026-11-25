import { describe, expect, it } from 'vitest'

import { calculateFirePlan, type FireInputs, type PersonInputs } from '../../src/engine'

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

describe('calculation engine acceptance scenarios', () => {
  it('funds a zero-return, zero-inflation plan with no mortgage or super', () => {
    const modelInputs = inputs([person('single', '1966-08-01')], 61, 1_300)
    modelInputs.expenses = [{ id: 'living', name: 'Living', annualAmount: 1_200 }]

    const result = calculateFirePlan(modelInputs)

    // August 2026 through August 2027 is 13 end-of-month payments of $100.
    // Super is accessible at retirement opening but its balance is zero, so all
    // $1,300 is the post-access gap and there is no pre-super bridge.
    expect(result.fireDate).toBe('2026-08-01')
    expectRequirement(result, {
      living: 0,
      mortgage: 0,
      signedPostSuper: 1_300,
      positivePostSuperAtFire: 1_300,
      total: 1_300,
    })
    expect(result.accessibleNonSuperAtFireReal).toBe(1_300)
    expect(result.projectedEndingBalanceAtFireReal).toBe(0)
    expect(result.superAccessByPerson.single!.accessDate).toBe('2026-08-01')
  })

  it('uses immediately accessible super before requiring non-super capital', () => {
    const modelInputs = inputs([person('single', '1966-08-01', 1_000)], 61, 300)
    modelInputs.expenses = [{ id: 'living', name: 'Living', annualAmount: 1_200 }]

    const result = calculateFirePlan(modelInputs)

    // Thirteen $100 payments cost $1,300. The existing $1,000 super balance is
    // accessible at opening, leaving an independently known $300 cash gap.
    expect(result.fireDate).toBe('2026-08-01')
    expectRequirement(result, {
      living: 0,
      mortgage: 0,
      signedPostSuper: 300,
      positivePostSuperAtFire: 300,
      total: 300,
    })
    expect(result.accessibleNonSuperAtFireReal).toBe(300)
    expect(result.projectedEndingBalanceAtFireReal).toBe(0)
  })

  it('bridges exactly one expense month before super access', () => {
    const modelInputs = inputs([person('single', '1966-09-15', 1_300)], 61, 100)
    modelInputs.expenses = [{ id: 'living', name: 'Living', annualAmount: 1_200 }]

    const result = calculateFirePlan(modelInputs)

    // Retirement starts 1 August. Access occurs 15 September, before September's
    // end-of-month transaction. Only August's $100 expense is pre-super; the
    // $1,300 super balance exactly funds September 2026 through September 2027.
    expect(result.fireDate).toBe('2026-08-01')
    expectRequirement(result, {
      living: 100,
      mortgage: 0,
      signedPostSuper: 0,
      positivePostSuperAtFire: 0,
      total: 100,
    })
    expect(result.accessibleNonSuperAtFireReal).toBe(100)
    expect(result.projectedEndingBalanceAtFireReal).toBe(0)
    expect(result.superAccessByPerson.single!.accessDate).toBe('2026-09-15')
  })

  it('funds a fixed two-payment mortgage with zero investment return', () => {
    const modelInputs = inputs([person('single', '1966-08-01')], 61, 200)
    modelInputs.debts = [{
      id: 'mortgage',
      name: 'Two-payment mortgage',
      type: 'mortgage',
      currentPrincipalBalance: 200,
      scheduledMonthlyRepaymentExcludingFees: 100,
      annualInterestRate: 0,
      annualFees: 0,
      repaymentType: 'principalAndInterest',
      currentOffsetBalance: 0,
      minimumRingfencedOffsetBalance: 0,
      prioritiseOffsetDuringAccumulation: false,
      mortgageAtRetirement: 'continue_repayments',
    }]

    const result = calculateFirePlan(modelInputs)

    // With zero interest and fees, the mortgage produces exactly two $100
    // end-of-month payments. Super access is immediate, so both are post-access.
    expect(result.fireDate).toBe('2026-08-01')
    expectRequirement(result, {
      living: 0,
      mortgage: 0,
      signedPostSuper: 200,
      positivePostSuperAtFire: 200,
      total: 200,
    })
    expect(result.accessibleNonSuperAtFireReal).toBe(200)
    expect(result.projectedEndingBalanceAtFireReal).toBe(0)
    expect(result.projection.slice(0, 2).map(({ debtRepaymentsReal }) => debtRepaymentsReal)).toEqual([100, 100])
    expect(result.projection.slice(2).every(({ debtRepaymentsReal }) => debtRepaymentsReal === 0)).toBe(true)
  })

  it('preserves a positive target ending balance from a large non-super balance', () => {
    const modelInputs = inputs([person('single', '1966-08-01')], 61, 10_000)
    modelInputs.assumptions.targetEndingBalanceReal = 4_000

    const result = calculateFirePlan(modelInputs)

    // There are no cash flows or returns. Exactly $4,000 must remain at the end,
    // so the signed gap and total requirement are $4,000 and the surplus is $6,000.
    expect(result.fireDate).toBe('2026-08-01')
    expectRequirement(result, {
      living: 0,
      mortgage: 0,
      signedPostSuper: 4_000,
      positivePostSuperAtFire: 4_000,
      total: 4_000,
    })
    expect(result.accessibleNonSuperAtFireReal).toBe(10_000)
    expect(result.capitalSurplusAtFireReal).toBeCloseTo(6_000, 0)
    expect(result.projectedEndingBalanceAtFireReal).toBe(10_000)
  })

  it('returns no FIRE for plainly insufficient non-super capital', () => {
    const modelInputs = inputs([person('single', '1966-08-01')], 61, 0)
    modelInputs.expenses = [{ id: 'living', name: 'Living', annualAmount: 12_000 }]

    const result = calculateFirePlan(modelInputs)

    // There is no salary, super, return, or starting capital from which even the
    // first $1,000 monthly expense could be paid at any candidate date.
    expect(result.fireDate).toBeNull()
    expect(result.capitalRequirementAtFire).toBeNull()
    expect(result.accessibleNonSuperAtFireReal).toBeNull()
    expect(result.projectedEndingBalanceAtFireReal).toBeNull()
  })

  it('keeps staggered spouse access dates independent', () => {
    const modelInputs = inputs(
      [
        person('older', '1966-08-01'),
        person('younger', '1967-10-20'),
      ],
      61,
      1_000,
    )

    const result = calculateFirePlan(modelInputs)

    // With no spending or terminal target, the large balance makes the opening
    // month feasible. Preservation ages are person-specific: the older spouse is
    // accessible at opening while the younger spouse waits until 20 October 2027.
    expect(result.fireDate).toBe('2026-08-01')
    expectRequirement(result, {
      living: 0,
      mortgage: 0,
      signedPostSuper: 0,
      positivePostSuperAtFire: 0,
      total: 0,
    })
    expect(result.accessibleNonSuperAtFireReal).toBe(1_000)
    expect(result.projectedEndingBalanceAtFireReal).toBe(1_000)
    expect(result.superAccessByPerson).toMatchObject({
      older: { accessDate: '2026-08-01' },
      younger: { accessDate: '2027-10-20' },
    })
    expect(result.projection[0]!.people.find(({ id }) => id === 'older')!.canAccessSuper).toBe(true)
    expect(result.projection[0]!.people.find(({ id }) => id === 'younger')!.canAccessSuper).toBe(false)
  })
})
