import { analytics } from '../../analytics'
import type { FireInputs, FireResult } from '../../engine'

type WorkerResponse =
  | { ok: true; result: FireResult }
  | { ok: false; error: string }

let activeWorker: Worker | null = null
let rejectActive: ((reason: Error) => void) | null = null

export function calculateFirePlanInWorker(inputs: FireInputs): Promise<FireResult> {
  if (activeWorker !== null) {
    activeWorker.terminate()
    rejectActive?.(new Error('Calculation superseded.'))
  }

  const worker = new Worker(
    new URL('./fireCalculation.worker.ts', import.meta.url),
    { type: 'module' },
  )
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
