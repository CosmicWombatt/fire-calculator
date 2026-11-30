import { afterEach, expect, it, vi } from 'vitest'

import { analytics } from '../../src/analytics'
import { calculateFirePlanInWorker } from '../../src/features/calculator/fireCalculationClient'
import { calculateDebtRecyclingInWorker } from '../../src/features/debt-recycling/debtRecyclingCalculationClient'

vi.mock('../../src/analytics', () => ({ analytics: { holdError: vi.fn() } }))

vi.mock('../../src/engine', () => ({
  calculateFirePlan: () => { throw new RangeError('invalid calendar date: 1984-02-30') },
}))

vi.mock('../../src/model/debtRecyclingScenarioMatrix', () => ({
  calculateDebtRecyclingScenarioMatrix: () => {
    throw new Error('Mortgage mortgage-1 balance 987654 cannot be repaid')
  },
}))

afterEach(() => {
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

const clients = [
  ['FIRE', 'fire', () => calculateFirePlanInWorker({} as Parameters<typeof calculateFirePlanInWorker>[0])],
  ['Debt Recycling', 'debt_recycling', () => calculateDebtRecyclingInWorker({} as Parameters<typeof calculateDebtRecyclingInWorker>[0])],
] as const

it.each(clients)('%s client identifies workers that cannot start and holds a worker error', async (_name, page, calculate) => {
  class UnavailableWorker {
    constructor() {
      throw new DOMException('Workers are disabled', 'SecurityError')
    }
  }

  for (const worker of [undefined, UnavailableWorker]) {
    vi.stubGlobal('Worker', worker)
    await expect(calculate()).rejects.toMatchObject({ kind: 'no-workers' })
    expect(analytics.holdError).toHaveBeenCalledExactlyOnceWith('worker_failed', page)
    vi.mocked(analytics.holdError).mockClear()
  }
})

class FakeWorker {
  static instance: FakeWorker
  onmessage?: (event: MessageEvent) => void
  onerror?: (event: { message: string; preventDefault: () => void }) => void
  onmessageerror?: (event: MessageEvent) => void
  postMessage = vi.fn()
  terminate = vi.fn()

  constructor() {
    FakeWorker.instance = this
  }
}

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

it.each(clients)('%s client suppresses the browser error and rejects with a fixed message', async (_name, page, calculate) => {
  vi.stubGlobal('Worker', FakeWorker)

  const result = calculate()
  const rejection = expect(result).rejects.toMatchObject({ message: 'Calculation worker failed.' })
  const preventDefault = vi.fn()
  FakeWorker.instance.onerror!({ message: 'Uncaught Error: balance 987654', preventDefault })

  await rejection
  expect(preventDefault).toHaveBeenCalledOnce()
  expect(analytics.holdError).toHaveBeenCalledExactlyOnceWith('worker_failed', page)
})

it.each(clients)('%s client rejects with a fixed message when posting to the worker throws', async (_name, page, calculate) => {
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
  expect(analytics.holdError).toHaveBeenCalledExactlyOnceWith('worker_failed', page)
})

it.each(clients)('%s client holds a calculation error when the worker replies with a failure', async (_name, page, calculate) => {
  vi.stubGlobal('Worker', FakeWorker)
  const result = calculate()
  FakeWorker.instance.onmessage!(new MessageEvent('message', { data: { ok: false, error: 'Calculation failed.' } }))

  await expect(result).rejects.toMatchObject({ message: 'Calculation failed.' })
  expect(analytics.holdError).toHaveBeenCalledExactlyOnceWith('calculation_failed', page)
})

it('Debt Recycling holds a worker error when the reply cannot be read', async () => {
  vi.stubGlobal('Worker', FakeWorker)
  const result = calculateDebtRecyclingInWorker({} as Parameters<typeof calculateDebtRecyclingInWorker>[0])
  FakeWorker.instance.onmessageerror!(new MessageEvent('messageerror'))

  await expect(result).rejects.toMatchObject({ message: 'Calculation worker response could not be read.' })
  expect(analytics.holdError).toHaveBeenCalledExactlyOnceWith('worker_failed', 'debt_recycling')
})

it.each(clients)('%s client does not hold an error when a calculation is superseded', async (_name, _page, calculate) => {
  vi.stubGlobal('Worker', FakeWorker)
  const superseded = calculate()
  const current = calculate()
  const result = { fixture: true }
  FakeWorker.instance.onmessage!(new MessageEvent('message', { data: { ok: true, result } }))

  await expect(superseded).rejects.toMatchObject({ message: 'Calculation superseded.' })
  await expect(current).resolves.toEqual(result)
  expect(analytics.holdError).not.toHaveBeenCalled()
})
