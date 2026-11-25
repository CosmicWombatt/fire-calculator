import { describe, expect, it } from 'vitest'

import { calculateFirePlan, type FireInputs, type PersonInputs } from '../../src/engine'

function person(id: string, dateOfBirth: string, annualSalaryExcludingSuper = 0): PersonInputs {
  return {
    id,
    dateOfBirth,
    superBalance: 0,
    annualSalaryExcludingSuper,
    annualBonus: 0,
    annualSalarySacrifice: 0,
    annualTaxDeductions: 0,
    bonusQualifiesForSuper: false,
  }
}

function inputs(
  people: PersonInputs[],
  annualLiving: number,
  nonSuperBalance = 0,
  ownership = Object.fromEntries(people.map(({ id }) => [id, 1 / people.length])),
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
      incomeReturnShare: 1,
      frankingCreditRate: 0,
      targetAge: 61,
      targetEndingBalanceReal: 0,
      retirementCashReserveMonths: 0,
      additionalWorkAfterFireMonths: 0,
    },
    people,
    nonSuper: {
      balance: nonSuperBalance,
      ownershipShareByPerson: ownership,
      futureAdditionsOwnershipShareByPerson: { ...ownership },
    },
    expenses: [{ id: 'living', name: 'Living', annualAmount: annualLiving }],
    debts: [],
  }
}

function ownershipInputs(aShare: number, frankingCreditRate = 0): FireInputs {
  const modelInputs = inputs([
    person('a', '1970-08-01', 200_000),
    person('b', '1970-08-01'),
  ], 140_600, 100_000, { a: aShare, b: 1 - aShare })
  modelInputs.assumptions.nonSuperNominalReturnAfterFeesBeforeTax = 0.10
  modelInputs.assumptions.frankingCreditRate = frankingCreditRate
  return modelInputs
}

