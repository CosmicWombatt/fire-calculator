import { describe, expect, it } from 'vitest'

import { createProjectedAustralianRuleRepository, deriveMaximumContributionBase } from '../../src/rules/continuation'
import type { ISODate } from '../../src/types/inputs'

const indexedSuperNames = [
  'generalConcessionalCap', 'maximumContributionBase',
  'generalTransferBalanceCap', 'division296LargeBalanceThreshold',
] as const

function resolveSuper(date: ISODate, inflation = 0.03) {
  const result = createProjectedAustralianRuleRepository(inflation).resolveSuper(date)
  if (result.status === 'missing') throw new Error('super rules unavailable')
  return result
}

describe('super continuation boundaries', () => {
  it.each([
    ['2027-06-30', 0, [32_500, 270_830, 2_100_000, 3_000_000]],
    ['2027-07-01', 1, [32_500, 270_830, 2_100_000, 3_000_000]],
    ['2028-06-30', 1, [32_500, 270_830, 2_100_000, 3_000_000]],
    ['2028-07-01', 2, [35_000, 291_660, 2_200_000, 3_150_000]],
    ['2036-07-01', 10, [47_500, 395_830, 2_800_000, 3_900_000]],
  ] as const)('resolves %s after %i July adjustments', (date, adjustmentsApplied, amounts) => {
    const result = resolveSuper(date)
    expect(indexedSuperNames.map((name) => result.value[name].value)).toEqual(amounts)
    for (const name of indexedSuperNames) {
      expect(result.values[name]).toMatchObject({
        status: adjustmentsApplied === 0 ? 'explicit' : 'indexed',
        adjustmentsApplied,
      })
    }
    expect(result.projectedBeyondKnownHorizon).toBe(adjustmentsApplied > 0)
    expect(result.appliedFuturePolicy).toBe(adjustmentsApplied === 0 ? null : 'statutory_indexation')
    expect(result.unsupportedStatutoryIndexation).toBe(false)
    if (adjustmentsApplied === 0) {
      expect(Object.values(result.values).map(({ status }) => status)).toEqual(
        Object.keys(result.value).map(() => 'explicit'),
      )
    }
  })

  it('holds non-indexed super members after their horizon', () => {
    const { value, values } = resolveSuper('2027-07-01')
    expect(value.division293Threshold.value).toBe(250_000)
    expect(value.sgRate.value).toBe(0.12)
    expect(value.contributionsTaxRate.value).toBe(0.15)
    for (const name of ['division293Threshold', 'sgRate', 'contributionsTaxRate']) {
      expect(values[name]).toMatchObject({
        status: 'held', appliedFuturePolicy: 'hold_nominal', adjustmentsApplied: 0, proxy: null, unsupported: false,
      })
    }
    expect(values.sgRate?.configuredFuturePolicy).toBe('legislated_schedule')
  })

  it('steps up the TBC, concessional cap and derived MCB at 10% inflation', () => {
    expect(resolveSuper('2027-06-30', 0.1).value.maximumContributionBase.value).toBe(270_830)
    const { value, values } = resolveSuper('2027-07-01', 0.1)
    expect(value.generalTransferBalanceCap.value).toBe(2_300_000)
    expect(value.generalConcessionalCap.value).toBe(35_000)
    expect(value.maximumContributionBase.value).toBe(291_660)
    expect(values.maximumContributionBase?.status).toBe('indexed')
  })

  it.each([-0.02, 0])('keeps the indexed amounts at their explicit level at %f inflation', (inflation) => {
    const { value, values } = resolveSuper('2030-07-01', inflation)
    const amounts = indexedSuperNames.map((name) => value[name].value)
    expect(amounts).toEqual([32_500, 270_830, 2_100_000, 3_000_000])
    if (inflation < 0) {
      const amountsWithoutFloor = [30_000, 250_000, 1_900_000, 2_700_000]
      amounts.forEach((amount, index) => expect(amount).not.toBe(amountsWithoutFloor[index]))
    }
    for (const name of indexedSuperNames) {
      expect(values[name]).toMatchObject({ status: 'indexed', adjustmentsApplied: 4 })
    }
  })
})

describe('maximum contribution base derivation (MODEL §9.5)', () => {
  it.each([
    [32_500, 0.12, 270_830],
    [35_000, 0.12, 291_660],
    [87_500, 0.14, 625_000],
    [175_000, 0.14, 1_250_000],
    [157_500, 0.14, 1_125_000],
    [82_500, 0.1375, 600_000],
  ])('cap %d at SG %d gives %d', (cap, sgRate, expected) => {
    expect(deriveMaximumContributionBase(cap, sgRate)).toBe(expected)
  })
})

