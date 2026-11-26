import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  debtRecyclingInputFromDraft,
  defaultDebtRecyclingDraft,
  deriveDebtRecyclingAmortisationTermMonths,
  updateDebtRecyclingMortgageDraft,
} from '../../src/features/debt-recycling/debtRecyclingDraft'
import {
  clearDebtRecyclingDraft,
  DEBT_RECYCLING_STORAGE_KEY,
  hasSavedDebtRecyclingDraft,
  hydrateDebtRecyclingDraft,
  hydrateDebtRecyclingDraftState,
  loadDebtRecyclingDraft,
  loadDebtRecyclingDraftLoadState,
  saveDebtRecyclingDraft,
  serializeDebtRecyclingDraft,
} from '../../src/features/debt-recycling/debtRecyclingPersistence'
import { calculateMortgageRepaymentForTerm } from '../../src/model/debt'
import { calculateBaselineMortgagePayoff } from '../../src/model/debtRecyclingComparison'

const mortgageDraft = {
  ...defaultDebtRecyclingDraft,
  currentLoanBalance: '600000',
  annualInterestRatePercent: '6',
  monthlyRepayment: String(calculateMortgageRepaymentForTerm(600_000, 0.06, 300)),
}

describe('debt-recycling draft storage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('loads the example when reading the storage global throws', () => {
    vi.stubGlobal('localStorage', undefined)
    Object.defineProperty(globalThis, 'localStorage', {
      get() { throw new DOMException('blocked', 'SecurityError') },
      configurable: true,
    })
    expect(loadDebtRecyclingDraftLoadState()).toStrictEqual({
      draft: defaultDebtRecyclingDraft, storage: 'unavailable', saved: false,
    })
    expect(loadDebtRecyclingDraft()).toBe(defaultDebtRecyclingDraft)
    expect(hasSavedDebtRecyclingDraft()).toBe(false)
  })

  it('loads the example when getItem throws', () => {
    vi.stubGlobal('localStorage', {
      getItem() { throw new DOMException('blocked', 'SecurityError') },
    })
    expect(loadDebtRecyclingDraftLoadState()).toStrictEqual({
      draft: defaultDebtRecyclingDraft, storage: 'unavailable', saved: false,
    })
  })

  it('reports an absent value with one read', () => {
    const getItem = vi.fn(() => null)
    vi.stubGlobal('localStorage', { getItem })
    expect(loadDebtRecyclingDraftLoadState()).toStrictEqual({
      draft: defaultDebtRecyclingDraft, storage: 'available', saved: false,
    })
    expect(getItem).toHaveBeenCalledExactlyOnceWith(DEBT_RECYCLING_STORAGE_KEY)
  })

  it.each(['{bad', ''])('reports an unreadable saved value (%j) with one read', (value) => {
    const getItem = vi.fn(() => value)
    vi.stubGlobal('localStorage', { getItem })
    expect(loadDebtRecyclingDraftLoadState()).toStrictEqual({
      draft: defaultDebtRecyclingDraft, fallbackReason: 'unreadable', storage: 'available', saved: true,
    })
    expect(getItem).toHaveBeenCalledExactlyOnceWith(DEBT_RECYCLING_STORAGE_KEY)
  })

  it('restores a saved v2 draft with one read', () => {
    const draft = { ...defaultDebtRecyclingDraft, currentLoanBalance: '777000' }
    const getItem = vi.fn(() => serializeDebtRecyclingDraft(draft))
    vi.stubGlobal('localStorage', { getItem })
    expect(loadDebtRecyclingDraftLoadState()).toStrictEqual({ draft, storage: 'available', saved: true })
    expect(getItem).toHaveBeenCalledExactlyOnceWith(DEBT_RECYCLING_STORAGE_KEY)
  })

  it('reports successful saves and clears', () => {
    const setItem = vi.fn()
    const removeItem = vi.fn()
    vi.stubGlobal('localStorage', { setItem, removeItem })
    expect(saveDebtRecyclingDraft(defaultDebtRecyclingDraft)).toBe(true)
    expect(setItem).toHaveBeenCalledExactlyOnceWith(DEBT_RECYCLING_STORAGE_KEY, serializeDebtRecyclingDraft(defaultDebtRecyclingDraft))
    expect(clearDebtRecyclingDraft()).toBe(true)
    expect(removeItem).toHaveBeenCalledExactlyOnceWith(DEBT_RECYCLING_STORAGE_KEY)
  })

  it('reports failed saves and clears', () => {
    vi.stubGlobal('localStorage', {
      setItem() { throw new DOMException('full', 'QuotaExceededError') },
      removeItem() { throw new DOMException('blocked', 'SecurityError') },
    })
    expect(saveDebtRecyclingDraft(defaultDebtRecyclingDraft)).toBe(false)
    expect(clearDebtRecyclingDraft()).toBe(false)
  })
})

