import { describe, expect, it } from 'vitest'
import { calculateFirePlan, MODEL_VERSION } from '../../src/engine'
import { exampleInputs } from '../../src/features/calculator/exampleInputs'
import {
  debtRecyclingInputFromDraft,
  defaultDebtRecyclingDraft,
} from '../../src/features/debt-recycling/debtRecyclingDraft'
import { calculateDebtRecyclingScenarioMatrix } from '../../src/model/debtRecyclingScenarioMatrix'

describe('calculator version and reproducibility (MODEL §18.1, invariant 94)', () => {
  it('returns the model version on the FIRE example', () => {
    expect(MODEL_VERSION).toMatch(/^\d{4}\.(0[1-9]|1[0-2])\.\d+$/)
    expect(calculateFirePlan(exampleInputs).modelVersion).toBe(MODEL_VERSION)
  }, 30_000)

  it('reproduces the FIRE example on repeated runs and through a structured clone', () => {
    const result = calculateFirePlan(exampleInputs)

    expect(result.fireDate).not.toBeNull()
    expect(calculateFirePlan(exampleInputs)).toStrictEqual(result)
    expect(structuredClone(result)).toStrictEqual(result)
  }, 30_000)

  it('reproduces a FIRE result with no FIRE date on repeated runs and through a structured clone', () => {
    const inputs = {
      ...exampleInputs,
      nonSuper: { ...exampleInputs.nonSuper, balance: 0 },
      people: exampleInputs.people.map((person) => ({
        ...person,
        annualSalaryExcludingSuper: 0,
        annualSalarySacrifice: 0,
        superBalance: 0,
      })),
    }
    const result = calculateFirePlan(inputs)

    expect(result.fireDate).toBeNull()
    expect(calculateFirePlan(inputs)).toStrictEqual(result)
    expect(structuredClone(result)).toStrictEqual(result)
    expect(result.modelVersion).toBe(MODEL_VERSION)
  }, 30_000)

  it('returns versioned Debt Recycling results that are reproducible through repeated runs and a structured clone', () => {
    const submission = debtRecyclingInputFromDraft(defaultDebtRecyclingDraft, '2026-08-01')
    expect(submission).not.toHaveProperty('errors')
    expect.assert(submission.valid)
    const result = calculateDebtRecyclingScenarioMatrix(submission.input)

    expect(calculateDebtRecyclingScenarioMatrix(submission.input)).toStrictEqual(result)
    expect(structuredClone(result)).toStrictEqual(result)
    expect(result.modelVersion).toBe(MODEL_VERSION)
    expect(result.asOfDate).toBe('2026-08-01')
  })
})
