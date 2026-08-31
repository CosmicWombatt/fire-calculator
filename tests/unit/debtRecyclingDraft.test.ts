import { describe, expect, it } from 'vitest'

import {
  debtRecyclingInputFromDraft,
  defaultDebtRecyclingDraft,
  deriveDebtRecyclingAmortisationTermMonths,
  updateDebtRecyclingMortgageDraft,
} from '../../src/features/debt-recycling/debtRecyclingDraft'
import { hydrateDebtRecyclingDraft, serializeDebtRecyclingDraft } from '../../src/features/debt-recycling/debtRecyclingPersistence'
import { calculateBaselineMortgagePayoff } from '../../src/model/debtRecyclingComparison'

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

  it('preserves one continuous term through repeated rate changes and a round trip', () => {
    const initialTerm = deriveDebtRecyclingAmortisationTermMonths(
      defaultDebtRecyclingDraft,
    )!
    const initialSubmission = debtRecyclingInputFromDraft(
      defaultDebtRecyclingDraft,
      '2026-07-31',
    )
    expect(initialSubmission.valid).toBe(true)
    if (!initialSubmission.valid) return
    const initialHorizon = calculateBaselineMortgagePayoff(
      initialSubmission.input.mortgage,
      initialSubmission.input.asOfDate,
    )
    let current: {
      draft: typeof defaultDebtRecyclingDraft
      amortisationTermMonths: number | null
    } = {
      draft: defaultDebtRecyclingDraft,
      amortisationTermMonths: initialTerm,
    }

    for (const rate of ['6', '6.5', '5', '5.8']) {
      current = updateDebtRecyclingMortgageDraft(
        current.draft,
        current.amortisationTermMonths,
        'annualInterestRatePercent',
        rate,
      )
      const submission = debtRecyclingInputFromDraft(
        current.draft,
        '2026-07-31',
      )
      expect(submission.valid).toBe(true)
      if (!submission.valid) return
      const horizon = calculateBaselineMortgagePayoff(
        submission.input.mortgage,
        submission.input.asOfDate,
      )
      expect(current.amortisationTermMonths).toBe(initialTerm)
      expect(horizon.baselinePayoffDate).toBe(
        initialHorizon.baselinePayoffDate,
      )
      expect(horizon.comparisonDate).toBe(initialHorizon.comparisonDate)
      expect(current.draft.monthlyExcessCash).toBe(
        defaultDebtRecyclingDraft.monthlyExcessCash,
      )
    }

    expect(Number(current.draft.monthlyRepayment)).toBeCloseTo(3_200, 11)
  })

  it('uses a manual repayment and balance edit as new term anchors', () => {
    const horizon = (draft: typeof defaultDebtRecyclingDraft) => {
      const submission = debtRecyclingInputFromDraft(draft, '2026-07-31')
      expect(submission.valid).toBe(true)
      if (!submission.valid) throw new Error('expected valid mortgage draft')
      return calculateBaselineMortgagePayoff(
        submission.input.mortgage,
        submission.input.asOfDate,
      )
    }
    const initialTerm = deriveDebtRecyclingAmortisationTermMonths(
      defaultDebtRecyclingDraft,
    )!
    const manualRepayment = updateDebtRecyclingMortgageDraft(
      defaultDebtRecyclingDraft,
      initialTerm,
      'monthlyRepayment',
      '3500',
    )
    expect(manualRepayment.amortisationTermMonths).not.toBe(initialTerm)
    const afterRepaymentRate = updateDebtRecyclingMortgageDraft(
      manualRepayment.draft,
      manualRepayment.amortisationTermMonths,
      'annualInterestRatePercent',
      '6.5',
    )
    expect(afterRepaymentRate.amortisationTermMonths).toBe(
      manualRepayment.amortisationTermMonths,
    )
    expect(horizon(afterRepaymentRate.draft)).toMatchObject({
      baselinePayoffDate: horizon(manualRepayment.draft).baselinePayoffDate,
      comparisonDate: horizon(manualRepayment.draft).comparisonDate,
    })

    const manualBalance = updateDebtRecyclingMortgageDraft(
      defaultDebtRecyclingDraft,
      initialTerm,
      'currentLoanBalance',
      '500000',
    )
    expect(manualBalance.amortisationTermMonths).not.toBe(initialTerm)
    const afterBalanceRate = updateDebtRecyclingMortgageDraft(
      manualBalance.draft,
      manualBalance.amortisationTermMonths,
      'annualInterestRatePercent',
      '6.5',
    )
    expect(afterBalanceRate.amortisationTermMonths).toBe(
      manualBalance.amortisationTermMonths,
    )
    expect(horizon(afterBalanceRate.draft)).toMatchObject({
      baselinePayoffDate: horizon(manualBalance.draft).baselinePayoffDate,
      comparisonDate: horizon(manualBalance.draft).comparisonDate,
    })
    expect(Number(afterBalanceRate.draft.monthlyRepayment)).not.toBe(3_200)
  })
})
