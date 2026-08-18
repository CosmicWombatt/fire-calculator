import { describe, expect, it } from 'vitest'

import { editablePercent, formatNumericDraft, parseMoneyDraft, parseNumericDraft, parsePercentDraft } from '../../src/features/calculator/numericDraft'

describe('numeric draft behaviour', () => {
  it('parses complete integer and decimal drafts without rounding', () => {
    expect(parseNumericDraft('215000')).toEqual({ valid: true, value: 215_000 })
    expect(parseNumericDraft('11.56789')).toEqual({ valid: true, value: 11.56789 })
    expect(parseNumericDraft('.25')).toEqual({ valid: true, value: 0.25 })
  })

  it('retains incomplete editing states as invalid drafts', () => {
    expect(parseNumericDraft('')).toEqual({ valid: false })
    expect(parseNumericDraft('.')).toEqual({ valid: false })
    expect(parseNumericDraft('-')).toEqual({ valid: false })
  })

  it('accepts familiar pasted money values without rounding', () => {
    expect(parseMoneyDraft('$215,000')).toEqual({ valid: true, value: 215_000 })
    expect(parseMoneyDraft('  $ 215,000.75  ')).toEqual({ valid: true, value: 215_000.75 })
    expect(parseMoneyDraft('215 000')).toEqual({ valid: true, value: 215_000 })
  })

  it('accepts a pasted percent suffix and rejects ambiguous grouping', () => {
    expect(parsePercentDraft('11.5%')).toEqual({ valid: true, value: 11.5 })
    expect(parsePercentDraft(' 11.5 % ')).toEqual({ valid: true, value: 11.5 })
    expect(parseMoneyDraft('1,2')).toEqual({ valid: false })
    expect(parseMoneyDraft('$12%')).toEqual({ valid: false })
  })

  it('formats only the unfocused display representation', () => {
    expect(formatNumericDraft('215000')).toBe('215,000')
    expect(formatNumericDraft('11.56789', 6)).toBe('11.56789')
    expect(formatNumericDraft('.')).toBe('.')
    expect(formatNumericDraft('$215,000', 2, 'money')).toBe('215,000')
  })

  it('expresses domain decimal rates as editable percentage strings', () => {
    expect(editablePercent(0.115)).toBe('11.5')
    expect(editablePercent(-0.0025)).toBe('-0.25')
  })
})
