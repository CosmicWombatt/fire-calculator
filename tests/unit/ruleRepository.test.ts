import { describe, expect, it } from 'vitest'

import { createProjectedAustralianRuleRepository } from '../../src/rules/continuation'
import {
  australianRuleRepository,
  createRuleRepository,
  resolveVersionedValue,
  type VersionedRuleValue,
} from '../../src/rules/repository'

function version(
  value: string,
  effectiveFrom: string,
  effectiveTo: string,
  futurePolicy: VersionedRuleValue<string>['futurePolicy'] = 'hold_nominal',
): VersionedRuleValue<string> {
  return {
    value,
    metadata: {
      sourceName: `Test ${value}`,
      sourceUrl: 'https://example.test/rules',
      effectiveFrom,
      effectiveTo,
      retrievedAt: '2026-08-18',
    },
    futurePolicy,
  }
}

const firstVersion = version('first', '2025-07-01', '2026-06-30')
const secondVersion = version('second', '2026-07-01', '2027-06-30')

describe('resolveVersionedValue', () => {
  it('resolves a rule on its exact effective date', () => {
    const result = resolveVersionedValue(
      'tax',
      [firstVersion, secondVersion],
      '2026-07-01',
    )

    expect(result.status).toBe('resolved')
    if (result.status === 'resolved') {
      expect(result.value).toBe('second')
      expect(result.projectedBeyondKnownHorizon).toBe(false)
      expect(result.appliedFuturePolicy).toBeNull()
    }
  })

  it('returns missing coverage for the day before the first effective date', () => {
    expect(
      resolveVersionedValue('tax', [firstVersion], '2025-06-30'),
    ).toEqual({
      status: 'missing',
      ruleKind: 'tax',
      requestedDate: '2025-06-30',
      reason: 'before_known_horizon',
    })
  })

  it('transitions between explicit rule versions', () => {
    const repository = createRuleRepository({
      tax: [secondVersion, firstVersion],
      super: [] as VersionedRuleValue<number>[],
      pension: [] as VersionedRuleValue<boolean>[],
    })

    const beforeTransition = repository.resolveTax('2026-06-30')
    const afterTransition = repository.resolveTax('2026-07-01')

    expect(beforeTransition.status).toBe('resolved')
    expect(afterTransition.status).toBe('resolved')
    if (
      beforeTransition.status === 'resolved' &&
      afterTransition.status === 'resolved'
    ) {
      expect(beforeTransition.value).toBe('first')
      expect(afterTransition.value).toBe('second')
    }
  })

  it('holds the latest value nominally beyond the known horizon', () => {
    const result = resolveVersionedValue(
      'super',
      [firstVersion, secondVersion],
      '2030-01-01',
    )

    expect(result.status).toBe('resolved')
    if (result.status === 'resolved') {
      expect(result.value).toBe('second')
      expect(result.configuredFuturePolicy).toBe('hold_nominal')
      expect(result.appliedFuturePolicy).toBe('hold_nominal')
      expect(result.explicitKnownHorizonEnd).toBe('2027-06-30')
      expect(result.projectedBeyondKnownHorizon).toBe(true)
      expect(result.unsupportedStatutoryIndexation).toBe(false)
    }
  })

  it('begins nominal hold on the day immediately after the known horizon', () => {
    const result = resolveVersionedValue(
      'super',
      [firstVersion, secondVersion],
      '2027-07-01',
    )

    expect(result).toMatchObject({
      status: 'resolved',
      value: 'second',
      appliedFuturePolicy: 'hold_nominal',
      explicitKnownHorizonEnd: '2027-06-30',
      projectedBeyondKnownHorizon: true,
    })
  })

  it('marks unsupported statutory indexation while falling back to nominal hold', () => {
    const indexedVersion = version(
      'indexed',
      '2026-07-01',
      '2027-06-30',
      'statutory_indexation',
    )
    const result = resolveVersionedValue(
      'pension',
      [indexedVersion],
      '2028-01-01',
    )

    expect(result.status).toBe('resolved')
    if (result.status === 'resolved') {
      expect(result.value).toBe('indexed')
      expect(result.appliedFuturePolicy).toBe('hold_nominal')
      expect(result.projectedBeyondKnownHorizon).toBe(true)
      expect(result.unsupportedStatutoryIndexation).toBe(true)
    }
  })

  it('returns missing coverage for a gap between versions', () => {
    const laterVersion = version('later', '2027-07-01', '2028-06-30')

    expect(
      resolveVersionedValue(
        'tax',
        [firstVersion, laterVersion],
        '2027-01-01',
      ),
    ).toEqual({
      status: 'missing',
      ruleKind: 'tax',
      requestedDate: '2027-01-01',
      reason: 'gap_in_coverage',
    })
  })

  it('returns missing coverage when no versions exist', () => {
    expect(resolveVersionedValue('pension', [], '2026-07-01')).toEqual({
      status: 'missing',
      ruleKind: 'pension',
      requestedDate: '2026-07-01',
      reason: 'no_versions',
    })
  })
})

