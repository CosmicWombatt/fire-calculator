import { describe, expect, it } from 'vitest'

import { exampleInputs } from '../../src/features/calculator/exampleInputs'
import { calculateFirePlan } from '../../src/model/calculateFirePlan'

describe('FIRE debt-recycling result metric', () => {
  it('reports the engine cumulative deductible-interest benefit only for enabled DR with FIRE', () => {
    const disabledInputs = structuredClone(exampleInputs)
    disabledInputs.assumptions.targetAge = 70
    const disabled = calculateFirePlan(disabledInputs)
    expect(disabled.estimatedDebtRecyclingTaxBenefitToFireReal).toBeNull()

    const enabledInputs = structuredClone(exampleInputs)
    enabledInputs.assumptions.targetAge = 70
    enabledInputs.debts[0]!.debtRecycling = {
      enabled: true,
      currentDeductibleDebt: 100_000,
      currentDebtRecycledInvestmentsBalance: 100_000,
      ownershipShareByPerson: { you: 1, partner: 0 },
    }
    const enabled = calculateFirePlan(enabledInputs)
    expect(enabled.fireDate).not.toBeNull()
    expect(enabled.estimatedDebtRecyclingTaxBenefitToFireReal).toBeGreaterThan(0)
  }, 20_000)
})
