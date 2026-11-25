import { describe, expect, it } from 'vitest'

import { buildWorkingAccumulationPath } from '../../src/model/accumulate'
import { calculateFirePlan } from '../../src/model/calculateFirePlan'
import { createProjectedAustralianRuleRepository } from '../../src/rules/continuation'
import { exhaustiveCandidateFireSearch } from '../helpers/exhaustiveCandidateFireSearch'
import { buildGoldenFireScenario } from '../helpers/fireScenarioRegistry'

describe('privacy-safe complete-engine golden scenarios', () => {
  it('scenario 1: a single person reaches FIRE before age 60 without a mortgage', () => {
    const modelInputs = buildGoldenFireScenario('golden-1')

    const result = calculateFirePlan(modelInputs)

    // No spending and a zero terminal target require exactly zero capital, so
    // the first projection month is independently known to be feasible.
    expect(result.fireDate).toBe('2026-08-01')
    expect(result.fireAgeByPerson).toEqual({ single: 36 })
    expect(result.projectionEndDate).toBe('2051-01-01')
    expect(result.validation.authoritativeRetirementSimulationValidated).toBe(true)
  })

  it('scenarios 2 and 3: a couple FIREs before 60 and shares an access month', () => {
    const modelInputs = buildGoldenFireScenario('golden-2-3')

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
    const modelInputs = buildGoldenFireScenario('golden-4')

    const result = calculateFirePlan(modelInputs)

    expect(result.fireDate).toBe('2026-08-01')
    expect(result.superAccessByPerson.older!.accessDate).toBe('2026-08-15')
    expect(result.superAccessByPerson.younger!.accessDate).toBe('2029-08-15')
    const august = result.projection[0]!
    expect(august.people.find(({ id }) => id === 'older')!.canAccessSuper).toBe(true)
    expect(august.people.find(({ id }) => id === 'younger')!.canAccessSuper).toBe(false)
  })

  it('scenarios 7 and 8: continued mortgage interest uses only the minimum offset', () => {
    const withoutOffset = buildGoldenFireScenario('golden-7')
    const withOffset = buildGoldenFireScenario('golden-8')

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
    const modelInputs = buildGoldenFireScenario('golden-16-18-47')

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
    const modelInputs = buildGoldenFireScenario('golden-40')

    const result = calculateFirePlan(modelInputs)

    expect(result.fireDate).toBe('2026-08-01')
    expect(result.capitalRequirementAtFire!.totalRequiredAccessibleCapitalAtFireReal).toBe(500)
    expect(result.projectedEndingBalanceAtFireReal).toBe(500)
  })

  it('hardening H5: pay_off with retained excess offset matches the reference search', () => {
    const inputs = buildGoldenFireScenario('golden-h5')
    const result = calculateFirePlan(inputs)

    // August payoff is short $500 ($1,000 principal less $500 excess offset),
    // with no non-super or super. August interest is $1, leaving $891 principal
    // after the $110 repayment. Untaxed salary of $1,000 less repayment and $10
    // fees leaves $880. The offset target drops to $891, releasing $9 and leaving
    // no offset capacity, so non-super reaches $889. Super receives $120 less
    // $18 contributions tax. September payoff uses $491 excess offset and $400
    // non-super, preserving the $400 Emergency fund with no ongoing expenses.
    expect(result.financialIndependenceDate).toBe('2026-09-01')
    expect(result.fireDate).toBe('2026-09-01')
    expect(result.mortgageExcessOffsetAtFireReal).toBeCloseTo(491, 6)
    expect(result.ringfencedOffsetEmergencyCashAtFireReal).toBeCloseTo(400, 6)
    expect(result.mortgageOffsetBalanceAtFireReal).toBeCloseTo(891, 6)
    expect(result.accessibleNonSuperAtFireReal).toBeCloseTo(889, 6)
    expect(result.balancesAtFire!.superRealByPerson.single).toBeCloseTo(102, 6)
    const firstRetired = result.projection.find(({ hasRetired }) => hasRetired)!
    expect(firstRetired.debtBalanceReal).toBe(0)
    expect(firstRetired.ringfencedOffsetEmergencyCashReal).toBe(400)
    // Super ($102) is accessible, so the date alone would not catch a payoff
    // that ignored the offset; pin the split and the post-payoff non-super.
    expect(result.mortgagesAtFire![0]!.offsetAvailableForPayoffReal).toBeCloseTo(491, 6)
    expect(result.mortgagesAtFire![0]!.remainingPayoffFromAccessibleAssetsReal).toBeCloseTo(400, 6)
    expect(firstRetired.nonSuperBalanceReal).toBeCloseTo(489, 6)

    const { projectionStartDate, projectionEndDate } = result
    const rules = createProjectedAustralianRuleRepository(inputs.assumptions.inflation)
    const accumulationPath = buildWorkingAccumulationPath({
      inputs, projectionStartDate, projectionEndDate, rules,
    })
    const reference = exhaustiveCandidateFireSearch({
      inputs, accumulationPath, projectionEndDate, rules,
    })
    expect(reference.fireDate).toBe('2026-09-01')
  })
})
