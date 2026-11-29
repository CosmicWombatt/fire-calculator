import { beforeAll, describe, expect, it } from 'vitest'
import { calculateFirePlan, type FireResult } from '../../src/engine'
import { exampleInputs } from '../../src/features/calculator/exampleInputs'
import {
  debtRecyclingInputFromDraft,
  defaultDebtRecyclingDraft,
} from '../../src/features/debt-recycling/debtRecyclingDraft'
import { addCalendarMonths, firstDayOfMonth, lastDayOfMonth } from '../../src/model/dates'
import { calculateDebtRecyclingScenarioMatrix } from '../../src/model/debtRecyclingScenarioMatrix'
import { createProjectedAustralianRuleRepository } from '../../src/rules/continuation'
import { medicareRules2026_27 } from '../../src/rules/medicare/2026-27'
import { pensionRules2026_07 } from '../../src/rules/pension/2026-07'
import { pensionRules2026_09, pensionRules2026_09Metadata } from '../../src/rules/pension/2026-09'
import type { RuleMetadata } from '../../src/rules/repository'
import { buildVersionsUsed } from '../../src/rules/ruleSetSummary'
import { superRules2026_27 } from '../../src/rules/super/2026-27'
import { residentIncomeTaxRules2026_27 } from '../../src/rules/tax/2026-27'
import { residentIncomeTaxRules2027_28 } from '../../src/rules/tax/2027-28'

const asOfDate = '2026-08-01'

function version(
  metadata: RuleMetadata,
  rules: Record<string, { value: unknown }>,
  firstMonth: string,
  lastMonth: string,
) {
  return {
    ...metadata,
    firstMonth,
    lastMonth,
    values: Object.fromEntries(Object.entries(rules).map(([name, { value }]) => [name, value])),
  }
}

function taxVersions(last: string) {
  return [
    version(residentIncomeTaxRules2026_27.residentRates.metadata, residentIncomeTaxRules2026_27, asOfDate, '2027-06-01'),
    version(residentIncomeTaxRules2027_28.residentRates.metadata, residentIncomeTaxRules2027_28, '2027-07-01', last),
  ]
}

function medicareVersions(last: string) {
  return [version(medicareRules2026_27.levyRate.metadata, medicareRules2026_27, asOfDate, last)]
}

