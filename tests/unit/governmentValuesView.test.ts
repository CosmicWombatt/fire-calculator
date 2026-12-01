import { beforeAll, describe, expect, it } from 'vitest'

import { calculateFirePlan } from '../../src/engine'
import { exampleInputs } from '../../src/features/calculator/exampleInputs'
import { buildGovernmentValuesView } from '../../src/features/calculator/governmentValuesView'

let result: ReturnType<typeof calculateFirePlan>

beforeAll(() => {
  result = calculateFirePlan(exampleInputs)
}, 15_000)

describe('government values view', () => {
  it('uses each projected value’s own provenance from the example calculation', () => {
    const { families } = buildGovernmentValuesView(result.ruleSetSummary)

    expect(families.map(({ label }) => label)).toEqual(['Income tax', 'Medicare levy', 'Super rules', 'Age Pension'])
    expect(families.every(({ asOfAvailable }) => asOfAvailable)).toBe(true)
    expect(families[3]!.projectedValues).toContain(
      'Maximum Age Pension rate: Estimated using an approximation from 20 Mar 2027, using your Inflation assumption. Rounding: unrounded.',
    )
    const rawKeys = Object.values(result.ruleSetSummary.projectionEnd).flatMap((resolution) => {
      expect.assert(resolution.status === 'resolved')
      return Object.keys(resolution.values)
    })
    for (const { projectedValues } of families) {
      for (const line of projectedValues) {
        for (const name of rawKeys) expect(line).not.toContain(name)
      }
    }
  })

  it('uses the as-of value and formats open-ended dates, a single month, fractional ages and unknown values', () => {
    const metadata = {
      sourceName: 'Example source', sourceUrl: 'https://example.com', effectiveFrom: '2026-07-01', retrievedAt: '2026-07-15',
    }
    const { families } = buildGovernmentValuesView({
      asOf: { super: { status: 'resolved', metadata, values: {
        unrestrictedAccessAge: { value: 60.5 },
        unknownThreshold: { value: 1234.567 },
      } } },
      versionsUsed: { super: [{
        ...metadata, firstMonth: '2026-08-01', lastMonth: '2026-08-01',
        values: { unrestrictedAccessAge: 65, unknownThreshold: 1234.567 },
      }] },
    })

    expect(families[0]?.versions).toEqual([{
      effectiveFrom: '2026-07-01',
      sourceName: 'Example source',
      sourceUrl: 'https://example.com',
      effectiveDates: 'From 1 Jul 2026',
      sourceChecked: 'Source checked 15 Jul 2026',
      usedMonths: 'Used in Aug 2026',
      isAsOf: true,
      values: [
        { label: 'Unrestricted-access age', text: '60 years and 6 months' },
        { label: 'Other government value', text: '1234.567' },
      ],
    }])
  })

  it('keeps all formatters available for every version used, in rule-file key order', () => {
    const { families } = buildGovernmentValuesView(result.ruleSetSummary)
    expect(result.asOfDate).toBe('2026-08-01')
    expect(result.projectionEndDate).toBe('2079-04-01')
    for (const [familyIndex, versions] of Object.values(result.ruleSetSummary.versionsUsed).entries()) {
      const displayedVersions = families[familyIndex]!.versions
      expect(displayedVersions).toHaveLength(versions.length)
      for (const [versionIndex, version] of versions.entries()) {
        const values = displayedVersions[versionIndex]!.values
        expect(values).toHaveLength(Object.keys(version.values).length)
        for (const { label } of values) expect(label).not.toBe('Other government value')
      }
    }
    expect(families[0]?.versions[0]?.values.map(({ label }) => label)).toEqual([
      'Resident income tax rates', 'Minimum tax rate on capital gains',
      'Low Income Tax Offset (LITO)', 'Working Australians Tax Offset (WATO)', 'Standard work-expense deduction',
    ])
  })

  it('shows one preservation age from the example rule', () => {
    const { families } = buildGovernmentValuesView(result.ruleSetSummary)
    const values = families.find(({ label }) => label === 'Super rules')?.versions[0]?.values
    expect(values?.filter(({ label }) => label === 'Preservation age')).toEqual([
      { label: 'Preservation age', text: '60' },
    ])
  })

  it.each([
    [[
      { bornFrom: '1960-07-01', preservationAge: 59 },
      { bornFrom: '1964-07-01', preservationAge: 61 },
      { bornFrom: '1963-07-01', preservationAge: 60 },
    ], '61'],
    [[{ bornFrom: 'invalid date', preservationAge: 60 }], 'Not available'],
    [[{ bornFrom: '1964-07-01', preservationAge: null }], 'Not available'],
    [null, 'Not available'],
  ])('formats preservation age from cohorts %j as %s', (cohorts, text) => {
    const metadata = {
      sourceName: 'Example source', sourceUrl: 'https://example.com', effectiveFrom: '2026-07-01', retrievedAt: '2026-07-15',
    }
    const { families } = buildGovernmentValuesView({
      asOf: { super: { status: 'resolved', metadata, values: { preservationAgeCohorts: { value: cohorts } } } },
      versionsUsed: { super: [{
        ...metadata, firstMonth: '2026-08-01', lastMonth: '2026-08-01', values: {},
      }] },
    })
    expect(families[0]?.versions[0]?.values).toEqual([{ label: 'Preservation age', text }])
  })

  it('marks missing entries unavailable', () => {
    const { families } = buildGovernmentValuesView({
      asOf: { pension: { status: 'missing' } },
      projectionEnd: { pension: { status: 'missing', reason: 'gap_in_coverage' } },
    })

    expect(families).toEqual([{
      label: 'Age Pension', asOfAvailable: false, versions: [], projectedValues: [],
    }])
  })

  it('lists only projected values in key order', () => {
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
    })

    const superRules = families[0]!
    expect(superRules.projectedValues).toEqual([
      'Super guarantee rate: Held at the current dollar value from 1 Jul 2027.',
      'General concessional contributions cap: Projected using the applicable indexation method from 1 Mar 2028, using the national wage-growth assumption. Rounding: round down to $2,500 increments.',
      'Other government value: Held at the current dollar value from 1 Jan 2027.',
      'Unrestricted-access age: Held at the current dollar value.',
    ])
  })

  it('handles absent or malformed family entries', () => {
    const { families } = buildGovernmentValuesView({
      asOf: { tax: null },
      projectionEnd: { tax: { status: 'resolved', metadata: { sourceName: 'Example source', effectiveFrom: '2026-02-30' } } },
    })

    expect(families[0]).toEqual({
      label: 'Income tax', asOfAvailable: false, versions: [], projectedValues: [],
    })
  })
})
