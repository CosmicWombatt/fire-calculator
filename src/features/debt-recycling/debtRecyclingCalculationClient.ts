import { analytics } from '../../analytics'
import type { DebtRecyclingComparisonInput, DebtRecyclingScenarioMatrixResult } from '../../types/debtRecycling'
import { NoWorkersError } from '../calculator/calculationLifecycle'

export type DebtRecyclingWorkerResponse =
  | { ok: true; result: DebtRecyclingScenarioMatrixResult }
  | { ok: false; error: string }

let supersedeActiveWorker: (() => void) | undefined

export async function calculateDebtRecyclingInWorker(inputs: DebtRecyclingComparisonInput): Promise<DebtRecyclingScenarioMatrixResult> {
  supersedeActiveWorker?.()

  let worker: Worker | undefined
  try {
    if (typeof Worker === 'function') {
      worker = new Worker(
        new URL('./debtRecyclingCalculation.worker.ts', import.meta.url),
        { type: 'module' },
      )
    }
  } catch {
    // Browsers can expose Worker while blocking construction.
  }
  if (worker === undefined) {
    analytics.holdError('worker_failed', 'debt_recycling')
    throw new NoWorkersError('Calculation worker could not start.')
  }

  return new Promise((resolve, reject) => {
    const finish = () => {
      worker.terminate()
      if (supersedeActiveWorker === supersede) supersedeActiveWorker = undefined
    }
    const supersede = () => {
      finish()
      reject(new Error('Calculation superseded.'))
    }
    supersedeActiveWorker = supersede

    worker.onmessage = ({ data }: MessageEvent<DebtRecyclingWorkerResponse>) => {
      finish()
      if (data.ok) resolve(data.result)
      else {
        analytics.holdError('calculation_failed', 'debt_recycling')
        reject(new Error(data.error))
      }
    }
    worker.onerror = (event) => {
      event.preventDefault?.()
      finish()
      analytics.holdError('worker_failed', 'debt_recycling')
      reject(new Error('Calculation worker failed.'))
    }
    worker.onmessageerror = () => {
      finish()
      analytics.holdError('worker_failed', 'debt_recycling')
      reject(new Error('Calculation worker response could not be read.'))
    }

    try {
      worker.postMessage({ inputs })
    } catch {
      finish()
      analytics.holdError('worker_failed', 'debt_recycling')
      reject(new Error('Calculation worker failed.'))
    }
  })
}
