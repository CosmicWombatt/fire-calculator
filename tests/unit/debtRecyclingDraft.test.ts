import { describe, expect, it } from 'vitest'

import { debtRecyclingInputFromDraft, defaultDebtRecyclingDraft } from '../../src/features/debt-recycling/debtRecyclingDraft'
import { hydrateDebtRecyclingDraft, serializeDebtRecyclingDraft } from '../../src/features/debt-recycling/debtRecyclingPersistence'

describe('standalone debt-recycling draft', () => {
  it('maps the example draft to model units and strategy choices', () => {
    const submission = debtRecyclingInputFromDraft(defaultDebtRecyclingDraft, '2026-08-28')
    expect(submission.valid).toBe(true)
    if (!submission.valid) return
    expect(submission.input.asOfDate).toBe('2026-08-28')
    expect(submission.input.assumptions.nonSuperNominalReturnAfterFeesBeforeTax).toBe(0.055)
    expect(submission.input.recyclingTrancheStrategy).toEqual({ type: 'fixed', trancheNominal: 50_000 })
  })

  it('returns field-addressable validation errors', () => {
    const submission = debtRecyclingInputFromDraft({ ...defaultDebtRecyclingDraft, currentLoanBalance: '' }, '2026-08-28')
    expect(submission).toMatchObject({ valid: false, errors: [{ field: 'currentLoanBalance' }] })
  })

  it('round-trips v2 persistence and rejects an unknown version', () => {
    expect(hydrateDebtRecyclingDraft(serializeDebtRecyclingDraft(defaultDebtRecyclingDraft))).toEqual(defaultDebtRecyclingDraft)
    expect(hydrateDebtRecyclingDraft('{"version":3,"draft":{}}')).toEqual(defaultDebtRecyclingDraft)
  })

  it('migrates a v1 draft by preserving compatible values and discarding realisation', () => {
    const legacy = {
      ...defaultDebtRecyclingDraft,
      currentLoanBalance: '777000',
      realisationStrategy: 'annual_sell_rebuy',
    }
    const hydrated = hydrateDebtRecyclingDraft(JSON.stringify({ version: 1, draft: legacy }))

    expect(hydrated.currentLoanBalance).toBe('777000')
    expect('realisationStrategy' in hydrated).toBe(false)
  })
})
