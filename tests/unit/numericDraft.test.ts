import { describe, expect, it } from 'vitest'

import { cleanNumericEditDraft, editableMoney, editableNumber, editablePercent, formatNumericDraft, parseMoneyDraft, parseNumericDraft, parsePercentDraft } from '../../src/features/calculator/numericDraft'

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
    expect(parseMoneyDraft('215000.10')).toEqual({ valid: true, value: 215_000.1 })
    expect(parseMoneyDraft('$215,000.10')).toEqual({ valid: true, value: 215_000.1 })
    expect(parseMoneyDraft('215000.101')).toEqual({ valid: false })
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

  it('rounds money presentation to whole dollars without changing parsed precision', () => {
    expect(formatNumericDraft('$928,804.1', 0, 'money')).toBe('928,804')
    expect(formatNumericDraft('$5,421.49', 0, 'money')).toBe('5,421')
    expect(formatNumericDraft('$5,421.50', 0, 'money')).toBe('5,422')
    expect(formatNumericDraft('3388.095661549686', 0, 'money')).toBe('3,388')
    expect(parseMoneyDraft('$5,421.50')).toEqual({ valid: true, value: 5_421.5 })
  })

  it('pads and rounds the display when a minimum of two decimal places is requested', () => {
    expect(formatNumericDraft('6.2', 2, 'percent', 2)).toBe('6.20')
    expect(formatNumericDraft('6', 2, 'percent', 2)).toBe('6.00')
    expect(formatNumericDraft('6.25', 2, 'percent', 2)).toBe('6.25')
    expect(formatNumericDraft('6.255', 2, 'percent', 2)).toBe('6.26')
    expect(formatNumericDraft('6.2')).toBe('6.2')
    expect(formatNumericDraft('6..2', 2, 'percent', 2)).toBe('6..2')
  })

  it('limits percentage presentation to two decimals without changing parsed precision', () => {
    expect(formatNumericDraft('5', 2, 'percent')).toBe('5')
    expect(formatNumericDraft('5.5', 2, 'percent')).toBe('5.5')
    expect(formatNumericDraft('5.43', 2, 'percent')).toBe('5.43')
    expect(formatNumericDraft('5.430000000000000604', 2, 'percent')).toBe('5.43')
    expect(parsePercentDraft('5.430000000000000604')).toEqual({
      valid: true,
      value: 5.430000000000000604,
    })
  })

  it('expresses domain decimal rates as editable percentage strings', () => {
    expect(editablePercent(0.115)).toBe('11.5')
    expect(editablePercent(-0.0025)).toBe('-0.25')
  })

  it('suppresses floating-point noise when entering percentage edit mode', () => {
    expect(cleanNumericEditDraft('5.740000001', 'percent')).toBe('5.74')
    expect(cleanNumericEditDraft('5.5', 'percent')).toBe('5.5')
    expect(cleanNumericEditDraft('5', 'percent')).toBe('5')
    expect(cleanNumericEditDraft('5.7425', 'percent')).toBe('5.7425')
    expect(cleanNumericEditDraft('11.499999999999998', 'percent')).toBe('11.5')
  })

  it('serializes money edits with semantic two-digit cents', () => {
    expect(cleanNumericEditDraft('928804', 'money')).toBe('928804')
    expect(cleanNumericEditDraft('928804.1', 'money')).toBe('928804.10')
    expect(cleanNumericEditDraft('928804.10', 'money')).toBe('928804.10')
    expect(cleanNumericEditDraft('928804.01', 'money')).toBe('928804.01')
    expect(cleanNumericEditDraft('928804.5', 'money')).toBe('928804.50')
    expect(cleanNumericEditDraft('928804.50', 'money')).toBe('928804.50')
    expect(cleanNumericEditDraft('928804.1000000001', 'money')).toBe('928804.10')
    expect(editableMoney(928804.1)).toBe('928804.10')
  })

  it('cleans plain-number serialization without adding meaningless decimals', () => {
    expect(cleanNumericEditDraft('95.00000000000001', 'plain')).toBe('95')
    expect(editableNumber(95.00000000000001)).toBe('95')
  })
})
