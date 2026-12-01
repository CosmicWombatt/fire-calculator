import { describe, expect, it } from 'vitest'
import { calculateFirePlan } from '../../src/engine'
import { exampleInputs } from '../../src/features/calculator/exampleInputs'
import { deriveReturnAssumptions } from '../../src/rules/returnAssumptions/derive'
import { currentReturnAssumptions, currentReturnFigures } from '../../src/rules/returnAssumptions'

describe('product return assumptions (MODEL §6 and §23.1)', () => {
  it('stores both share returns for each financial year from 1997 to 2026', () => {
    const { yearlyReturns } = currentReturnAssumptions
    expect(yearlyReturns).toHaveLength(30)
    expect(yearlyReturns.map(({ financialYearEnding }) => financialYearEnding)).toEqual(
      Array.from({ length: 30 }, (_, index) => 1997 + index),
    )
    // The CPI growth is annualised over the number of yearly returns, so its dates must span the same period.
    expect(currentReturnAssumptions.cpi.start.date).toBe('1996-06-30')
    expect(currentReturnAssumptions.cpi.end.date).toBe(currentReturnAssumptions.period.end)
    for (const { australianShares, internationalShares } of yearlyReturns) {
      expect(Number.isFinite(australianShares)).toBe(true)
      expect(Number.isFinite(internationalShares)).toBe(true)
    }
  })

  it('recomputes the annualised figures and the stored return defaults', () => {
    const figures = deriveReturnAssumptions(currentReturnAssumptions)
    expect(figures.australianSharesAnnualised).toBeCloseTo(0.090098941, 8)
    expect(figures.internationalSharesAnnualised).toBeCloseTo(0.085703200, 8)
    expect(figures.mixAnnualised).toBeCloseTo(0.089312145, 8)
    expect(figures.cpiAnnualised).toBeCloseTo(0.026773796, 8)
    expect(figures.realAnnualised).toBeCloseTo(0.060907620, 8)
    expect(figures.beforeRounding).toBeCloseTo(0.084430311, 8)
    expect(figures.roundedDefault).toBe(0.08)

    const { defaults } = currentReturnAssumptions
    expect(defaults.nonSuperNominalReturnAfterFeesBeforeTax).toBe(figures.roundedDefault)
    expect(defaults.superNominalReturnAfterFeesBeforeTax).toBe(figures.roundedDefault)
    expect(defaults.debtRecyclingExpectedReturn).toBe(figures.roundedDefault)
    expect(currentReturnFigures).toEqual(figures)
  })

  it('matches the figures quoted in MODEL and UI_DESIGN', () => {
    const percent = (rate: number, decimals: number) => (rate * 100).toFixed(decimals)
    const figures = currentReturnFigures
    expect(percent(figures.australianSharesAnnualised, 1)).toBe('9.0')
    expect(percent(figures.internationalSharesAnnualised, 1)).toBe('8.6')
    expect(percent(figures.cpiAnnualised, 1)).toBe('2.7')
    expect(percent(figures.realAnnualised, 1)).toBe('6.1')
    expect(percent(figures.beforeRounding, 1)).toBe('8.4')
    expect(percent(figures.mixAnnualised, 2)).toBe('8.93')
    expect(percent(figures.realAnnualised, 2)).toBe('6.09')
  })

  it('keeps the example rule summary limited to government rule families', () => {
    const { ruleSetSummary } = calculateFirePlan(exampleInputs)
    const governmentFamilies = ['tax', 'medicare', 'super', 'pension']
    expect(Object.keys(ruleSetSummary.asOf)).toEqual(governmentFamilies)
    expect(Object.keys(ruleSetSummary.projectionEnd)).toEqual(governmentFamilies)
    expect(Object.keys(ruleSetSummary.versionsUsed)).toEqual(governmentFamilies)
  }, 30_000)
})
