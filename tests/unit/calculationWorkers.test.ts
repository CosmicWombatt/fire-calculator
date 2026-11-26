import { afterEach, expect, it, vi } from 'vitest'

import { calculateFirePlanInWorker } from '../../src/features/calculator/fireCalculationClient'
import { calculateDebtRecyclingInWorker } from '../../src/features/debt-recycling/debtRecyclingCalculationClient'

vi.mock('../../src/engine', () => ({
  calculateFirePlan: () => { throw new RangeError('invalid calendar date: 1984-02-30') },
}))

vi.mock('../../src/model/debtRecyclingScenarioMatrix', () => ({
  calculateDebtRecyclingScenarioMatrix: () => {
    throw new Error('Mortgage mortgage-1 balance 987654 cannot be repaid')
  },
}))

afterEach(() => vi.unstubAllGlobals())

it.each([
  ['FIRE', () => import('../../src/features/calculator/fireCalculation.worker'), '1984'],
  ['Debt Recycling', () => import('../../src/features/debt-recycling/debtRecyclingCalculation.worker'), /mortgage-1|987654/],
] as const)('%s worker posts a fixed error when calculation throws', async (_name, loadWorker, sensitiveText) => {
  const postMessage = vi.fn()
  vi.stubGlobal('postMessage', postMessage)
  vi.stubGlobal('onmessage', null)

  await loadWorker()
  const workerScope = globalThis as unknown as { onmessage: (event: MessageEvent) => void }
  workerScope.onmessage(new MessageEvent('message', { data: { inputs: {} } }))

  expect(postMessage.mock.calls).toEqual([[{ ok: false, error: 'Calculation failed.' }]])
  expect(JSON.stringify(postMessage.mock.calls[0][0])).not.toMatch(sensitiveText)
})

it.each([
  ['FIRE', () => calculateFirePlanInWorker({} as Parameters<typeof calculateFirePlanInWorker>[0])],
  ['Debt Recycling', () => calculateDebtRecyclingInWorker({} as Parameters<typeof calculateDebtRecyclingInWorker>[0])],
] as const)('%s client suppresses the browser error and rejects with a fixed message', async (_name, calculate) => {
  class FakeWorker {
    static instance: FakeWorker
    onerror?: (event: { message: string; preventDefault: () => void }) => void
    postMessage = vi.fn()
    terminate = vi.fn()

    constructor() {
      FakeWorker.instance = this
    }
  }
  vi.stubGlobal('Worker', FakeWorker)

  const result = calculate()
  const rejection = expect(result).rejects.toMatchObject({ message: 'Calculation worker failed.' })
  const preventDefault = vi.fn()
  FakeWorker.instance.onerror!({ message: 'Uncaught Error: balance 987654', preventDefault })

  await rejection
  expect(preventDefault).toHaveBeenCalledOnce()
})

it.each([
  ['FIRE', () => calculateFirePlanInWorker({} as Parameters<typeof calculateFirePlanInWorker>[0])],
  ['Debt Recycling', () => calculateDebtRecyclingInWorker({} as Parameters<typeof calculateDebtRecyclingInWorker>[0])],
] as const)('%s client rejects with a fixed message when posting to the worker throws', async (_name, calculate) => {
  class ThrowingWorker {
    static instance: ThrowingWorker
    terminate = vi.fn()
    postMessage = vi.fn(() => {
      throw new DOMException("Failed to execute 'postMessage' on 'Worker': balance 987654 could not be cloned.", 'DataCloneError')
    })

    constructor() {
      ThrowingWorker.instance = this
    }
  }
  vi.stubGlobal('Worker', ThrowingWorker)

  const error = await calculate().catch((caught: unknown) => caught)
  expect(error).toBeInstanceOf(Error)
  expect((error as Error).message).toBe('Calculation worker failed.')
  expect(ThrowingWorker.instance.terminate).toHaveBeenCalled()
})
