import { describe, expect, it } from 'vitest'

import { createProjectedAustralianRuleRepository, createProjectedRuleRepository, indexationRegistry } from '../../src/rules/continuation'
import { medicareRules2026_27 } from '../../src/rules/medicare/2026-27'
import { pensionRules2026_07 } from '../../src/rules/pension/2026-07'
import { pensionRules2026_09, pensionRules2026_09Metadata } from '../../src/rules/pension/2026-09'
import type { RuleIndexation, SuperRuleSet, VersionedRuleValue } from '../../src/rules/repository'
import { superRules2026_27 } from '../../src/rules/super/2026-27'
import { residentIncomeTaxRules2026_27 } from '../../src/rules/tax/2026-27'
import { residentIncomeTaxRules2027_28 } from '../../src/rules/tax/2027-28'
import { calculateResidentIncomeTax } from '../../src/tax/calculateIncomeTax'
import { ruleRepositoryForTest } from '../helpers/ruleRepositoryForTest'

function superVersion(value: SuperRuleSet): VersionedRuleValue<SuperRuleSet> {
  return { value, metadata: value.sgRate.metadata, futurePolicy: 'hold_nominal' }
}

function laterSuperVersion(): SuperRuleSet {
  const rules: SuperRuleSet = structuredClone(superRules2026_27)
  for (const rule of Object.values<VersionedRuleValue<unknown>>({ ...rules })) {
    rule.metadata.effectiveFrom = '2027-07-01'
    rule.metadata.effectiveTo = '2028-06-30'
  }
  rules.generalConcessionalCap.value = 40_000
  rules.maximumContributionBase.value = 333_330
  rules.generalTransferBalanceCap.value = 2_500_000
  rules.division296LargeBalanceThreshold.value = 3_600_000
  return rules
}

function indexedSuperAmounts(value: SuperRuleSet) {
  return [
    value.generalConcessionalCap.value,
    value.maximumContributionBase.value,
    value.generalTransferBalanceCap.value,
    value.division296LargeBalanceThreshold.value,
  ]
}

const indexedSuperNames = [
  'generalConcessionalCap', 'maximumContributionBase',
  'generalTransferBalanceCap', 'division296LargeBalanceThreshold',
] as const

