import { describe, expect, it } from 'vitest'

import { calculateFirePlan } from '../../src/model/calculateFirePlan'
import { validateInputs } from '../../src/model/validateInputs'
import {
  additionalWorkHouseholds,
  allFireScenarios,
  finiteValueHouseholds,
  goldenFireScenarios,
  longProjectionHousehold,
  propertyFireScenarios,
  retirementContributionsHousehold,
  ringfencedOffsetHousehold,
  youngestTargetAgeHousehold,
} from '../helpers/fireScenarioRegistry'

describe('complete-household FIRE scenario registry', () => {
  it('has unique IDs and covers all golden and property households', () => {
    const ids = allFireScenarios.map(({ id }) => id)

    expect(new Set(ids).size).toBe(ids.length)
    expect(goldenFireScenarios).toHaveLength(7)
    expect(propertyFireScenarios).toHaveLength(22)
  })

  it.each(allFireScenarios)('$id builds a fresh household', ({ build }) => {
    const changed = build()
    const original = structuredClone(changed)
    changed.people[0]!.annualSalaryExcludingSuper += 1
    changed.nonSuper.balance += 1
    changed.expenses.length = 0
    changed.debts.length = 0

    const next = build()
    expect(next).not.toBe(changed)
    expect(next).toEqual(original)
  })

  it.each(allFireScenarios)('$id validates and runs the complete engine', ({ build }) => {
    const inputs = build()

    expect(validateInputs(inputs)).toEqual({ valid: true, errors: [] })
    expect(() => calculateFirePlan(inputs)).not.toThrow()
  })

  it.each([
    { generate: finiteValueHouseholds },
    { generate: ringfencedOffsetHousehold },
    { generate: retirementContributionsHousehold },
    { generate: additionalWorkHouseholds },
    { generate: youngestTargetAgeHousehold },
    { generate: longProjectionHousehold },
  ])('$generate.name generates the same households on each call', ({ generate }) => {
    expect(generate()).toEqual(generate())
  })
})