describe('FIRE rule summary (MODEL §18)', () => {
  let result: FireResult
  beforeAll(() => {
    result = calculateFirePlan(exampleInputs)
  }, 30_000)

  it('lists each family version with its source, month range and stored values', () => {
    const last = result.projection.at(-1)!.date
    const { versionsUsed } = result.ruleSetSummary

    expect(versionsUsed).toEqual({
      tax: taxVersions(last),
      medicare: medicareVersions(last),
      super: [version(superRules2026_27.sgRate.metadata, superRules2026_27, asOfDate, last)],
      pension: [
        version(pensionRules2026_07.deemingThresholds.metadata, pensionRules2026_07, asOfDate, '2026-09-01'),
        version(pensionRules2026_09Metadata, pensionRules2026_09, '2026-10-01', last),
      ],
    })
    for (const versions of Object.values(versionsUsed)) {
      let nextMonth = result.projection[0]!.date
      let previousEffectiveFrom = ''
      for (const used of versions) {
        expect(used.effectiveFrom > previousEffectiveFrom).toBe(true)
        expect(used.firstMonth).toBe(nextMonth)
        expect(used.lastMonth >= used.firstMonth).toBe(true)
        nextMonth = addCalendarMonths(used.lastMonth, 1)
        previousEffectiveFrom = used.effectiveFrom
      }
      expect(nextMonth).toBe(addCalendarMonths(last, 1))
    }
  })

  it('includes resolved as-of values and omits projection origins for explicit values', () => {
    const { tax, pension, super: superRules } = result.ruleSetSummary.asOf
    expect.assert(tax.status === 'resolved' && pension.status === 'resolved' && superRules.status === 'resolved')
    expect(tax.values.residentRates!.value).toStrictEqual(residentIncomeTaxRules2026_27.residentRates.value)
    expect(pension.values.maximumPensionPerFortnight!.value).toEqual(pensionRules2026_07.maximumPensionPerFortnight.value)
    expect(superRules.values.sgRate!.value).toBe(superRules2026_27.sgRate.value)
    for (const resolution of Object.values(result.ruleSetSummary.asOf)) {
      expect.assert(resolution.status === 'resolved')
      for (const value of Object.values(resolution.values)) {
        if (value.status === 'explicit') expect(value).not.toHaveProperty('projectedFromEffectiveFrom')
      }
    }
  })

  it('includes resolved projection-end values and the origin of each projected value', () => {
    const { projectionEnd } = result.ruleSetSummary
    expect.assert(projectionEnd.tax.status === 'resolved')
    expect(projectionEnd.tax.values.residentRates!.value).toEqual(residentIncomeTaxRules2027_28.residentRates.value)
    // MODEL §18: the version a value is projected from is the family version resolved.
    const projectedValues = Object.values(projectionEnd).flatMap((resolution) => {
      expect.assert(resolution.status === 'resolved')
      return Object.values(resolution.values)
        .filter((value) => value.status !== 'explicit')
        .map((value) => ({ value, familyEffectiveFrom: resolution.metadata.effectiveFrom }))
    })
    expect(projectedValues.length).toBeGreaterThan(0)
    for (const { value, familyEffectiveFrom } of projectedValues) expect(value.projectedFromEffectiveFrom).toBe(familyEffectiveFrom)
    expect.assert(projectionEnd.pension.status === 'resolved')
    expect(projectionEnd.pension.values.deemingThresholds!.status).not.toBe('explicit')
    expect(projectionEnd.pension.values.deemingThresholds!.projectedFromEffectiveFrom).toBe(pensionRules2026_09Metadata.effectiveFrom)
  })

  it('lists all four families through the last projection month when there is no FIRE date', () => {
    const noFire = calculateFirePlan({
      ...exampleInputs,
      nonSuper: { ...exampleInputs.nonSuper, balance: 0 },
      people: exampleInputs.people.map((person) => ({
        ...person,
        annualSalaryExcludingSuper: 0,
        annualSalarySacrifice: 0,
        superBalance: 0,
      })),
    })
    const last = noFire.projection.at(-1)!.date

    expect(noFire.fireDate).toBeNull()
    expect(Object.keys(noFire.ruleSetSummary.versionsUsed)).toEqual(['tax', 'medicare', 'super', 'pension'])
    for (const versions of Object.values(noFire.ruleSetSummary.versionsUsed)) {
      expect(versions.at(-1)?.lastMonth).toBe(last)
    }
  }, 30_000)

  it('lists stored values even when the first reported month uses indexed amounts', () => {
    const month = '2028-07-01'
    const { resolvePension } = createProjectedAustralianRuleRepository(exampleInputs.assumptions.inflation)
    const resolved = resolvePension(month)
    expect.assert(resolved.status === 'resolved')
    expect(resolved.value.maximumPensionPerFortnight.value).not.toEqual(pensionRules2026_09.maximumPensionPerFortnight.value)

    expect(buildVersionsUsed([{ month, resolveAt: month }], resolvePension)).toEqual([
      version(pensionRules2026_09Metadata, pensionRules2026_09, month, month),
    ])
  })
})

describe('Debt Recycling matrix rule summary (DEBT_RECYCLING §21.3)', () => {
  it('lists tax and Medicare only, including rules for the comparison month', () => {
    const submission = debtRecyclingInputFromDraft(defaultDebtRecyclingDraft, asOfDate)
    expect.assert(submission.valid)
    const result = calculateDebtRecyclingScenarioMatrix(submission.input)
    const endMonth = firstDayOfMonth(result.comparisonDate)
    const summary = result.ruleSetSummary

    expect(Object.keys(summary).sort()).toEqual(['asOf', 'projectionEnd', 'versionsUsed'])
    for (const section of Object.values(summary)) {
      expect(Object.keys(section).sort()).toEqual(['medicare', 'tax'])
    }
    expect(summary.versionsUsed).toEqual({ tax: taxVersions(endMonth), medicare: medicareVersions(endMonth) })
    expect(summary.projectionEnd.tax.requestedDate).toBe(lastDayOfMonth(result.comparisonDate))
    expect(summary.asOf.tax.requestedDate).toBe(asOfDate)
    expect.assert(summary.asOf.tax.status === 'resolved')
    expect(summary.asOf.tax.values.residentRates!.value).toEqual(residentIncomeTaxRules2026_27.residentRates.value)
  })
})
