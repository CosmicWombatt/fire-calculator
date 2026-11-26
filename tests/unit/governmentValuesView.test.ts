import { describe, expect, it } from 'vitest'

import { calculateFirePlan } from '../../src/engine'
import { exampleInputs } from '../../src/features/calculator/exampleInputs'
import { buildGovernmentValuesView } from '../../src/features/calculator/governmentValuesView'

const asOfDate = '2026-08-01'
const projectionEndDate = '2082-04-01'

describe('government values view', () => {
  it('uses each projected value’s own provenance from the example calculation', () => {
    const result = calculateFirePlan(exampleInputs)
    const { families } = buildGovernmentValuesView(result.ruleSetSummary, result.asOfDate, result.projectionEndDate)

    expect(families.map(({ label }) => label)).toEqual(['Income tax', 'Medicare levy', 'Super rules', 'Age Pension'])
    expect(families.every(({ asOf }) => asOf.available)).toBe(true)
    expect(families[3]!.projectedValues).toContainEqual({
      label: 'Maximum Age Pension rate',
      method: 'Estimated using an approximation',
      from: '2027-03-20',
      proxy: 'your Inflation assumption',
      roundingMethod: 'unrounded',
    })
    const projectionEnd = result.ruleSetSummary.projectionEnd as Record<string, { values: Record<string, unknown> }>
    const rawKeys = Object.values(projectionEnd).flatMap(({ values }) => Object.keys(values))
    for (const { projectedValues } of families) {
      for (const { label } of projectedValues) expect(rawKeys).not.toContain(label)
    }
  }, 15_000)

  it('marks missing entries unavailable', () => {
    const { families } = buildGovernmentValuesView({
      projectionEnd: { pension: { status: 'missing', reason: 'gap_in_coverage' } },
    }, asOfDate, projectionEndDate)

    expect(families[3]).toEqual({
      label: 'Age Pension', asOf: { available: false }, projectionEnd: { available: false }, projectedValues: [],
    })
  })

  it('keeps source dates and lists only projected values in key order', () => {
    const metadata = { sourceName: 'Example source', effectiveFrom: '2026-07-01' }
    const { families } = buildGovernmentValuesView({
      asOf: { super: { status: 'resolved', metadata: { ...metadata, effectiveTo: '2027-06-30' } } },
      projectionEnd: {
        super: {
          status: 'resolved', metadata,
          values: {
            sgRate: { status: 'held', explicitHorizonEnd: '2027-06-30' },
            contributionsTaxRate: { status: 'explicit' },
            generalConcessionalCap: {
              status: 'indexed', explicitHorizonEnd: '2028-02-29', proxy: 'national_wage',
              roundingMethod: 'round down to $2,500 increments',
            },
            unmappedValue: { status: 'held', explicitHorizonEnd: '2026-12-31' },
            unrestrictedAccessAge: { status: 'held' },
          },
        },
      },
    }, asOfDate, projectionEndDate)

    const superRules = families[2]!
    expect(superRules.asOf).toEqual({ available: true, ...metadata, effectiveTo: '2027-06-30' })
    expect(superRules.projectionEnd).toEqual({ available: true, ...metadata, effectiveTo: null })
    expect(superRules.projectedValues).toEqual([
      { label: 'Super guarantee rate', method: 'Held at the current dollar value', from: '2027-07-01', proxy: null, roundingMethod: null },
      {
        label: 'General concessional contributions cap', method: 'Projected using the applicable indexation method',
        from: '2028-03-01', proxy: 'the national wage-growth assumption', roundingMethod: 'round down to $2,500 increments',
      },
      { label: 'Other government value', method: 'Held at the current dollar value', from: '2027-01-01', proxy: null, roundingMethod: null },
      { label: 'Unrestricted-access age', method: 'Held at the current dollar value', from: null, proxy: null, roundingMethod: null },
    ])
  })

  it('handles absent or malformed family entries', () => {
    const { families } = buildGovernmentValuesView({
      asOf: { tax: null },
      projectionEnd: { tax: { status: 'resolved', metadata: { sourceName: 'Example source', effectiveFrom: '2026-02-30' } } },
    }, asOfDate, projectionEndDate)

    expect(families[0]).toEqual({
      label: 'Income tax', asOf: { available: false }, projectionEnd: { available: false }, projectedValues: [],
    })
  })
})
