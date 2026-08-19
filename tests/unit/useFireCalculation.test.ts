import { describe, expect, it, vi } from 'vitest'

import { exampleInputs } from '../../src/features/calculator/exampleInputs'
import { householdDraftFromInputs } from '../../src/features/calculator/householdDraft'
import { initialiseFireCalculation } from '../../src/features/calculator/useFireCalculation'
import type { FireResult } from '../../src/types/result'

describe('initialiseFireCalculation', () => {
  it('does not calculate an unrelated fallback for an invalid hydrated draft', () => {
    const draft = householdDraftFromInputs(exampleInputs)
    draft.mortgage!.currentOffsetBalance = '1'
    draft.mortgage!.minimumRingfencedOffsetBalance = '75000'
    const calculate = vi.fn(() => ({}) as FireResult)

    const initial = initialiseFireCalculation(exampleInputs, draft, calculate)

    expect(initial.preparation.valid).toBe(false)
    expect(initial.result).toBeNull()
    expect(calculate).not.toHaveBeenCalled()
  })

  it('calculates a valid hydrated draft normally', () => {
    const draft = householdDraftFromInputs(exampleInputs)
    const expected = {} as FireResult
    const calculate = vi.fn(() => expected)

    const initial = initialiseFireCalculation(exampleInputs, draft, calculate)

    expect(initial.preparation.valid).toBe(true)
    expect(initial.result).toBe(expected)
    expect(calculate).toHaveBeenCalledOnce()
  })
})
