import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { calculateFirePlan, MODEL_VERSION } from '../../src/engine'
import { exampleInputs } from '../../src/features/calculator/exampleInputs'
import {
  debtRecyclingInputFromDraft,
  defaultDebtRecyclingDraft,
} from '../../src/features/debt-recycling/debtRecyclingDraft'
import { calculateDebtRecyclingScenarioMatrix } from '../../src/model/debtRecyclingScenarioMatrix'
import { modelVersionFingerprint as stored } from './modelVersionFingerprint'

const failureMessage = 'The example result changed. If the change is intended, bump MODEL_VERSION (MODEL §18.1) and update tests/golden/modelVersionFingerprint.ts in the same pull request.'

function fingerprint(result: unknown): string {
  return createHash('sha256').update(JSON.stringify(result)).digest('hex')
}

describe('model version fingerprints (MODEL §18.1)', () => {
  it('matches the version of the stored fingerprints', () => {
    expect(MODEL_VERSION, failureMessage).toBe(stored.modelVersion)
  })

  it('matches the stored FIRE example fingerprint', () => {
    const result = calculateFirePlan(exampleInputs)
    const {
      searchDiagnostics: _searchDiagnostics,
      performanceDiagnostics: _performanceDiagnostics,
      ...assumptionsSummary
    } = result.assumptionsSummary

    expect(fingerprint({ ...result, assumptionsSummary }), failureMessage).toBe(stored.fireExampleFingerprint)
  }, 30_000)

  it('matches the stored Debt Recycling example fingerprint', () => {
    const submission = debtRecyclingInputFromDraft(defaultDebtRecyclingDraft, '2026-08-01')
    expect(submission).not.toHaveProperty('errors')
    expect.assert(submission.valid)
    const result = calculateDebtRecyclingScenarioMatrix(submission.input)

    expect(fingerprint(result), failureMessage).toBe(stored.debtRecyclingExampleFingerprint)
  })
})
