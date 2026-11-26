import { afterEach, describe, expect, it, vi } from 'vitest'

import { CalculationController, effectivePhase } from '../../src/features/calculator/calculationLifecycle'

afterEach(() => {
  vi.useRealTimers()
})

async function retainPreviousResult(controller: CalculationController<number, string, string>) {
  controller.submit({ valid: true, inputs: 0 }, 'previous', { immediate: true })
  await Promise.resolve()
  expect(controller.getSnapshot().result).toBe('previous')
  expect(controller.getSnapshot().resultInputs).toBe(0)
}

describe('CalculationController', () => {
  it('starts without a result and calculates the first valid submission', async () => {
    vi.useFakeTimers()
    const calculate = vi.fn((input: number) => `result-${input}`)
    const controller = new CalculationController<number, string, string>({
      calculate,
      onChange: () => undefined,
      resultAnnouncement: String,
      debounceMs: 10,
    })

    expect(controller.getSnapshot().result).toBeNull()
    controller.submit({ valid: false, errors: ['invalid'] }, 'invalid', { immediate: true })
    expect(calculate).not.toHaveBeenCalled()
    expect(controller.getSnapshot()).toMatchObject({
      phase: 'invalid',
      result: null,
      announcement: 'Inputs need attention.',
    })

    controller.submit({ valid: true, inputs: 7 }, 'seven')
    expect(controller.getSnapshot()).toMatchObject({
      phase: 'debouncing',
      result: null,
      announcement: 'Calculating results.',
    })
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
      calculate: (input) => {
        if (input === 0) return 'previous'
        now = 13.5
        return `result-${input}`
      },
      onChange: ({ phase, result }) => changes.push({ phase, result }),
      resultAnnouncement: (result) => `Updated ${result}`,
      debounceMs: 200,
      now: () => now,
    })

    await retainPreviousResult(controller)
    changes.length = 0
    controller.submit({ valid: true, inputs: 7 }, 'seven')
    expect(controller.getSnapshot()).toMatchObject({
      phase: 'debouncing',
      isStale: true,
      result: 'previous',
      resultKey: 'previous',
      resultInputs: 0,
      announcement: 'Update pending. Previous results are shown.',
    })

    vi.advanceTimersByTime(200)
    expect(controller.getSnapshot()).toMatchObject({
      phase: 'calculating',
      isStale: true,
      result: 'previous',
      resultInputs: 0,
      announcement: 'Calculating. Previous results are shown.',
    })

    await vi.runOnlyPendingTimersAsync()
    expect(controller.getSnapshot()).toMatchObject({
      phase: 'current',
      isStale: false,
      result: 'result-7',
      resultInputs: 7,
      lastCalculationDurationMs: 3.5,
      announcement: 'Updated result-7',
    })
    expect(changes.map(({ phase }) => phase)).toEqual([
      'debouncing',
      'calculating',
      'current',
    ])
  })

  it('retains the prior result for invalid submissions', async () => {
    const controller = new CalculationController<number, string, string>({
      calculate: () => 'previous',
      onChange: () => undefined,
      resultAnnouncement: String,
    })

    await retainPreviousResult(controller)
    controller.submit({ valid: false, errors: ['invalid date'] }, 'invalid')

    expect(controller.getSnapshot()).toMatchObject({
      phase: 'invalid',
      isStale: true,
      result: 'previous',
      validationErrors: ['invalid date'],
      announcement: 'Inputs need attention. Previous results are shown.',
    })
  })

  it('allows only the latest request to replace the displayed result', async () => {
    vi.useFakeTimers()
    const pending = new Map<number, (value: string) => void>()
    const controller = new CalculationController<number, string, string>({
      calculate: (input) => input === 0 ? 'previous' : new Promise((resolve) => pending.set(input, resolve)),
      onChange: () => undefined,
      resultAnnouncement: String,
      debounceMs: 10,
    })

    await retainPreviousResult(controller)
    controller.submit({ valid: true, inputs: 1 }, 'one')
    await vi.advanceTimersByTimeAsync(10)
    await vi.runOnlyPendingTimersAsync()
    expect(pending.has(1)).toBe(true)

    controller.submit({ valid: true, inputs: 2 }, 'two')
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
      resultInputs: 2,
    })
  })

  it('keeps the previous result and exposes calculation failures', async () => {
    vi.useFakeTimers()
    const controller = new CalculationController<number, string, string>({
      calculate: (input) => {
        if (input === 0) return 'previous'
        throw new Error('synthetic failure')
      },
      onChange: () => undefined,
      resultAnnouncement: String,
      debounceMs: 10,
    })

    await retainPreviousResult(controller)
    controller.submit({ valid: true, inputs: 1 }, 'one')
    await vi.runAllTimersAsync()

    expect(controller.getSnapshot()).toMatchObject({
      phase: 'error',
      result: 'previous',
      calculationError: 'synthetic failure',
      announcement: 'Calculation failed. Previous results are still shown.',
    })
  })

  it('starts an immediate calculation without advancing the clock and records its draft key', async () => {
    vi.useFakeTimers()
    const calculate = vi.fn(() => 'first result')
    const controller = new CalculationController<number, string, string>({
      calculate,
      onChange: () => undefined,
      resultAnnouncement: String,
    })

    controller.submit({ valid: true, inputs: 1 }, 'first draft', { immediate: true })
    expect(calculate).toHaveBeenCalledWith(1)
    expect(controller.getSnapshot()).toMatchObject({
      phase: 'calculating',
      result: null,
      resultKey: null,
      resultInputs: null,
      announcement: 'Calculating results.',
    })

    await Promise.resolve()
    expect(controller.getSnapshot()).toMatchObject({
      phase: 'current',
      result: 'first result',
      resultKey: 'first draft',
    })
  })

  it('announces failure without mentioning a previous result when none exists', async () => {
    vi.useFakeTimers()
    const controller = new CalculationController<number, string, string>({
      calculate: () => Promise.reject(new Error('worker failure')),
      onChange: () => undefined,
      resultAnnouncement: String,
    })

    controller.submit({ valid: true, inputs: 1 }, 'one', { immediate: true })
    await Promise.resolve()
    expect(controller.getSnapshot()).toMatchObject({
      phase: 'error',
      result: null,
      announcement: "The calculation couldn't be completed.",
    })
  })

  it('discards the retained result and ignores the in-flight response', async () => {
    vi.useFakeTimers()
    let resolve!: (result: string) => void
    const controller = new CalculationController<number, string, string>({
      calculate: (input) => input === 0 ? 'previous' : new Promise((done) => { resolve = done }),
      onChange: () => undefined,
      resultAnnouncement: String,
    })
    await retainPreviousResult(controller)
    controller.submit({ valid: true, inputs: 1 }, 'one', { immediate: true })

    controller.discardResult()
    resolve('superseded')
    await Promise.resolve()

    expect(controller.getSnapshot()).toMatchObject({
      phase: 'calculating',
      result: null,
      resultKey: null,
      resultInputs: null,
      announcement: 'Calculating results.',
    })
  })
})

describe('effectivePhase', () => {
  const current = { phase: 'current', result: 'result', resultKey: 'draft' } as const

  it('keeps a matching result current', () => {
    expect(effectivePhase(current, 'draft')).toBe('current')
  })

  it('marks a mismatched result pending', () => {
    expect(effectivePhase(current, 'new draft')).toBe('debouncing')
  })

  it('shows calculating if a current snapshot has no result for the draft', () => {
    expect(effectivePhase({ ...current, result: null, resultKey: null }, 'draft')).toBe('calculating')
  })

  it.each(['debouncing', 'calculating', 'invalid', 'error'] as const)('preserves %s', (phase) => {
    expect(effectivePhase({ ...current, phase }, 'new draft')).toBe(phase)
  })
})