describe('approved rule continuation', () => {
  it('reuses complete resolutions only for the same family and exact date', () => {
    const rules = createProjectedAustralianRuleRepository(0.03)
    expect(rules.resolveTax('2027-07-01')).toBe(rules.resolveTax('2027-07-01'))
    expect(rules.resolveMedicare('2027-07-01')).toBe(rules.resolveMedicare('2027-07-01'))
    expect(rules.resolveSuper('2030-07-01')).toBe(rules.resolveSuper('2030-07-01'))
    expect(rules.resolvePension('2030-09-20')).toBe(rules.resolvePension('2030-09-20'))
  })

  it('keeps exact dates distinct across statutory boundaries', () => {
    const rules = createProjectedAustralianRuleRepository(0.03)
    expect(rules.resolveSuper('2027-06-30')).not.toBe(rules.resolveSuper('2027-07-01'))
    expect(rules.resolvePension('2027-03-19')).not.toBe(rules.resolvePension('2027-03-20'))
    expect(rules.resolvePension('2027-09-19')).not.toBe(rules.resolvePension('2027-09-20'))
  })

  it('does not share cached projections between inflation assumptions', () => {
    const lowInflation = createProjectedAustralianRuleRepository(0.02)
    const highInflation = createProjectedAustralianRuleRepository(0.04)
    const low = lowInflation.resolvePension('2035-09-20')
    const high = highInflation.resolvePension('2035-09-20')
    expect(low).not.toBe(high)
    expect(low.status).toBe('resolved')
    expect(high.status).toBe('resolved')
    if (low.status === 'resolved' && high.status === 'resolved') {
      expect(high.value.maximumPensionPerFortnight.value.single).toBeGreaterThan(low.value.maximumPensionPerFortnight.value.single)
    }
  })

  it('uses the legislated 2027-28 rate and Working Australians Tax Offset', () => {
    const result = calculateResidentIncomeTax(40_000, residentIncomeTaxRules2027_28, {
      netLabourIncome: 40_000,
    })
    expect(result.grossIncomeTax).toBeCloseTo(3_052, 10)
    expect(result.lowIncomeTaxOffset).toBe(575)
    expect(result.workingAustraliansTaxOffset).toBe(250)
    expect(result.totalTax).toBeCloseTo(2_227, 10)
  })

  it('holds tax nominal after the legislated schedule and labels the projection', () => {
    const result = createProjectedAustralianRuleRepository(0.03).resolveTax('2029-07-01')
    expect(result.status).toBe('resolved')
    if (result.status === 'resolved') {
      expect(result.projectedBeyondKnownHorizon).toBe(true)
      expect(result.appliedFuturePolicy).toBe('hold_nominal')
      expect(result.value.residentRates.value[1]!.marginalRate).toBe(0.14)
    }
  })

  it('resolves members from their own horizon inside and beyond the selected tax version', () => {
    const tax = {
      ...residentIncomeTaxRules2027_28,
      lowIncomeTaxOffset: residentIncomeTaxRules2026_27.lowIncomeTaxOffset,
    }
    const rules = createProjectedRuleRepository(ruleRepositoryForTest({
      tax: [{ value: tax, metadata: tax.residentRates.metadata, futurePolicy: 'hold_nominal' }],
    }), 0.03)
    expect(rules.resolveTax('2027-07-01')).toMatchObject({
      status: 'resolved',
      explicitKnownHorizonEnd: '2028-06-30',
      projectedBeyondKnownHorizon: true,
      appliedFuturePolicy: 'hold_nominal',
      values: {
        lowIncomeTaxOffset: { status: 'held', explicitHorizonEnd: '2027-06-30' },
        residentRates: { status: 'explicit', explicitHorizonEnd: '2028-06-30' },
        minimumCapitalGainsTaxRate: { status: 'explicit', appliedFuturePolicy: null },
      },
    })
    expect(rules.resolveTax('2029-07-01')).toMatchObject({
      values: {
        residentRates: { status: 'held' },
        minimumCapitalGainsTaxRate: { status: 'explicit' },
      },
    })
    expect(rules.resolveMedicare('2027-07-01')).toMatchObject({
      values: { individualThreshold: { status: 'held', proxy: null } },
    })
    expect(rules.resolveTax('2027-06-30')).toEqual({
      status: 'missing', ruleKind: 'tax', requestedDate: '2027-06-30', reason: 'before_known_horizon',
    })
  })

  it('compounds from the latest explicit super version after its own horizon', () => {
    const later = laterSuperVersion()
    const rules = createProjectedRuleRepository(ruleRepositoryForTest({
      super: [superVersion(superRules2026_27), superVersion(later)],
    }), 0.03)

    const cases = [
      ['2028-06-30', 'explicit', 0, [40_000, 333_330, 2_500_000, 3_600_000]],
      ['2028-07-01', 'indexed', 1, [40_000, 333_330, 2_500_000, 3_600_000]],
      ['2029-07-01', 'indexed', 2, [42_500, 354_160, 2_600_000, 3_750_000]],
    ] as const
    for (const [date, status, adjustmentsApplied, amounts] of cases) {
      const result = rules.resolveSuper(date)
      if (result.status === 'missing') throw new Error('super rules unavailable')
      expect(indexedSuperAmounts(result.value)).toEqual(amounts)
      for (const name of indexedSuperNames) {
        expect(result.values[name]).toMatchObject({
          status, adjustmentsApplied, explicitHorizonEnd: '2028-06-30',
        })
        expect(result.value[name].metadata).toBe(later[name].metadata)
      }
    }
  })

  it('uses the statutory base when present and the explicit value otherwise', () => {
    const builtIn = superRules2026_27
    const superRules = {
      ...builtIn,
      generalConcessionalCap: { ...builtIn.generalConcessionalCap, value: 34_000 },
      generalTransferBalanceCap: {
        ...builtIn.generalTransferBalanceCap,
        indexation: { ...builtIn.generalTransferBalanceCap.indexation, unroundedIndexedValue: 2_190_000 },
      },
    }
    const result = createProjectedRuleRepository(ruleRepositoryForTest({
      super: [superVersion(superRules)],
    }), 0.03).resolveSuper('2027-07-01')
    if (result.status === 'missing') throw new Error('super rules unavailable')
    expect(indexedSuperAmounts(result.value)).toEqual([35_000, 291_660, 2_200_000, 3_000_000])
  })

  it('counts only July adjustments strictly after the member horizon', () => {
    const rules = createProjectedRuleRepository(ruleRepositoryForTest({
      super: [superVersion({
        ...superRules2026_27,
        generalConcessionalCap: {
          ...superRules2026_27.generalConcessionalCap,
          metadata: { ...superRules2026_27.generalConcessionalCap.metadata, effectiveTo: '2027-07-01' },
        },
      })],
    }), 0.1)
    for (const [date, status, adjustmentsApplied, amount] of [
      ['2027-07-01', 'explicit', 0, 32_500],
      ['2027-07-02', 'indexed', 0, 32_500],
      ['2028-07-01', 'indexed', 1, 35_000],
    ] as const) {
      expect(rules.resolveSuper(date)).toMatchObject({
        value: { generalConcessionalCap: { value: amount } },
        values: { generalConcessionalCap: { status, adjustmentsApplied } },
      })
    }
  })

  it('uses the SG rate and cap resolved for the same date without losing an exact MCB increment', () => {
    const later = laterSuperVersion()
    const { maximumContributionBase, ...otherMembers } = later
    const rules = createProjectedRuleRepository(ruleRepositoryForTest({
      super: [superVersion(superRules2026_27), {
        ...superVersion(later),
        value: {
          maximumContributionBase,
          ...otherMembers,
          sgRate: { ...later.sgRate, value: 0.07, metadata: { ...later.sgRate.metadata, effectiveTo: undefined } },
          generalConcessionalCap: { ...later.generalConcessionalCap, value: 35_000 },
        },
      }],
    }), 0.03)
    expect(rules.resolveSuper('2028-07-01')).toMatchObject({
      value: { maximumContributionBase: { value: 500_000 } },
      values: { sgRate: { status: 'explicit' }, maximumContributionBase: { status: 'indexed' } },
    })
  })

  it.each([
    undefined,
    { basis: 'cpi', statutoryMethod: 'unimplemented method' },
  ] satisfies Array<RuleIndexation | undefined>)('holds a statutory member without a registered method (%j)', (indexation) => {
    const superRules: SuperRuleSet = {
      ...superRules2026_27,
      division293Threshold: {
        ...superRules2026_27.division293Threshold,
        futurePolicy: 'statutory_indexation',
        indexation,
      },
    }
    const result = createProjectedRuleRepository(ruleRepositoryForTest({
      super: [superVersion(superRules)],
    }), 0.03).resolveSuper('2027-07-01')
    expect(result).toMatchObject({
      value: { division293Threshold: { value: 250_000 } },
      unsupportedStatutoryIndexation: true,
      appliedFuturePolicy: 'statutory_indexation',
      values: {
        division293Threshold: {
          status: 'held', unsupported: true, proxy: null, adjustmentsApplied: 0,
          configuredFuturePolicy: 'statutory_indexation', appliedFuturePolicy: 'hold_nominal',
        },
      },
    })
  })

  it('holds a registered member when its statutory indexation description is missing', () => {
    const superRules: SuperRuleSet = {
      ...superRules2026_27,
      generalTransferBalanceCap: {
        ...superRules2026_27.generalTransferBalanceCap,
        futurePolicy: 'statutory_indexation',
        indexation: undefined,
      },
    }
    const rules = createProjectedRuleRepository(ruleRepositoryForTest({
      super: [superVersion(superRules)],
    }), 0.1)
    expect(rules.resolveSuper('2027-07-01')).toMatchObject({
      value: { generalTransferBalanceCap: { value: 2_100_000 } },
      values: { generalTransferBalanceCap: { status: 'held', unsupported: true } },
    })
  })

  it('registers matching bases and July boundaries for built-in statutory members', () => {
    const families = [
      [residentIncomeTaxRules2026_27, indexationRegistry.tax],
      [residentIncomeTaxRules2027_28, indexationRegistry.tax],
      [medicareRules2026_27, indexationRegistry.medicare],
      [superRules2026_27, indexationRegistry.super],
      [pensionRules2026_07, indexationRegistry.pension],
    ] as const
    for (const [rules, registry] of families) {
      const methods: Record<string, { basis: RuleIndexation['basis'] }> = registry
      for (const [name, member] of Object.entries<VersionedRuleValue<unknown>>(rules)) {
        if (member.futurePolicy !== 'statutory_indexation') continue
        expect(member.indexation).toBeDefined()
        expect(methods[name]?.basis).toBe(member.indexation!.basis)
        expect(member.metadata.effectiveTo).toMatch(/-06-30$/)
      }
    }
  })

  it('rounds projected pension thresholds to the Social Security Act s1191 rounding bases', () => {
    const pensionResult = createProjectedAustralianRuleRepository(0.03).resolvePension('2027-09-20')
    expect(pensionResult.status).toBe('resolved')
    if (pensionResult.status === 'resolved') {
      expect(pensionResult.value.deemingThresholds.value.single % 200).toBe(0)
      expect(pensionResult.value.incomeFreeAreasPerFortnight.value.single % 2).toBe(0)
      expect(pensionResult.value.assetThresholds.value.homeowner.single % 250).toBe(0)
      expect(pensionResult.value.maximumPensionPerFortnight.value.single).toBeGreaterThan(1_200.9)
    }
  })

  it('keeps the September pension thresholds and maximum rates under negative inflation', () => {
    const result = createProjectedAustralianRuleRepository(-0.02).resolvePension('2030-07-01')
    expect(result).toMatchObject({
      value: {
        deemingThresholds: { value: { single: 66_800, coupleCombined: 110_600 } },
        incomeFreeAreasPerFortnight: { value: { single: 226, coupleCombined: 396 } },
        assetThresholds: { value: {
          homeowner: { single: 333_000, coupleCombined: 499_000 },
          nonHomeowner: { single: 600_000, coupleCombined: 766_000 },
        } },
        maximumPensionPerFortnight: { value: { single: 1_237.70, coupleEach: 933 } },
      },
      values: {
        deemingThresholds: { status: 'indexed', adjustmentsApplied: 4 },
        incomeFreeAreasPerFortnight: { status: 'indexed', adjustmentsApplied: 4 },
        assetThresholds: { status: 'indexed', adjustmentsApplied: 4 },
        maximumPensionPerFortnight: { status: 'approximated', adjustmentsApplied: 7 },
      },
    })
  })

  it('registers the September pension indexation methods with their member horizons', () => {
    const indexedHorizons = {
      deemingThresholds: '2027-06-30',
      incomeFreeAreasPerFortnight: '2027-06-30',
      assetThresholds: '2027-06-30',
      maximumPensionPerFortnight: '2027-03-19',
    } as const
    for (const name of Object.keys(indexedHorizons) as (keyof typeof indexedHorizons)[]) {
      const member = pensionRules2026_09[name]
      expect(member.futurePolicy).toBe('statutory_indexation')
      expect(member.indexation.basis).toBe(indexationRegistry.pension[name]?.basis)
      expect(member.metadata.effectiveTo).toBe(indexedHorizons[name])
    }
    for (const member of Object.values(pensionRules2026_09)) {
      expect(member.metadata.retrievedAt).toBe('2026-11-24')
    }
  })

  it('starts the maximum-rate projection after the later explicit rate horizon', () => {
    const september = pensionRules2026_09
    const later = {
      ...september,
      maximumPensionPerFortnight: {
        ...september.maximumPensionPerFortnight,
        value: { single: 1_300, coupleEach: 980 },
        metadata: {
          ...september.maximumPensionPerFortnight.metadata,
          effectiveFrom: '2027-03-20',
          effectiveTo: '2027-09-19',
        },
      },
    } as const
    const rules = createProjectedRuleRepository(ruleRepositoryForTest({
      pension: [
        { value: pensionRules2026_07, metadata: pensionRules2026_07.deemingThresholds.metadata, futurePolicy: 'hold_nominal' },
        { value: september, metadata: { ...pensionRules2026_09Metadata, effectiveTo: '2027-03-19' }, futurePolicy: 'hold_nominal' },
        { value: later, metadata: { ...pensionRules2026_09Metadata, effectiveFrom: '2027-03-20' }, futurePolicy: 'hold_nominal' },
      ],
    }), 0.03)

    for (const [date, status, adjustmentsApplied, single, coupleEach] of [
      ['2027-03-20', 'explicit', 0, 1_300, 980],
      ['2027-09-19', 'explicit', 0, 1_300, 980],
      ['2027-09-20', 'approximated', 1, 1_319.355903, 994.591373],
      ['2028-03-20', 'approximated', 2, 1_339, 1_009.40],
    ] as const) {
      const result = rules.resolvePension(date)
      if (result.status === 'missing') throw new Error('pension rules unavailable')
      expect(result.value.maximumPensionPerFortnight.value.single).toBeCloseTo(single, 6)
      expect(result.value.maximumPensionPerFortnight.value.coupleEach).toBeCloseTo(coupleEach, 6)
      expect(result.values.maximumPensionPerFortnight).toMatchObject({
        status, adjustmentsApplied, explicitHorizonEnd: '2027-09-19',
      })
      expect(result.values.maximumPensionPerFortnight?.metadata).toBe(later.maximumPensionPerFortnight.metadata)
    }
  })
})

describe('2027–28 tax rule sources (MODEL §28, defect 88)', () => {
  it('cites each value to its own source', () => {
    expect(residentIncomeTaxRules2027_28.residentRates.metadata.sourceUrl).toBe('https://www.legislation.gov.au/C2025A00028/latest')
    expect(residentIncomeTaxRules2027_28.lowIncomeTaxOffset.metadata.sourceUrl).toContain('ato.gov.au')
    expect(residentIncomeTaxRules2027_28.lowIncomeTaxOffset.metadata.effectiveFrom).toBe('2027-07-01')
    expect(residentIncomeTaxRules2027_28.workingAustraliansTaxOffset.metadata.sourceUrl).toBe('https://www.legislation.gov.au/C2026A00049/latest')
    expect(residentIncomeTaxRules2027_28.standardWorkExpenseDeduction.metadata.sourceUrl).toBe('https://www.legislation.gov.au/C2026A00049/latest')
  })
})
