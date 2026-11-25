import { expect, it, vi } from 'vitest'

import { calculateFirePlan } from '../../src/model/calculateFirePlan'
import { firePlanInputs } from '../helpers/firePlanInputs'

vi.mock(import('../../src/model/fireCapitalRequirement'), async (importOriginal) => ({
  ...await importOriginal(),
  calculateFireCapitalRequirement: () => {
    throw new Error('boom')
  },
}))

it('reports the authoritative capital requirement when only the analytical breakdown fails', () => {
  const inputs = firePlanInputs()
  inputs.expenses = [{ id: 'living', name: 'Living', annualAmount: 1_200 }]
  inputs.nonSuper.balance = 10_000

  const result = calculateFirePlan(inputs)

  expect(result.fireDate).toBe(result.projectionStartDate)
  expect(result.capitalRequirementAtFire).toMatchObject({
    preSuperLivingCapitalAtFireReal: 0,
    preSuperMortgageCapitalAtFireReal: 0,
    postSuperFundingGapAtFirstAccessReal: 0,
    positivePostSuperGapCapitalAtFireReal: 0,
    analyticalTotalRequiredAccessibleCapitalAtFireReal: 0,
  })
  const requirement = result.capitalRequirementAtFire!
  const total = requirement.totalRequiredAccessibleCapitalAtFireReal
  expect(total).toBeGreaterThan(0)
  expect(requirement.simulationAdjustmentReal).toBe(total)
  expect(result.fireNumberTodayReal).toBe(total)
  expect(result.validation.solverError).toBeUndefined()
  expect(result.warnings.filter(({ code }) => code === 'SOLVER_FAILED_TO_BRACKET')).toEqual([
    expect.objectContaining({
      message: expect.stringMatching(/^FIRE capital breakdown could not be calculated: boom/),
    }),
  ])
})
