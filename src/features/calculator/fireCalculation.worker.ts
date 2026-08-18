import { calculateFirePlan, type FireInputs, type FireResult } from '../../engine'

interface WorkerRequest {
  inputs: FireInputs
}

type WorkerResponse =
  | { ok: true; result: FireResult }
  | { ok: false; error: string }

const workerScope = globalThis as unknown as {
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null
  postMessage: (response: WorkerResponse) => void
}

workerScope.onmessage = ({ data }) => {
  try {
    workerScope.postMessage({ ok: true, result: calculateFirePlan(data.inputs) })
  } catch (error: unknown) {
    workerScope.postMessage({
      ok: false,
      error: error instanceof Error ? error.message : 'Calculation failed.',
    })
  }
}
