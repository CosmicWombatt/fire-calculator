import { describe, expect, it, vi } from 'vitest'

import { buildWorkingAccumulationPath, type WorkingAccumulationMonth } from '../../src/model/accumulate'
import { addCalendarMonths, calendarMonthsBetween, getProjectionStartMonth } from '../../src/model/dates'
import { calculateFireCapitalRequirement } from '../../src/model/fireCapitalRequirement'
import * as nonSuperReturnSchedule from '../../src/model/nonSuperReturnSchedule'
import * as preSuperCapital from '../../src/model/preSuperCapital'
import { createProjectedAustralianRuleRepository } from '../../src/rules/continuation'
import type { FireInputs, ISODate, PersonInputs } from '../../src/types/inputs'

const candidateMonth = '2030-01-01'
const projectionEndDate = '2036-01-01'
const augustWorkingMonth = '2026-08-01'

function person(id: string, dateOfBirth: ISODate, salary: number): PersonInputs {
  return {
    id,
    dateOfBirth,
    annualSalaryExcludingSuper: salary,
    superBalance: 0,
    annualBonus: 0,
    annualSalarySacrifice: 0,
    annualTaxDeductions: 0,
    bonusQualifiesForSuper: false,
  }
}

function household(balance: number, salary = 130_000): FireInputs {
  return {
    asOfDate: '2026-07-01',
    household: {
      relationshipStatus: 'single',
      homeownership: 'homeowner',
      assumeAgePensionResidenceEligible: false,
    },
    people: [person('a', '1975-01-15', salary)],
    nonSuper: {
      balance,
      ownershipShareByPerson: { a: 1 },
      futureAdditionsOwnershipShareByPerson: { a: 1 },
    },
    assumptions: {
      inflation: 0.025,
      nonSuperNominalReturnAfterFeesBeforeTax: 0.08,
      superNominalReturnAfterFeesBeforeTax: 0,
      incomeReturnShare: 0.35,
      frankingCreditRate: 0.17,
      targetAge: 61,
      targetEndingBalanceReal: 0,
      retirementCashReserveMonths: 0,
      additionalWorkAfterFireMonths: 0,
    },
    expenses: [{ id: 'living', name: 'Living', annualAmount: 60_000 }],
    debts: [],
  }
}

function couple(balance: number): FireInputs {
  const inputs = household(balance, 150_000)
  inputs.household.relationshipStatus = 'couple'
  inputs.people.push(person('b', '1977-03-01', 40_000))
  inputs.nonSuper.ownershipShareByPerson = { a: 0.7, b: 0.3 }
  inputs.nonSuper.futureAdditionsOwnershipShareByPerson = { a: 0.7, b: 0.3 }
  return inputs
}

function workingPath(inputs: FireInputs, monthCount = 24) {
  const rules = createProjectedAustralianRuleRepository(inputs.assumptions.inflation)
  const projectionStartDate = getProjectionStartMonth(inputs.asOfDate)
  const { months } = buildWorkingAccumulationPath({
    inputs,
    projectionStartDate,
    projectionEndDate: addCalendarMonths(projectionStartDate, monthCount - 1),
    rules,
  })
  expect(months).toHaveLength(monthCount)
  return { months, rules }
}

function workingRates(month: WorkingAccumulationMonth) {
  const balance = month.openingNonSuperBalanceNominal
  return {
    investmentReturn: month.nonSuperInvestmentReturnNominal / balance,
    incomeTaxDrag: month.nonSuperInvestmentTaxDragNominal / balance,
    futureCgtDrag: month.estimatedFutureCgtDragNominal / balance,
  }
}

function expectWithin(actual: number, expected: number, tolerance: number, label: string) {
  const difference = actual - expected
  expect(Math.abs(difference), `${label}: ${actual} vs ${expected} (difference ${difference})`)
    .toBeLessThanOrEqual(tolerance)
}

function expectSameWorkingRates(actual: ReturnType<typeof workingRates>, expected: ReturnType<typeof workingRates>, label: string) {
  expectWithin(actual.investmentReturn, expected.investmentReturn, 1e-12, `${label} investment return`)
  expectWithin(actual.incomeTaxDrag, expected.incomeTaxDrag, 1e-12, `${label} income-tax drag`)
  expectWithin(actual.futureCgtDrag, expected.futureCgtDrag, 1e-12, `${label} future-CGT drag`)
}

