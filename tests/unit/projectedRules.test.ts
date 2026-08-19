import { describe, expect, it } from 'vitest'

import { createProjectedAustralianRuleRepository } from '../../src/rules/continuation'
import { residentIncomeTaxRules2027_28 } from '../../src/rules/tax/2027-28'
import { calculateResidentIncomeTax } from '../../src/tax/calculateIncomeTax'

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

    const beforeJuly = rules.resolveSuper('2027-06-30')
    const onJuly = rules.resolveSuper('2027-07-01')
    expect(beforeJuly.status).toBe('resolved')
    expect(onJuly.status).toBe('resolved')
    if (beforeJuly.status === 'resolved' && onJuly.status === 'resolved') {
      expect(onJuly.value.maximumContributionBase.value).not.toBe(beforeJuly.value.maximumContributionBase.value)
    }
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

  it('applies the approved per-parameter proxy and rounding methods', () => {
    const rules = createProjectedAustralianRuleRepository(0.03)
    const superResult = rules.resolveSuper('2027-07-01')
    expect(superResult.status).toBe('resolved')
    if (superResult.status === 'resolved') {
      expect(superResult.value.generalConcessionalCap.value).toBe(32_500)
      expect(superResult.value.maximumContributionBase.value).toBe(282_200)
      expect(superResult.value.generalTransferBalanceCap.value).toBe(2_100_000)
      expect(superResult.value.division296LargeBalanceThreshold.value).toBe(3_000_000)
      expect(superResult.appliedFuturePolicy).toBe('statutory_indexation')
    }

    const pensionResult = rules.resolvePension('2027-09-20')
    expect(pensionResult.status).toBe('resolved')
    if (pensionResult.status === 'resolved') {
      expect(pensionResult.value.deemingThresholds.value.single % 100).toBe(0)
      expect(pensionResult.value.incomeFreeAreasPerFortnight.value.single % 2).toBe(0)
      expect(pensionResult.value.assetThresholds.value.homeowner.single % 500).toBe(0)
      expect(pensionResult.value.maximumPensionPerFortnight.value.single).toBeGreaterThan(1_200.9)
    }
  })
})