describe('debt-recycling draft hydration', () => {
  it.each([
    '{bad',
    '[]',
    '{"version":3,"draft":{}}',
    JSON.stringify({ version: 2, draft: { ...defaultDebtRecyclingDraft, currentLoanBalance: 5 } }),
  ])('reports why a saved draft falls back (%s)', (serialized) => {
    expect(hydrateDebtRecyclingDraftState(serialized)).toStrictEqual({
      draft: defaultDebtRecyclingDraft, fallbackReason: 'unreadable',
    })
  })

  it('uses the example without a fallback reason when nothing is saved', () => {
    expect(hydrateDebtRecyclingDraftState(null)).toStrictEqual({ draft: defaultDebtRecyclingDraft })
  })

  it.each([1, 2])('restores only the 15 current draft fields from v%i', (version) => {
    const saved = {
      ...defaultDebtRecyclingDraft,
      currentLoanBalance: '777000',
      realisationStrategy: 'annual_sell_rebuy',
      asOfDate: '2020-01-01',
      extra: 'discarded',
    }
    const { draft, fallbackReason } = hydrateDebtRecyclingDraftState(JSON.stringify({ version, draft: saved }))
    expect(fallbackReason).toBeUndefined()
    expect(Object.keys(draft).sort()).toEqual(Object.keys(defaultDebtRecyclingDraft).sort())
    expect(Object.keys(draft)).toHaveLength(15)
    expect(draft.currentLoanBalance).toBe('777000')
  })

  it('round-trips the default draft through the state hydrator', () => {
    expect(hydrateDebtRecyclingDraftState(serializeDebtRecyclingDraft(defaultDebtRecyclingDraft)).draft)
      .toStrictEqual(defaultDebtRecyclingDraft)
  })
})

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

  it('requires repayment to exceed first-month interest (§27)', () => {
    const draft = { ...mortgageDraft, currentLoanBalance: '500000' }
    const interestOnly = debtRecyclingInputFromDraft(
      { ...draft, monthlyRepayment: '2500' },
      '2026-08-28',
    )
    expect(interestOnly).toEqual({
      valid: false,
      errors: [{
        field: 'monthlyRepayment',
        message: 'This repayment is not enough to repay the loan at the entered interest rate.',
      }],
    })

    const amortising = debtRecyclingInputFromDraft(
      { ...draft, monthlyRepayment: '2500.01' },
      '2026-08-28',
    )
    expect(amortising.valid).toBe(true)
  })

  it('reports a repayment error when first-month interest exceeds the numeric range (§27)', () => {
    const submission = debtRecyclingInputFromDraft({
      ...mortgageDraft,
      currentLoanBalance: '9'.repeat(308),
      annualInterestRatePercent: '10000',
    }, '2026-08-28')
    expect(submission).toEqual({
      valid: false,
      errors: [{
        field: 'monthlyRepayment',
        message: 'This repayment is not enough to repay the loan at the entered interest rate.',
      }],
    })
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

  it('restores the term when a manual repayment edit starts amortising again (§5.1)', () => {
    const initialTerm = deriveDebtRecyclingAmortisationTermMonths(mortgageDraft)
    const nonAmortising = updateDebtRecyclingMortgageDraft(
      mortgageDraft,
      initialTerm,
      'monthlyRepayment',
      '1',
    )
    expect(initialTerm).toBeCloseTo(300, 9)
    expect(nonAmortising.amortisationTermMonths).toBeNull()

    const restored = updateDebtRecyclingMortgageDraft(
      nonAmortising.draft,
      nonAmortising.amortisationTermMonths,
      'monthlyRepayment',
      mortgageDraft.monthlyRepayment,
    )
    expect(restored.amortisationTermMonths).toBe(initialTerm)

    const rateEdit = updateDebtRecyclingMortgageDraft(
      restored.draft,
      restored.amortisationTermMonths,
      'annualInterestRatePercent',
      '7',
    )
    expect(Number(rateEdit.draft.monthlyRepayment)).toBeCloseTo(
      calculateMortgageRepaymentForTerm(600_000, 0.07, 300),
      9,
    )
  })

  it('recovers a missing term from the mortgage facts before a rate edit (§5.1)', () => {
    const rateEdit = updateDebtRecyclingMortgageDraft(
      mortgageDraft,
      null,
      'annualInterestRatePercent',
      '7',
    )
    expect(Number(rateEdit.draft.monthlyRepayment)).toBeCloseTo(
      calculateMortgageRepaymentForTerm(600_000, 0.07, 300),
      9,
    )
    expect(rateEdit.amortisationTermMonths).toBeCloseTo(300, 9)
  })

  it('keeps the repayment when the prior mortgage facts cannot establish a term (§5.1)', () => {
    const rateEdit = updateDebtRecyclingMortgageDraft(
      { ...mortgageDraft, monthlyRepayment: '1' },
      null,
      'annualInterestRatePercent',
      '7',
    )
    expect(rateEdit.draft.monthlyRepayment).toBe('1')
    expect(rateEdit.amortisationTermMonths).toBeNull()
  })
})