function ownerWorkingRates(inputs: FireInputs) {
  const calculateReturn = vi.spyOn(nonSuperReturnSchedule, 'calculateNonSuperMonthlyReturn')
  try {
    const { months } = workingPath(inputs)
    expect(calculateReturn).toHaveBeenCalledTimes(months.length)
    return months.map((month, index) => {
      expect(calculateReturn.mock.calls[index]![1]).toBe(month.month)
      const result = calculateReturn.mock.results[index]!
      expect(result.type).toBe('return')
      const schedule = result.value as nonSuperReturnSchedule.NonSuperMonthlyReturnDetail
      const surplus = month.workingCashSurplusNominal
      expect(surplus, month.month).toBeGreaterThan(0)

      // Contributions change the weights of the two owners' rates between paths.
      // Back out the month's additions to isolate the return on each opening balance.
      const owners = inputs.people.map(({ id }) => {
        const opening = month.openingNonSuperBalanceByPersonNominal[id]!
        expect(opening, `${month.month} ${id}`).toBeGreaterThan(0)
        const additions = surplus * inputs.nonSuper.futureAdditionsOwnershipShareByPerson[id]!
        const investmentReturn = (month.closingNonSuperBalanceByPersonNominal[id]! - additions - opening) / opening
        return {
          id,
          opening,
          investmentReturn,
          incomeTaxDrag: schedule.monthlyIncomeTaxDragRateByPerson[id]!,
          futureCgtDrag: schedule.monthlyEstimatedCgtDragRateByPerson[id]!,
        }
      })
      const balance = month.openingNonSuperBalanceNominal
      expectSameWorkingRates(workingRates(month), {
        investmentReturn: owners.reduce((sum, owner) => sum + owner.opening * owner.investmentReturn, 0) / balance,
        incomeTaxDrag: owners.reduce((sum, owner) => sum + owner.opening * owner.incomeTaxDrag, 0) / balance,
        futureCgtDrag: owners.reduce((sum, owner) => sum + owner.opening * owner.futureCgtDrag, 0) / balance,
      }, month.month)
      return { month: month.month, owners }
    })
  } finally {
    calculateReturn.mockRestore()
  }
}

function capitalRequirement(inputs: FireInputs, start = candidateMonth, end = projectionEndDate) {
  const rules = createProjectedAustralianRuleRepository(inputs.assumptions.inflation)
  const preSuper = vi.spyOn(preSuperCapital, 'calculatePreSuperCapital')
  try {
    const capital = calculateFireCapitalRequirement({
      inputs,
      candidateRetirementMonth: start,
      projectionEndDate: end,
      retirementStartingState: {
        nonSuperInvestmentsBalanceNominal: inputs.nonSuper.balance,
        nonSuperBalanceByPersonNominal: Object.fromEntries(
          inputs.people.map(({ id }) => [id, inputs.nonSuper.balance * inputs.nonSuper.ownershipShareByPerson[id]!]),
        ),
        people: inputs.people.map(({ id, superBalance }) => ({
          personId: id,
          accumulationSuperBalanceNominal: superBalance,
          retirementPhaseSuperBalanceNominal: 0,
          retirementPhaseCommenced: false,
        })),
        debts: [],
      },
      rules,
    })
    expect(preSuper).toHaveBeenCalledTimes(1)
    const { nominalMonthlyNonSuperReturns } = preSuper.mock.calls[0]![0]
    expect(nominalMonthlyNonSuperReturns).toHaveLength(calendarMonthsBetween(start, end) + 1)
    return { capital, rates: nominalMonthlyNonSuperReturns, rules }
  } finally {
    preSuper.mockRestore()
  }
}

