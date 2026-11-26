import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, it, vi } from 'vitest'

import { exampleInputs } from '../../src/features/calculator/exampleInputs'
import { householdDraftFromInputs } from '../../src/features/calculator/householdDraft'
import { useFireCalculation } from '../../src/features/calculator/useFireCalculation'
import * as engine from '../../src/engine'
import { calculateFirePlanInWorker } from '../../src/features/calculator/fireCalculationClient'

vi.mock('../../src/features/calculator/fireCalculationClient', () => ({
  calculateFirePlanInWorker: vi.fn(() => new Promise(() => {})),
}))

afterEach(() => {
  vi.restoreAllMocks()
})

function CalculationProbe() {
  const calculation = useFireCalculation(exampleInputs, householdDraftFromInputs(exampleInputs))
  return <output data-phase={calculation.phase}>{calculation.announcement}</output>
}

it('renders the first valid draft as calculating without running the engine during render', () => {
  const calculate = vi.spyOn(engine, 'calculateFirePlan')

  const markup = renderToStaticMarkup(<CalculationProbe />)

  expect(markup).toContain('data-phase="calculating">Calculating results.</output>')
  expect(calculate).not.toHaveBeenCalled()
  expect(calculateFirePlanInWorker).not.toHaveBeenCalled()
})
