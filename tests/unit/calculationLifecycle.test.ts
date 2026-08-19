import { afterEach, describe, expect, it, vi } from 'vitest'

import { CalculationController } from '../../src/features/calculator/calculationLifecycle'

afterEach(() => {
  vi.useRealTimers()
})

describe('CalculationController', () => {
  it('starts without a result and calculates the first valid submission', async () => {
    vi.useFakeTimers()
    const calculate = vi.fn((input: number) => `result-${input}`)
    const controller = new CalculationController<number, string, string>({
      initialResult: null,
      calculate,
      onChange: () => undefined,
      resultAnnouncement: String,
      debounceMs: 10,
    })

    expect(controller.getSnapshot().result).toBeNull()
    controller.submit({ valid: false, errors: ['invalid'] })
    expect(calculate).not.toHaveBeenCalled()
    expect(controller.getSnapshot()).toMatchObject({
      phase: 'invalid',
      result: null,
    })

    controller.submit({ valid: true, inputs: 7 })
    await vi.runAllTimersAsync()
    expect(calculate).toHaveBeenCalledOnce()
    expect(controller.getSnapshot()).toMatchObject({
      phase: 'current',
      result: 'result-7',
    })
  })

  it('retains the prior result through debouncing and calculating', async () => {
    vi.useFakeTimers()
    let now = 10
    const changes: Array<{ phase: string; result: string | null }> = []
    const controller = new CalculationController<number, string, string>({
      initialResult: 'previous',
      calculate: (input) => {
        now = 13.5
        return `result-${input}`
      },
      onChange: ({ phase, result }) => changes.push({ phase, result }),
      resultAnnouncement: (result) => `Updated ${result}`,
      debounceMs: 200,
      now: () => now,
    })

    controller.submit({ valid: true, inputs: 7 })
    expect(controller.getSnapshot()).toMatchObject({
      phase: 'debouncing',
      isStale: true,
      result: 'previous',
    })

    vi.advanceTimersByTime(200)
    expect(controller.getSnapshot()).toMatchObject({
      phase: 'calculating',
      isStale: true,
      result: 'previous',
    })

    await vi.runOnlyPendingTimersAsync()
    expect(controller.getSnapshot()).toMatchObject({
      phase: 'current',
      isStale: false,
      result: 'result-7',
      lastCalculationDurationMs: 3.5,
      announcement: 'Updated result-7',
    })
    expect(changes.map(({ phase }) => phase)).toEqual([
      'debouncing',
      'calculating',
      'current',
    ])
  })

  it('retains the prior result for invalid submissions', () => {
    const controller = new CalculationController<number, string, string>({
      initialResult: 'previous',
      calculate: String,
      onChange: () => undefined,
      resultAnnouncement: String,
    })

    controller.submit({ valid: false, errors: ['invalid date'] })

    expect(controller.getSnapshot()).toMatchObject({
      phase: 'invalid',
      isStale: true,
      result: 'previous',
      validationErrors: ['invalid date'],
    })
  })

  it('allows only the latest request to replace the displayed result', async () => {
    vi.useFakeTimers()
    const pending = new Map<number, (value: string) => void>()
    const controller = new CalculationController<number, string, string>({
      initialResult: 'previous',
      calculate: (input) => new Promise((resolve) => pending.set(input, resolve)),
      onChange: () => undefined,
      resultAnnouncement: String,
      debounceMs: 10,
    })

    controller.submit({ valid: true, inputs: 1 })
    await vi.advanceTimersByTimeAsync(10)
    await vi.runOnlyPendingTimersAsync()
    expect(pending.has(1)).toBe(true)

    controller.submit({ valid: true, inputs: 2 })
    await vi.advanceTimersByTimeAsync(10)
    await vi.runOnlyPendingTimersAsync()
    expect(pending.has(2)).toBe(true)

    pending.get(1)!('older result')
    await Promise.resolve()
    await Promise.resolve()
    expect(controller.getSnapshot()).toMatchObject({
      phase: 'calculating',
      isStale: true,
      result: 'previous',
    })

    pending.get(2)!('latest result')
    await Promise.resolve()
    await Promise.resolve()
    expect(controller.getSnapshot()).toMatchObject({
      phase: 'current',
      isStale: false,
      result: 'latest result',
    })
  })

  it('keeps the previous result and exposes calculation failures', async () => {
    vi.useFakeTimers()
    const controller = new CalculationController<number, string, string>({
      initialResult: 'previous',
      calculate: () => {
        throw new Error('synthetic failure')
      },
      onChange: () => undefined,
      resultAnnouncement: String,
      debounceMs: 10,
    })

    controller.submit({ valid: true, inputs: 1 })
    await vi.runAllTimersAsync()

    expect(controller.getSnapshot()).toMatchObject({
      phase: 'error',
      result: 'previous',
      calculationError: 'synthetic failure',
    })
  })
})
