import { calculateDebtRecyclingScenarioMatrix } from '../../model/debtRecyclingScenarioMatrix'
import type { DebtRecyclingComparisonInput } from '../../types/debtRecycling'
import type { DebtRecyclingWorkerResponse } from './debtRecyclingCalculationClient'

const workerScope = globalThis as unknown as {
  onmessage: ((event: MessageEvent<{ inputs: DebtRecyclingComparisonInput }>) => void) | null
  postMessage: (response: DebtRecyclingWorkerResponse) => void
}

workerScope.onmessage = ({ data }) => {
  try {
    workerScope.postMessage({ ok: true, result: calculateDebtRecyclingScenarioMatrix(data.inputs) })
  } catch (error: unknown) {
    workerScope.postMessage({
      ok: false,
      error: error instanceof Error ? error.message : 'Calculation failed.',
    })
  }
}
