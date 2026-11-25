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

function mortgage(
  principal: number,
  mortgageAtRetirement: FireInputs['debts'][number]['mortgageAtRetirement'],
): FireInputs['debts'][number] {
  return {
    id: 'mortgage',
    name: 'Mortgage',
    type: 'mortgage',
    currentPrincipalBalance: principal,
    scheduledMonthlyRepaymentExcludingFees: 100,
    annualInterestRate: 0,
    annualFees: 0,
    repaymentType: 'principalAndInterest',
    currentOffsetBalance: 0,
    minimumRingfencedOffsetBalance: 0,
    prioritiseOffsetDuringAccumulation: false,
    mortgageAtRetirement,
  }
}

describe('MODEL §23.3 bridge and mortgage formula goldens', () => {
  it('23.3.12 and 23.3.13: continued repayments span the access date', () => {
    const modelInputs = inputs([person('single', '1966-10-15')], 61, 400)
    modelInputs.debts = [mortgage(400, 'continue_repayments')]

    const result = calculateFirePlan(modelInputs)
    const withoutMortgage = calculateFirePlan({ ...modelInputs, debts: [] })
    const withOpeningAccess = calculateFirePlan({
      ...modelInputs,
      people: [person('single', '1966-08-01')],
    })

    // Four end-of-month payments of $100 clear the debt. August and September
    // require $200 before access, and October and November require $200 after.
    // Removing the debt eliminates the requirement. Opening access moves the
    // $200 mortgage bridge into the post-access gap, leaving the total at $400.
    expect(result.fireDate).toBe('2026-08-01')
    expectRequirement(result, {
      living: 0,
      mortgage: 200,
      signedPostSuper: 200,
      positivePostSuperAtFire: 200,
      total: 400,
    })
    expectRequirement(withoutMortgage, {
      living: 0,
      mortgage: 0,
      signedPostSuper: 0,
      positivePostSuperAtFire: 0,
      total: 0,
    })
    expectRequirement(withOpeningAccess, {
      living: 0,
      mortgage: 0,
      signedPostSuper: 400,
      positivePostSuperAtFire: 400,
      total: 400,
    })

    // With $400 super, the post-access payments are funded by super, so the
    // two pre-super payments are exactly the required non-super capital.
    // Late access needs $200 (signed gap 200 − 400 = −200); opening access needs 0.
    const withSuper = (dateOfBirth: string) => calculateFirePlan({
      ...modelInputs,
      people: [person('single', dateOfBirth, 400)],
    })
    expectRequirement(withSuper('1966-10-15'), {
      living: 0,
      mortgage: 200,
      signedPostSuper: -200,
      positivePostSuperAtFire: 0,
      total: 200,
    })
    expectRequirement(withSuper('1966-08-01'), {
      living: 0,
      mortgage: 0,
      signedPostSuper: 0,
      positivePostSuperAtFire: 0,
      total: 0,
    })
  })

  it('23.3.15: pay_off before access needs the full principal', () => {
    const modelInputs = inputs([person('single', '1966-10-15')], 61, 500)
    modelInputs.debts = [mortgage(500, 'pay_off')]

    const result = calculateFirePlan(modelInputs)
    const continuing = calculateFirePlan({
      ...modelInputs,
      debts: [mortgage(500, 'continue_repayments')],
    })

    // Paying off at August opening requires all $500 before October access.
    // Continuing spreads the $500 across two pre-access payments in August
    // and September and three post-access payments from October to December.
    expect(result.fireDate).toBe('2026-08-01')
    expectRequirement(result, {
      living: 0,
      mortgage: 500,
      signedPostSuper: 0,
      positivePostSuperAtFire: 0,
      total: 500,
    })
    expect(result.projection[0]!.debtBalanceReal).toBe(0)
    expectRequirement(continuing, {
      living: 0,
      mortgage: 200,
      signedPostSuper: 300,
      positivePostSuperAtFire: 300,
      total: 500,
    })
  })

  it('23.3.16 and 23.3.54: super accessible at opening funds pay_off', () => {
    const modelInputs = inputs([person('single', '1966-08-01', 500)], 61, 0)
    modelInputs.debts = [mortgage(500, 'pay_off')]

    const result = calculateFirePlan(modelInputs)

    // Access at August opening is a start_of_month point (§14.1), so the
    // $500 opening super balance can fund the $500 opening payoff. §18 reads
    // the access balance after that month's withdrawals.
    expect(result.fireDate).toBe('2026-08-01')
    expectRequirement(result, {
      living: 0,
      mortgage: 0,
      signedPostSuper: 0,
      positivePostSuperAtFire: 0,
      total: 0,
    })
    expect(result.superAccessByPerson.single!.accessDate).toBe('2026-08-01')
    expect(result.superAccessByPerson.single!.projectedBalanceAtAccessReal).toBe(0)
    expect(result.projection[0]!.debtBalanceReal).toBe(0)
  })

  it('23.3.54: opening access discounts the post-access gap over zero periods', () => {
    const modelInputs = inputs([person('single', '1966-08-01')], 61, 500)
    modelInputs.assumptions.nonSuperNominalReturnAfterFeesBeforeTax = 0.06
    modelInputs.debts = [mortgage(500, 'pay_off')]

    const result = calculateFirePlan(modelInputs)

    // With no super, the $500 payoff is a post-access gap at the August
    // opening. Zero return periods (§14.1, §14.6) leave it undiscounted at
    // 6%; one period would give about $497.6.
    expect(result.fireDate).toBe('2026-08-01')
    expectRequirement(result, {
      living: 0,
      mortgage: 0,
      signedPostSuper: 500,
      positivePostSuperAtFire: 500,
      total: 500,
    })
  })

  it('23.3.31: a negative post-super gap does not reduce the bridge', () => {
    const modelInputs = inputs([person('single', '1966-09-15', 5_000)], 61, 100)
    modelInputs.expenses = [{ id: 'living', name: 'Living', annualAmount: 1_200 }]

    const result = calculateFirePlan(modelInputs)

    // August costs $100 before access. September 2026 through September 2027
    // costs 13 × $100, giving a signed gap of $1,300 − $5,000 = −$3,700.
    // The $100 bridge is still required and $3,700 remains at projection end.
    expect(result.fireDate).toBe('2026-08-01')
    expectRequirement(result, {
      living: 100,
      mortgage: 0,
      signedPostSuper: -3_700,
      positivePostSuperAtFire: 0,
      total: 100,
    })
    expect(result.accessibleNonSuperAtFireReal).toBe(100)
    expect(result.projectedEndingBalanceAtFireReal).toBe(3_700)
  })

  it('23.3.36: insufficient bridge assets delay FIRE despite large locked super', () => {
    const worker = { ...person('single', '1966-12-15', 1_000_000), annualSalaryExcludingSuper: 2_400 }
    const modelInputs = inputs([worker], 61, 300)
    modelInputs.expenses = [{ id: 'living', name: 'Living', annualAmount: 1_200 }]

    const result = calculateFirePlan(modelInputs)

    // August needs 4 × $100 before December access and has only $300, even
    // though super far exceeds the full 17 × $100 of spending. Working in
    // August saves $200 untaxed salary less $100 living costs. September has
    // $400 accessible for the three remaining $100 bridge payments.
    expect(result.financialIndependenceDate).toBe('2026-09-01')
    expect(result.fireDate).toBe('2026-09-01')
    expect(result.capitalRequirementAtFire).not.toBeNull()
    expect(result.capitalRequirementAtFire).toMatchObject({
      preSuperLivingCapitalAtFireReal: 300,
      preSuperMortgageCapitalAtFireReal: 0,
    })
    expect(result.capitalRequirementAtFire!.postSuperFundingGapAtFirstAccessReal).toBeLessThan(0)
    expect(result.capitalRequirementAtFire!.positivePostSuperGapCapitalAtFireReal).toBeCloseTo(0, 0)
    expect(result.capitalRequirementAtFire!.totalRequiredAccessibleCapitalAtFireReal).toBeCloseTo(300, 0)
    expect(result.accessibleNonSuperAtFireReal).toBe(400)
  })

  it('23.3.27: FIRE occurs in the calendar month after the preservation-age month', () => {
    const worker = { ...person('single', '1966-09-15', 1_050), annualSalaryExcludingSuper: 2_400 }
    const modelInputs = inputs([worker], 61, 0)
    modelInputs.expenses = [{ id: 'living', name: 'Living', annualAmount: 1_200 }]

    const result = calculateFirePlan(modelInputs)

    // August needs a $100 bridge and has $0. September needs 13 × $100
    // through September 2027, with only $1,050 plus $100 of August savings
    // and up to $20.40 of August SG. October needs 12 × $100 and has $1,050
    // plus two months of $100 savings, even before counting SG. Preservation
    // age is reached on 15 September; aged 60–64, access starts at retirement
    // (§10.2), so the access date is the FIRE date.
    expect(result.financialIndependenceDate).toBe('2026-10-01')
    expect(result.fireDate).toBe('2026-10-01')
    expect(result.superAccessByPerson.single!.accessDate).toBe('2026-10-01')
  })
})
