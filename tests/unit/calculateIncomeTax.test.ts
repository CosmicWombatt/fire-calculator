import { describe, expect, it } from 'vitest'

import { residentIncomeTaxRules2026_27 } from '../../src/rules/tax/2026-27'
import { calculateResidentIncomeTax } from '../../src/tax/calculateIncomeTax'

describe('calculateResidentIncomeTax', () => {
  it('calculates gross resident tax entirely from the supplied rules', () => {
    const result = calculateResidentIncomeTax(
      100_000,
      residentIncomeTaxRules2026_27,
    )

    // $4,020 + 30% of ($100,000 - $45,000) = $20,520.
    expect(result.grossIncomeTax).toBe(20_520)
  })

  it('clamps negative taxable income to zero', () => {
    expect(
      calculateResidentIncomeTax(-10_000, residentIncomeTaxRules2026_27),
    ).toEqual({
      taxableIncome: 0,
      effectiveAnnualTaxDeductions: 0,
      grossIncomeTax: 0,
      lowIncomeTaxOffset: 0,
      workingAustraliansTaxOffset: 0,
      incomeTaxAfterOffsets: 0,
      medicareLevy: 0,
      totalTax: 0,
    })
  })

  it('calculates the low-income offset from the supplied rules', () => {
    const result = calculateResidentIncomeTax(
      40_000,
      residentIncomeTaxRules2026_27,
    )

    expect(result.lowIncomeTaxOffset).toBe(575)
    expect(result.incomeTaxAfterOffsets).toBe(2_695)
    expect(result.medicareLevy).toBe(0)
    expect(result.totalTax).toBe(2_695)
  })

  it.each([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])(
    'rejects non-finite taxable income %s',
    (taxableIncome) => {
      expect(() =>
        calculateResidentIncomeTax(
          taxableIncome,
          residentIncomeTaxRules2026_27,
        ),
      ).toThrow(RangeError)
    },
  )
})
