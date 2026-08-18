import { describe, expect, it } from 'vitest'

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