describe('non-super return schedule balance independence', () => {
  it('keeps working monthly return rates identical across opening balances', () => {
    const small = workingPath(household(50_000)).months
    const large = workingPath(household(3_000_000)).months
    for (const [index, month] of small.entries()) {
      expectSameWorkingRates(workingRates(month), workingRates(large[index]!), `single ${month.month}`)
    }

    const smallCouple = ownerWorkingRates(couple(50_000))
    const largeCouple = ownerWorkingRates(couple(3_000_000))
    for (const [index, { month, owners }] of smallCouple.entries()) {
      for (const [ownerIndex, owner] of owners.entries()) {
        expectSameWorkingRates(owner, largeCouple[index]!.owners[ownerIndex]!, `couple ${month} ${owner.id}`)
      }
    }
  })

  it("matches the working schedule to the return function at that month's income", () => {
    const inputs = household(50_000)
    const { months, rules } = workingPath(inputs)
    for (const index of [0, 12, 23]) {
      const month = months[index]!
      const { id, monthlyGrossEmploymentCashNominal } = month.people[0]!
      const tax = rules.resolveTax(month.transactionDate)
      const medicare = rules.resolveMedicare(month.transactionDate)
      if (tax.status === 'missing' || medicare.status === 'missing') {
        throw new Error(`Missing working tax or Medicare rules for ${month.transactionDate}`)
      }
      const { enabled, maximum } = tax.value.standardWorkExpenseDeduction.value
      const grossIncome = monthlyGrossEmploymentCashNominal * 12
      const taxableNonInvestmentIncome = grossIncome - (enabled ? Math.min(maximum, grossIncome) : 0)
      const expected = nonSuperReturnSchedule.calculateNonSuperMonthlyReturn(
        inputs, month.month, tax.value, medicare.value, { [id]: taxableNonInvestmentIncome }, taxableNonInvestmentIncome,
      )
      // The working investment return already includes both drags.
      expectSameWorkingRates(workingRates(month), {
        investmentReturn: expected.monthlyEffectiveReturn,
        incomeTaxDrag: expected.monthlyIncomeTaxDragRate,
        futureCgtDrag: expected.monthlyEstimatedCgtDragRate,
      }, month.month)
    }
  })

  it('uses a balance-independent analytical schedule in the capital decomposition', () => {
    const small = capitalRequirement(household(50_000))
    const large = capitalRequirement(household(3_000_000))
    expect(small.capital.preSuperLivingCapitalAtFireNominal).toBeGreaterThan(0)
    expect(small.capital.positivePostSuperGapCapitalAtFireNominal).toBeGreaterThan(0)
    for (const [index, rate] of small.rates.entries()) {
      const other = large.rates[index]!
      expect(rate, `${addCalendarMonths(candidateMonth, index)}: ${rate} vs ${other} (difference ${rate - other})`)
        .toBe(other)
    }
    for (const field of [
      'preSuperLivingCapitalAtFireNominal',
      'preSuperMortgageCapitalAtFireNominal',
      'positivePostSuperGapCapitalAtFireNominal',
    ] as const) {
      expectWithin(small.capital[field], large.capital[field], 1e-9, field)
    }
  })

  it('evaluates the analytical schedule at zero non-investment income', () => {
    const inputs = household(50_000)
    const { rates, rules } = capitalRequirement(inputs)
    for (const [index, rate] of rates.entries()) {
      const month = addCalendarMonths(candidateMonth, index)
      const { taxResolution, medicareResolution } = nonSuperReturnSchedule.resolveRetiredInvestmentTaxRules(month, rules)
      const expected = nonSuperReturnSchedule.calculateNonSuperMonthlyReturn(
        inputs, month, taxResolution.value, medicareResolution.value, {}, 0,
      ).monthlyEffectiveReturn
      expect(rate, `${month}: ${rate} vs ${expected} (difference ${rate - expected})`).toBe(expected)
    }

    const zeroSalary = household(500_000, 0)
    const august = workingPath(zeroSalary, 2).months[1]!
    expect(august.month).toBe(augustWorkingMonth)
    const analyticalRate = capitalRequirement(zeroSalary, augustWorkingMonth, augustWorkingMonth).rates[0]!
    expectWithin(workingRates(august).investmentReturn, analyticalRate, 1e-12, august.month)
  })

  it('differs from the working schedule when working income moves the marginal rate', () => {
    const inputs = household(500_000)
    const august = workingPath(inputs, 2).months[1]!
    expect(august.month).toBe(augustWorkingMonth)
    const workingRate = workingRates(august).investmentReturn
    const analyticalRate = capitalRequirement(inputs, augustWorkingMonth, augustWorkingMonth).rates[0]!
    expect(workingRate, `${august.month}: ${workingRate} vs ${analyticalRate} (difference ${workingRate - analyticalRate})`)
      .toBeLessThan(analyticalRate)
  })
})
