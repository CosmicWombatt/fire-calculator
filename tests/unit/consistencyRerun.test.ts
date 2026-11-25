import { beforeEach, describe, expect, it, vi } from 'vitest'

import { calculateFirePlan } from '../../src/model/calculateFirePlan'
import { simulateRetirement } from '../../src/model/retirementSimulation'
import { firePlanInputs as inputs } from '../helpers/firePlanInputs'

vi.mock('../../src/model/retirementSimulation', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/model/retirementSimulation')>()
  return { ...actual, simulateRetirement: vi.fn(actual.simulateRetirement) }
})

const simulate = vi.mocked(simulateRetirement)

describe('FIRE consistency rerun', () => {
  beforeEach(() => {
    simulate.mockClear()
  })

  it('runs a fresh reserve-free simulation of the winning core candidate', () => {
    const modelInputs = inputs()
    const result = calculateFirePlan(modelInputs)
    const coreCalls = simulate.mock.calls.flatMap(([options], index) =>
      options.retirementStartDate === result.financialIndependenceDate &&
      options.nonSuperTaxation === 'person_progressive_ytd' &&
      options.startingState?.nonSuperInvestmentsBalanceNominal === modelInputs.nonSuper.balance &&
      options.requireFullRetirementCashReserve !== true
        ? [simulate.mock.results[index]!.value]
        : [],
    )

    expect(coreCalls.length).toBeGreaterThanOrEqual(2)
    expect(coreCalls[0]).toEqual(coreCalls[1])
    expect(coreCalls[0]).not.toBe(coreCalls[1])
    expect(result.validation).toEqual({ authoritativeRetirementSimulationValidated: true })
    const fullSimulations = simulate.mock.calls.filter(([options]) =>
      options.enableProgressiveInvestmentTaxShadow !== false,
    ).length
    expect(result.assumptionsSummary.performanceDiagnostics).toMatchObject({
      totalRetirementSimulations: fullSimulations,
    })
  })

  it('reports an infeasible core rerun even when a later FIRE date is feasible', async () => {
    const real = await vi.importActual<typeof import('../../src/model/retirementSimulation')>(
      '../../src/model/retirementSimulation',
    )
    const modelInputs = inputs()
    modelInputs.assumptions.additionalWorkAfterFireMonths = 1
    simulate.mockImplementationOnce(real.simulateRetirement)
    simulate.mockImplementationOnce((options) => ({
      ...real.simulateRetirement(options),
      allRequiredCashFlowsFunded: false,
      firstUnfundedMonth: options.retirementStartDate,
      feasible: false,
    }))

    const result = calculateFirePlan(modelInputs)

    expect(result.financialIndependenceDate).toBe('2026-08-01')
    expect(simulate.mock.calls[1]![0].retirementStartDate).toBe(result.financialIndependenceDate)
    expect(result.fireDate).toBe('2026-09-01')
    expect(result.validation).toEqual({
      authoritativeRetirementSimulationValidated: false,
      firstUnfundedMonth: result.financialIndependenceDate,
    })
    expect(result.warnings.map(({ code }) => code)).toContain('AUTHORITATIVE_SIMULATION_INCONSISTENCY')
  })
})
