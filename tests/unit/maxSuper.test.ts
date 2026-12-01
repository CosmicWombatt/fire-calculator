import { describe, expect, it } from 'vitest'
import { calculateFirePlan, getMaxSuperContributionThisYear, validateInputs } from '../../src/engine'
import { exampleInputs } from '../../src/features/calculator/exampleInputs'
import { buildWorkingAccumulationPath } from '../../src/model/accumulate'
import { createProjectedAustralianRuleRepository } from '../../src/rules/continuation'
import type { FireInputs, ISODate, PersonInputs } from '../../src/types/inputs'
import { firePlanInputs } from '../helpers/firePlanInputs'

const asOfDate = '2026-08-01'
const inflation = 0.025

function maxSuperInputs(salary: number, overrides: Partial<PersonInputs> = {}): FireInputs {
  const inputs = firePlanInputs()
  inputs.assumptions.inflation = inflation
  inputs.people[0] = {
    ...inputs.people[0]!,
    annualSalaryExcludingSuper: salary,
    extraContributionMode: 'max_super',
    ...overrides,
  }
  return inputs
}

function workingPath(inputs: FireInputs, end: ISODate = asOfDate) {
  return buildWorkingAccumulationPath({
    inputs,
    projectionStartDate: asOfDate,
    projectionEndDate: end,
    rules: createProjectedAustralianRuleRepository(inflation),
  })
}

function workingPerson(inputs: FireInputs, month: ISODate = asOfDate) {
  return workingPath(inputs, month).months.at(-1)!.people[0]!
}

describe('Max super', () => {
  it.each([
    [145_000, asOfDate, 145_000, 15_100, 32_500],
    [145_000, '2027-07-01', 148_319.486143, 14_701.661663, 32_500],
    [145_000, '2029-07-01', 155_828.160129, 16_300.620785, 35_000],
    [145_000, '2030-07-01', 159_723.864132, 18_333.136304, 37_500],
    [260_000, asOfDate, 260_000, 1_300, 32_500],
    [260_000, '2028-07-01', 272_600.986601, 0.40, 32_500],
    [20_000, asOfDate, 20_000, 20_000, 22_400],
  ])('uses the projected cap, employer super and cash income for salary %i in %s', (salary, month, nominalSalary, sacrifice, gross) => {
    const person = workingPerson(maxSuperInputs(salary), month)
    expect(person.monthlyGrossConcessionalContributionsNominal * 12).toBeCloseTo(gross, 2)
    expect(nominalSalary - person.monthlyGrossEmploymentCashNominal * 12).toBeCloseTo(sacrifice, 2)
  })

  it('grows a fixed amount with inflation only', () => {
    const inputs = maxSuperInputs(145_000, { extraContributionMode: 'amount', annualSalarySacrifice: 10_000 })
    const person = workingPerson(inputs, '2027-07-01')
    expect(person.monthlyGrossConcessionalContributionsNominal * 12).toBeCloseTo(28_027.268416, 2)
    expect(148_319.486143 - person.monthlyGrossEmploymentCashNominal * 12).toBeCloseTo(10_228.93, 2)
  })

  it.each([
    [true, 12_700],
    [false, 15_100],
  ])('uses a bonus that qualifies for employer super (%s) to resolve the sacrifice', (bonusQualifiesForSuper, sacrifice) => {
    const inputs = maxSuperInputs(145_000, { annualBonus: 20_000, bonusQualifiesForSuper })
    const person = workingPerson(inputs)
    expect(person.monthlyGrossConcessionalContributionsNominal * 12).toBeCloseTo(32_500, 2)
    expect(165_000 - person.monthlyGrossEmploymentCashNominal * 12).toBeCloseTo(sacrifice, 2)
  })

  it.each([
    [240_000, 3_700, 222.50],
    [253_125, 2_125, 406.25],
  ])('uses the resolved sacrifice and gross contributions for Division 293 at salary %i', (salary, sacrifice, monthlyTax) => {
    const person = workingPerson(maxSuperInputs(salary))
    expect(person.monthlyDivision293TaxNominal).toBeCloseTo(monthlyTax, 2)
    expect(person.monthlyGrossConcessionalContributionsNominal * 12).toBeCloseTo(32_500, 2)
    expect(salary - person.monthlyGrossEmploymentCashNominal * 12).toBeCloseTo(sacrifice, 2)
  })

  it.each([
    [145_000, 0, false, 15_100],
    [20_000, 0, false, 20_000],
    [145_000, 20_000, true, 12_700],
  ])('exposes this year’s Max super contribution for salary %i and bonus %i', (salary, annualBonus, bonusQualifiesForSuper, sacrifice) => {
    const { people: [person] } = maxSuperInputs(salary, { annualBonus, bonusQualifiesForSuper })
    expect(getMaxSuperContributionThisYear({ asOfDate, inflation, person: person! })).toBeCloseTo(sacrifice, 2)
  })

  it('ignores the entered amount when validating and projecting Max super', () => {
    const inputs = maxSuperInputs(145_000, { annualSalarySacrifice: 999_999 })
    expect(validateInputs(inputs)).toEqual({ valid: true, errors: [] })
    expect(workingPath(inputs, '2027-07-01')).toEqual(workingPath(maxSuperInputs(145_000), '2027-07-01'))
  })

  it.each([
    [-1, 'NEGATIVE_SALARY_SACRIFICE'],
    [Infinity, 'NON_FINITE_NUMBER'],
  ])('still validates a stored salary sacrifice of %s', (annualSalarySacrifice, code) => {
    const inputs = maxSuperInputs(145_000, { annualSalarySacrifice })
    expect(validateInputs(inputs).errors).toContainEqual(expect.objectContaining({
      code,
      path: 'people[0].annualSalarySacrifice',
    }))
  })

  it('reports as-of headroom after the resolved Max super sacrifice', () => {
    const inputs = maxSuperInputs(20_000)
    expect(calculateFirePlan(inputs).concessionalCapHeadroomRealByPerson['person-a']).toBeCloseTo(10_100, 2)
  })

  it('preserves the shipped example result with explicit amount mode for both people', () => {
    expect(calculateFirePlan({
      ...exampleInputs,
      people: exampleInputs.people.map((person) => ({ ...person, extraContributionMode: 'amount' })),
    })).toEqual(calculateFirePlan(exampleInputs))
  }, 30_000)
})