describe('australianRuleRepository', () => {
  it.each(['2026-07-01', '2027-07-01'])('resolves the held tax, Medicare and super values on %s', (date) => {
    const repository = createProjectedAustralianRuleRepository(0.025)
    const rule = (value: unknown, sourceName: string, sourceUrl: string, effectiveFrom = '2026-07-01') => ({
      value,
      metadata: { sourceName, sourceUrl, effectiveFrom, retrievedAt: '2026-11-24' },
      futurePolicy: 'hold_nominal',
    })
    const smsfTaxRule = (value: number) => rule(
      value,
      'Australian Taxation Office — How SMSFs are taxed (complying fund rate)',
      'https://www.ato.gov.au/individuals-and-families/super-for-individuals-and-families/self-managed-super-funds-smsf/smsf-administration-and-reporting/how-smsfs-are-taxed',
    )
    const superAccessRule = (value: unknown) => rule(
      value,
      'Australian Taxation Office — Super withdrawal options (preservation age)',
      'https://www.ato.gov.au/individuals-and-families/super-for-individuals-and-families/super/withdrawing-and-using-your-super/super-withdrawal-options',
    )

    expect(repository.resolveTax(date)).toMatchObject({
      status: 'resolved',
      value: {
        minimumCapitalGainsTaxRate: rule(
          0.3,
          'Treasury Laws Amendment (Tax Reform No. 1) Act 2026 — Schedule 1 Part 2 (minimum tax on capital gains)',
          'https://www.legislation.gov.au/C2026A00049/latest',
          '2027-07-01',
        ),
      },
    })
    expect(repository.resolveMedicare(date)).toMatchObject({
      status: 'resolved',
      value: {
        phaseInRate: rule(
          0.1,
          'Treasury Laws Amendment (Delivering an Efficient and Trusted Tax System) Act 2026 — Schedule 5',
          'https://www.legislation.gov.au/C2026A00058/latest',
        ),
      },
    })
    expect(repository.resolveSuper(date)).toMatchObject({
      status: 'resolved',
      value: {
        accumulationEarningsTaxRate: smsfTaxRule(0.15),
        accumulationCapitalGainsDragRate: smsfTaxRule(0.1),
        preservationAgeCohorts: superAccessRule([
          { bornFrom: '1964-07-01', preservationAge: 60 },
          { bornFrom: '1963-07-01', preservationAge: 59 },
          { bornFrom: '1962-07-01', preservationAge: 58 },
          { bornFrom: '1961-07-01', preservationAge: 57 },
          { bornFrom: '1960-07-01', preservationAge: 56 },
          { bornFrom: '0001-01-01', preservationAge: 55 },
        ]),
        unrestrictedAccessAge: superAccessRule(65),
      },
    })
  })

  it('resolves installed tax and super rules by transaction date', () => {
    expect(australianRuleRepository.resolveTax('2026-07-01').status).toBe(
      'resolved',
    )
    expect(australianRuleRepository.resolveSuper('2027-06-30').status).toBe(
      'resolved',
    )
  })

  it('resolves installed pension rules by transaction date', () => {
    const result = australianRuleRepository.resolvePension('2026-07-01')

    expect(result.status).toBe('resolved')
    if (result.status === 'resolved') {
      expect(result.value.agePensionAge.value).toBe(67)
      expect(result.value.deemingThresholds.value).toEqual({
        single: 66_800,
        coupleCombined: 110_600,
      })
    }
  })
})
