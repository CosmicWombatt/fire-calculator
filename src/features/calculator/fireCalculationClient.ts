import { analytics } from '../../analytics'
import type { FireInputs, FireResult } from '../../engine'
import { NoWorkersError } from './calculationLifecycle'

type WorkerResponse =
  | { ok: true; result: FireResult }
  | { ok: false; error: string }

let activeWorker: Worker | null = null
let rejectActive: ((reason: Error) => void) | null = null

export async function calculateFirePlanInWorker(inputs: FireInputs): Promise<FireResult> {
  if (activeWorker !== null) {
    activeWorker.terminate()
    rejectActive?.(new Error('Calculation superseded.'))
    activeWorker = null
    rejectActive = null
  }

  let worker: Worker | undefined
  try {
    if (typeof Worker === 'function') {
      worker = new Worker(
        new URL('./fireCalculation.worker.ts', import.meta.url),
        { type: 'module' },
      )
    }
  } catch {
    // Browsers can expose Worker while blocking construction.
  }
  if (worker === undefined) {
    analytics.holdError('worker_failed', 'fire')
    throw new NoWorkersError('Calculation worker could not start.')
  }
  activeWorker = worker

  return new Promise((resolve, reject) => {
    rejectActive = reject

    const finish = () => {
      worker.terminate()
      if (activeWorker === worker) {
        activeWorker = null
        rejectActive = null
      }
    }

    worker.onmessage = ({ data }: MessageEvent<WorkerResponse>) => {
      finish()
      if (data.ok) resolve(data.result)
      else {
        analytics.holdError('calculation_failed', 'fire')
        reject(new Error(data.error))
      }
    }
    worker.onerror = (event) => {
      event.preventDefault?.()
      finish()
      analytics.holdError('worker_failed', 'fire')
      reject(new Error('Calculation worker failed.'))
    }
    try {
      worker.postMessage({ inputs })
    } catch {
      finish()
      analytics.holdError('worker_failed', 'fire')
      reject(new Error('Calculation worker failed.'))
    }
  })
}
