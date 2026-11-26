import { describe, expect, it, vi } from 'vitest'

import { calculateFirePlan } from '../../src/engine'
import * as retirementSimulation from '../../src/model/retirementSimulation'
import { projectionLedgerFormulaInputs } from '../helpers/projectionLedgerFormulaInputs'

describe('MODEL §17.1 first unfunded month in the projection', () => {
  it('reports a working shortfall and leaves it unpaid the next month', () => {
    const inputs = projectionLedgerFormulaInputs()
    inputs.nonSuper.balance = 0
    inputs.expenses[0]!.annualAmount = 120_000
    const result = calculateFirePlan(inputs)
    const [august, september] = result.projection

    expect(result.firstUnfundedMonthInProjection).toBe('2026-08-01')
    expect(august).toMatchObject({ date: '2026-08-01', hasRetired: false })
    expect(Math.abs(august!.unfundedCashFlowReal - 4_083.333333)).toBeLessThanOrEqual(1e-6)
    expect(september).toMatchObject({ date: '2026-09-01', hasRetired: false })
    expect(september!.ledger.nonSuperByPerson.p1!.openingNominal).toBe(0)
    expect(september!.ledger.nonSuperByPerson.p1!.closingNominal).toBe(0)
  })

  it('reports null when FIRE is reached and every working month is funded', () => {
    const result = calculateFirePlan(projectionLedgerFormulaInputs())

    expect(result.fireDate).not.toBeNull()
    const working = result.projection.filter(({ hasRetired }) => !hasRetired)
    expect(working.length).toBeGreaterThan(0)
    expect(working.every(({ unfundedCashFlowReal }) => unfundedCashFlowReal === 0)).toBe(true)
    expect(result.firstUnfundedMonthInProjection).toBeNull()
  })

  it('converts and reports a shortfall supplied by the final retirement simulation', () => {
    const inputs = projectionLedgerFormulaInputs()
    inputs.assumptions.inflation = 0.025
    const simulate = retirementSimulation.simulateRetirement
    const spy = vi.spyOn(retirementSimulation, 'simulateRetirement').mockImplementation((options) => {
      const simulation = simulate(options)
      if (options.recordProjectionLedger) simulation.months[0]!.unfundedCashFlowNominal = 1_000
      return simulation
    })

    try {
      const result = calculateFirePlan(inputs)
      const firstRetired = result.projection.find(({ hasRetired }) => hasRetired)!
      expect(firstRetired.todayDollarFactor).toBeLessThan(1)
      expect(firstRetired.unfundedCashFlowReal).toBeCloseTo(1_000 * firstRetired.todayDollarFactor, 10)
      expect(result.firstUnfundedMonthInProjection).toBe(firstRetired.date)
    } finally {
      spy.mockRestore()
    }
  })
})