describe('MODEL §23.3 tax, ownership and discounting goldens', () => {
  it('23.3.23: Division 293 reduces the affected super balance or household cash', () => {
    // MODEL §7.1 and §9.1–9.4. A pays 15% on $17,800 above the
    // Division 293 threshold. B's $59,000 taxable income plus $7,200 SG is below it.
    const cases = [
      { source: 'super', monthlyASuper: 1_817.5, monthlyNonSuper: 9_376.25 },
      { source: 'cash', monthlyASuper: 2_040, monthlyNonSuper: 9_153.75 },
    ] as const

    for (const { source, monthlyASuper, monthlyNonSuper } of cases) {
      const people = [
        person('a', '1970-08-01', 240_000),
        person('b', '1970-08-01', 60_000),
      ].map((member) => ({ ...member, division293PaymentSource: source }))
      const result = calculateFirePlan(inputs(people, 100_000))

      expect(result.warnings.map(({ code }) => code), source).toContain('DIV293_APPLIES')
      expect(result.projection[10]!.date).toBe('2027-06-01')
      for (let k = 0; k <= 10; k++) {
        const row = result.projection[k]!
        const context = `${source}, ${row.date}`
        const a = row.people.find(({ id }) => id === 'a')!
        const b = row.people.find(({ id }) => id === 'b')!
        expect(row.hasRetired, context).toBe(false)
        expect(a.grossConcessionalContributionsReal, context).toBeCloseTo(2_400, 6)
        expect(a.contributionsTaxReal, context).toBeCloseTo(360, 6)
        expect(a.division293TaxReal, context).toBeCloseTo(222.5, 6)
        expect(b.grossConcessionalContributionsReal, context).toBeCloseTo(600, 6)
        expect(b.contributionsTaxReal, context).toBeCloseTo(90, 6)
        expect(b.division293TaxReal, context).toBe(0)
        expect(a.superAccumulationBalanceReal + a.superRetirementBalanceReal, context)
          .toBeCloseTo((k + 1) * monthlyASuper, 6)
        expect(b.superAccumulationBalanceReal + b.superRetirementBalanceReal, context)
          .toBeCloseTo((k + 1) * 510, 6)
        expect(row.nonSuperBalanceReal, context).toBeCloseTo((k + 1) * monthlyNonSuper, 6)
      }
    }
  })

  it('23.3.33: discounts a positive gap over all 13 return periods to first access', () => {
    // MODEL §14.1, §14.4 and §14.6. Twelve $100 payments precede access.
    // The first post-access payment falls at that month's end, before any further return.
    const cases = [
      {
        annualReturn: Math.pow(1.01, 12) - 1,
        living: 1_125.507747348463,
        signedGap: 1_225.507747348463,
        positiveGapAtFire: 1_076.8078227137,
        total: 2_202.315570062163,
      },
      { annualReturn: 0, living: 1_200, signedGap: 1_300, positiveGapAtFire: 1_300, total: 2_500 },
    ]

    for (const { annualReturn, living, signedGap, positiveGapAtFire, total } of cases) {
      const modelInputs = inputs([person('single', '1967-08-01')], 1_200, 10_000)
      modelInputs.assumptions.nonSuperNominalReturnAfterFeesBeforeTax = annualReturn
      const result = calculateFirePlan(modelInputs)
      const context = `annual return ${annualReturn}`
      expect(result.fireDate, context).toBe('2026-08-01')
      expect(result.projection, context).toHaveLength(25)
      expect(result.projection[24]!.date, context).toBe('2028-08-01')
      expect(result.superAccessByPerson.single!.accessDate, context).toBe('2027-08-01')
      expect(result.projection[11]!.people[0]!.canAccessSuper, context).toBe(false)
      expect(result.projection[12]!.people[0]!.canAccessSuper, context).toBe(true)

      expect(result.capitalRequirementAtFire, context).not.toBeNull()
      const requirement = result.capitalRequirementAtFire!
      expect(requirement.preSuperLivingCapitalAtFireReal, context).toBeCloseTo(living, 6)
      expect(requirement.preSuperMortgageCapitalAtFireReal, context).toBe(0)
      expect(requirement.postSuperFundingGapAtFirstAccessReal, context).toBeCloseTo(signedGap, 0)
      expect(requirement.positivePostSuperGapCapitalAtFireReal, context).toBeCloseTo(positiveGapAtFire, 0)
      expect(requirement.analyticalTotalRequiredAccessibleCapitalAtFireReal, context).toBeCloseTo(total, 0)
      expect(requirement.totalRequiredAccessibleCapitalAtFireReal, context).toBeCloseTo(total, 0)
    }
  })

  it('23.3.46: July 2027 switches the tax schedule and starts WATO in the same plan', () => {
    const { projection } = calculateFirePlan(inputs([person('single', '1976-08-01', 100_000)], 60_000))
    expect(projection[10]!.date).toBe('2027-06-01')
    expect(projection[11]!.date).toBe('2027-07-01')

    // At $99,000 taxable income, annual tax is $20,220 + $1,980 Medicare
    // through June, then $19,952 + $1,980 Medicare − $250 WATO from July.
    for (let k = 0; k <= 10; k++) {
      const row = projection[k]!
      expect(row.hasRetired, row.date).toBe(false)
      expect(row.householdTaxReal, row.date).toBeCloseTo(1_850, 6)
      expect(row.householdEmploymentIncomeReal, row.date).toBeCloseTo(6_483.333333, 6)
    }
    expect(projection[10]!.nonSuperBalanceReal).toBeCloseTo(16_316.666667, 6)
    const july = projection[11]!
    expect(july.hasRetired).toBe(false)
    expect(july.householdTaxReal).toBeCloseTo(1_806.833333, 6)
    expect(july.householdEmploymentIncomeReal).toBeCloseTo(6_526.5, 6)
    expect(july.nonSuperBalanceReal).toBeCloseTo(17_843.166667, 6)
  })

  it('23.3.49: each ownership share compounds at its owner’s after-tax return', () => {
    // A's 47% marginal rate leaves 5.3% after tax. B keeps the full 10%.
    // Spending equals net employment income through June 2027.
    const cases = [
      { aShare: 1, juneA: 104_847.80436221657, juneB: 0, juneTotal: 104_847.80436221657 },
      { aShare: 0, juneA: 0, juneB: 109_129.78377916903, juneTotal: 109_129.78377916903 },
      { aShare: 0.5, juneA: 52_423.902181108286, juneB: 54_564.89188958451, juneTotal: 106_988.79407 },
    ]

    for (const { aShare, juneA, juneB, juneTotal } of cases) {
      const { projection } = calculateFirePlan(ownershipInputs(aShare))
      for (let k = 0; k <= 10; k++) {
        const row = projection[k]!
        const context = `A share ${aShare}, ${row.date}`
        const periods = (k + 1) / 12
        expect(row.hasRetired, context).toBe(false)
        expect(row.nonSuperBalanceRealByPerson.a, context)
          .toBeCloseTo(100_000 * aShare * Math.pow(1.053, periods), 4)
        expect(row.nonSuperBalanceRealByPerson.b, context)
          .toBeCloseTo(100_000 * (1 - aShare) * Math.pow(1.10, periods), 4)
      }

      const june = projection[10]!
      expect(june.date).toBe('2027-06-01')
      expect(june.nonSuperBalanceRealByPerson.a).toBeCloseTo(juneA, 4)
      expect(june.nonSuperBalanceRealByPerson.b).toBeCloseTo(juneB, 4)
      expect(june.nonSuperBalanceReal).toBeCloseTo(juneTotal, 4)
    }
  })

  it('23.3.51: refundable franking lifts the low-tax owner above the gross return', () => {
    // Under MODEL §7.9.3, the 4% credit lifts B's annual return to 14%.
    // A pays 47% on the grossed-up 14%, giving a 2.58% net drag and a 7.42% return.
    const unfrankedB = calculateFirePlan(ownershipInputs(0)).projection[10]!
    const frankedB = calculateFirePlan(ownershipInputs(0, 0.4)).projection[10]!
    const frankedA = calculateFirePlan(ownershipInputs(1, 0.4)).projection[10]!

    for (const row of [unfrankedB, frankedB, frankedA]) {
      expect(row.date).toBe('2027-06-01')
      expect(row.hasRetired).toBe(false)
    }
    expect(unfrankedB.nonSuperBalanceRealByPerson.b).toBeCloseTo(109_129.78377916903, 4)
    expect(frankedB.nonSuperBalanceRealByPerson.b).toBeCloseTo(112_762.0026671127, 4)
    expect(frankedA.nonSuperBalanceRealByPerson.a).toBeCloseTo(106_781.1808008939, 4)
    expect(frankedB.nonSuperBalanceRealByPerson.b!)
      .toBeGreaterThan(unfrankedB.nonSuperBalanceRealByPerson.b!)
  })
})
