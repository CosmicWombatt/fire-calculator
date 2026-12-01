import { describe, expect, expectTypeOf, it, vi } from 'vitest'

import { calculateFirePlan, RULE_REFRESH, validateInputs } from '../../src/engine'
import {
  debtRecyclingInputFromDraft,
  defaultDebtRecyclingDraft,
} from '../../src/features/debt-recycling/debtRecyclingDraft'
import { compareISODates } from '../../src/model/dates'
import * as retirementSimulation from '../../src/model/retirementSimulation'
import { createProjectedAustralianRuleRepository } from '../../src/rules/continuation'
import { australianRuleRepository, type RuleMetadata } from '../../src/rules/repository'
import type { DebtRecyclingComparisonInput } from '../../src/types/debtRecycling'
import type { FireInputs, MortgageInput } from '../../src/types/inputs'
import { firePlanInputs } from '../helpers/firePlanInputs'

function mortgageInputs(): FireInputs {
  const inputs = firePlanInputs()
  inputs.debts = [{
    id: 'home-loan',
    name: 'Home loan',
    type: 'mortgage',
    currentPrincipalBalance: 300_000,
    scheduledMonthlyRepaymentExcludingFees: 2_000,
    annualInterestRate: 0.06,
    annualFees: 0,
    repaymentType: 'principalAndInterest',
    currentOffsetBalance: 50_000,
    minimumRingfencedOffsetBalance: 50_000,
    prioritiseOffsetDuringAccumulation: false,
    mortgageAtRetirement: 'continue_repayments',
  }]
  return inputs
}

function* walkEntries(value: unknown, path: string): Generator<{
  key: string
  value: unknown
  path: string
}> {
  if (value === null || typeof value !== 'object') return
  for (const [key, child] of Object.entries(value)) {
    const childPath = Array.isArray(value) ? `${path}[${key}]` : `${path}.${key}`
    yield { key, value: child, path: childPath }
    yield* walkEntries(child, childPath)
  }
}

describe('MODEL §22 item 25 / §29 item 10 mortgage input contract', () => {
  it('requires a mortgage and exactly one explicit retirement strategy in FireInputs', () => {
    const inputs = mortgageInputs()
    const mortgage = inputs.debts[0]!
    const { mortgageAtRetirement: strategy, ...withoutStrategy } = mortgage
    const nonMortgage = { ...mortgage, type: 'personal_loan' } as const
    const invalidStrategy = { ...mortgage, mortgageAtRetirement: 'refinance' } as const

    // @ts-expect-error A personal loan cannot be used as FIRE debt.
    expectTypeOf({ ...inputs, debts: [nonMortgage] }).toExtend<FireInputs>()
    // @ts-expect-error The mortgage must have a retirement strategy.
    expectTypeOf({ ...inputs, debts: [withoutStrategy] }).toExtend<FireInputs>()
    // @ts-expect-error Refinancing is not a supported retirement strategy.
    expectTypeOf({ ...inputs, debts: [invalidStrategy] }).toExtend<FireInputs>()
    expectTypeOf(strategy).toEqualTypeOf<'pay_off' | 'continue_repayments'>()
  })

  it.each(['pay_off', 'continue_repayments'] satisfies MortgageInput['mortgageAtRetirement'][])(
    'accepts the %s mortgage strategy in FIRE validation',
    (strategy) => {
      const inputs = mortgageInputs()
      inputs.debts[0]!.mortgageAtRetirement = strategy
      expect(validateInputs(inputs)).toEqual({ valid: true, errors: [] })
    },
  )
})

type ReturnInputKey<Key> = Key extends string
  ? Lowercase<Key> extends `${string}return${string}` | `${string}franking${string}` ? Key : never
  : never

type AfterTaxKey<Key> = Key extends string
  ? Lowercase<Key> extends `${string}aftertax${string}` ? Key : never
  : never

describe('MODEL §22 item 43 return input contract', () => {
  it('exposes only the before-tax return and composition inputs', () => {
    const returnFields = [
      'nonSuperNominalReturnAfterFeesBeforeTax',
      'superNominalReturnAfterFeesBeforeTax',
      'incomeReturnShare',
      'frankingCreditRate',
    ] as const
    type AssumptionKey = keyof FireInputs['assumptions']
    expectTypeOf<ReturnInputKey<AssumptionKey>>().toEqualTypeOf<(typeof returnFields)[number]>()
    expectTypeOf<AfterTaxKey<AssumptionKey>>().toBeNever()

    const keys = Object.keys(firePlanInputs().assumptions)
    expect(keys.filter((key) => /return|franking/i.test(key)).sort()).toEqual([...returnFields].sort())
    expect(keys.filter((key) => /aftertax/i.test(key))).toEqual([])
  })
})

describe('MODEL §22 item 67 / §23.1 S34 sequence-of-returns result contract', () => {
  it('reports scenario outcomes without aggregate risk metrics', () => {
    const inputs = firePlanInputs()
    inputs.people[0]!.dateOfBirth = '1960-01-01'
    inputs.assumptions.targetEndingBalanceReal = 100

    const result = calculateFirePlan(inputs)
    expect(result.fireDate).not.toBeNull()
    const sor = result.sequenceOfReturns
    expect(sor?.scenarios.map(({ id, passed }) => [id, passed])).toEqual([
      ['expected', true],
      ['early_downturn', false],
      ['market_crash', false],
      ['extended_downturn', false],
    ])

    for (const { key, path } of walkEntries(sor, 'sequenceOfReturns')) {
      expect(key, path).not.toMatch(/probab|passRate|passFraction|passCount|percent|confidence|score|grade|risk(Level|Rating)/i)
    }
    expect(Object.keys(sor!).sort()).toEqual([
      'openingRetirementCashReserveAtFireReal',
      'retirementCashReserveMonths',
      'retirementCashReserveShortfallAtFireReal',
      'scenarios',
      'targetRetirementCashReserveAtFireReal',
    ])
    expect(Object.keys(sor!.scenarios[1]!).sort()).toEqual([
      'failureAgeByPerson',
      'failureDate',
      'failureReason',
      'id',
      'minimumAccessibleAssetsMonth',
      'minimumAccessibleAssetsReal',
      'passed',
      'projectedEndingAssetsReal',
      'retirementCashExhausted',
      'retirementCashRemainingReal',
      'retirementCashUsedReal',
      'unfundedMonthCount',
      'unfundedSpendingReal',
    ])
  })
})

type YearToDateKey<Key> = Key extends string
  ? Lowercase<Key> extends `${string}${'ytd' | 'yeartodate'}${string}` ? Key : never
  : never

type NestedYearToDateKey<Value> = Value extends readonly (infer Item)[]
  ? NestedYearToDateKey<Item>
  : Value extends object
    // Filter before forming the union so an ownership map's string keys cannot absorb literals.
    ? { [Key in keyof Value]-?: YearToDateKey<Key> | NestedYearToDateKey<Value[Key]> }[keyof Value]
    : never

describe('MODEL §22 item 76F standalone Debt Recycling input contract', () => {
  it('keeps year-to-date fields out of standalone inputs', () => {
    expectTypeOf<NestedYearToDateKey<DebtRecyclingComparisonInput>>().toBeNever()

    const example = debtRecyclingInputFromDraft(defaultDebtRecyclingDraft, '2026-08-01')
    expect(example.valid).toBe(true)
    if (!example.valid) throw new Error('Standalone example inputs failed validation')

    for (const { key, path } of walkEntries(example.input, 'standaloneExample')) {
      expect(key, path).not.toMatch(/ytd|yearToDate/i)
    }
  })
})

describe('MODEL §23.2 F first-month mortgage interest boundary', () => {
  it('accepts a scheduled repayment exactly one dollar above first-month interest', () => {
    const inputs = mortgageInputs()
    // ($300,000 − $50,000) × 0.06 / 12 = $1,250, with the entire offset retained.
    inputs.debts[0]!.scheduledMonthlyRepaymentExcludingFees = 1_251

    expect(validateInputs(inputs)).toEqual({ valid: true, errors: [] })
  })
})

function expectRuleMetadata(metadata: RuleMetadata, path: string) {
  expect(metadata, path).toBeDefined()
  expect(metadata.sourceName.trim(), `${path}.sourceName`).not.toBe('')
  expect(metadata.sourceUrl, `${path}.sourceUrl`).toMatch(/^https:\/\//)
  expect(new URL(metadata.sourceUrl).hostname, `${path}.sourceUrl`).toMatch(/\.gov\.au$/)
  for (const [key, date] of Object.entries({
    effectiveFrom: metadata.effectiveFrom,
    retrievedAt: metadata.retrievedAt,
    ...(metadata.effectiveTo === undefined ? {} : { effectiveTo: metadata.effectiveTo }),
  })) {
    expect(date, `${path}.${key}`).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(() => compareISODates(date, date), `${path}.${key}`).not.toThrow()
  }
  if (metadata.effectiveTo !== undefined) {
    expect(
      compareISODates(metadata.effectiveTo, metadata.effectiveFrom),
      `${path}.effectiveTo precedes effectiveFrom`,
    ).toBeGreaterThanOrEqual(0)
  }
  expect(
    compareISODates(RULE_REFRESH.lastConfirmedRefresh, metadata.retrievedAt),
    `${path}.retrievedAt postdates the confirmed refresh`,
  ).toBeGreaterThanOrEqual(0)
}

describe('MODEL §29 item 39 rule metadata contract', () => {
  it('checks authoritative source metadata for every installed rule version and its values', () => {
    const base = australianRuleRepository
    const projected = createProjectedAustralianRuleRepository(0.025)
    const resolveVersions = [
      () => base.resolveTax('2026-07-01'),
      () => base.resolveTax('2027-07-01'),
      () => base.resolveMedicare('2026-07-01'),
      () => base.resolveSuper('2026-07-01'),
      () => base.resolvePension('2026-07-01'),
      () => base.resolvePension('2026-09-20'),
      () => projected.resolveTax('2030-07-01'),
      () => projected.resolveMedicare('2030-07-01'),
      () => projected.resolveSuper('2030-07-01'),
      () => projected.resolvePension('2030-07-01'),
    ]
    for (const resolve of resolveVersions) {
      const resolution = resolve()
      const path = `${resolution.ruleKind}[${resolution.requestedDate}]`
      expect(resolution.status, path).toBe('resolved')
      if (resolution.status !== 'resolved') continue

      const missingMetadata = new Set<string>()
      if (!resolution.metadata) missingMetadata.add(path)
      // Each direct rule member needs metadata. Nested payloads inherit it.
      for (const [key, member] of Object.entries(resolution.value)) {
        if (!member?.metadata) missingMetadata.add(`${path}.value.${key}`)
      }
      for (const entry of walkEntries(resolution, path)) {
        const value = entry.value
        if (entry.key === 'metadata' && value != null) {
          expectRuleMetadata(entry.value as RuleMetadata, entry.path)
        }
        if (value !== null && typeof value === 'object' && 'value' in value &&
            'futurePolicy' in value && (!('metadata' in value) || !value.metadata)) {
          missingMetadata.add(entry.path)
        }
      }
      expect([...missingMetadata], `${path} rules missing metadata`).toEqual([])
    }
  })
})

const nonMoneyFields = new Set([
  'exactAge', // Person age in a projection month.
  'todayDollarFactor', // Nominal-to-real multiplier in a projection month.
  'targetAge', // Age at the projection horizon.
  'yearsToFire', // Time in years until FIRE.
  'additionalWorkAfterFireMonths', // Months of continued work.
  'retirementCashReserveMonths', // Reserve duration in months.
  'unfundedMonthCount', // Months with an unfunded cash flow in a scenario.
  'inflation', // Annual inflation rate.
  'nonSuperNominalReturnAfterFeesBeforeTax', // Annual non-super investment return rate.
  'superNominalReturnAfterFeesBeforeTax', // Annual super investment return rate.
  'incomeReturnShare', // Fraction of return from investment income.
  'frankingCreditRate', // Franking credits as a fraction of distributions.
  'cpiProxy', // Inflation rate used to project rules.
  'nationalRealWageGrowthProxy', // Real wage growth rate used to project rules.
  'nationalNominalWageGrowthProxy', // Nominal wage growth rate used to project rules.
  'adjustmentsApplied', // Number of rule indexation adjustments.
  'workingAccumulationPathBuilds', // Number of accumulation path builds.
  'totalCandidateMonthsExamined', // Number of candidate months examined.
  'candidatesRejectedByPreSuperTest', // Number of rejected candidates.
  'postAccessFeasibilitySimulationsExecuted', // Number of post-access simulations.
  'fullProgressiveCandidateSimulationsExecuted', // Number of progressive candidate simulations.
  'safeStructuralRejections', // Number of structural rejections.
  'signedGapSolverCalls', // Number of signed-gap solver calls.
  'signedGapSolverIterations', // Number of signed-gap solver iterations.
  'authoritativeCapitalSolverCalls', // Number of authoritative solver calls.
  'authoritativeCapitalSolverIterations', // Number of authoritative solver iterations.
  'authoritativeCapitalSolverSimulations', // Number of authoritative solver simulations.
  'capitalRequirementAtFireSimulations', // Number of FIRE capital requirement simulations.
  'fireNumberTodaySimulations', // Number of FIRE-number-today simulations.
  'sorRuns', // Number of sequence-of-returns runs.
  'totalRetirementSimulations', // Number of retirement simulations.
  'reserveAwareCandidateMonthsExamined', // Number of reserve-aware candidate months.
])

const nonMoneyPersonMaps = new Set([
  'fireAgeByPerson', // Ages at FIRE.
  'failureAgeByPerson', // Ages when a stress scenario failed.
  'nonSuperOwnershipShareByPerson', // Fractions of opening non-super ownership.
  'nonSuperFutureAdditionsOwnershipShareByPerson', // Fractions of future non-super additions.
])

const moneyPersonMaps = new Set([
  'nonSuperBalanceRealByPerson',
  'concessionalCapHeadroomRealByPerson',
  'nonSuperRealByPerson',
  'superRealByPerson',
])

function expectMoneyBasis(value: unknown, path: string, field?: string) {
  if (value === null || typeof value !== 'object') return
  const row = Object.entries(value)
  for (const [key, child] of row) {
    // MODEL §18 gives these payloads the units and field names of their rule files.
    const isVersionValues = key === 'values' && path.startsWith('result.ruleSetSummary.versionsUsed.')
    const isResolvedValue = key === 'value' && path.startsWith('result.ruleSetSummary.') && path.includes('.values.')
    if (isVersionValues || isResolvedValue) continue
    const childPath = Array.isArray(value) ? `${path}[${key}]` : `${path}.${key}`
    if (typeof child === 'number') {
      // Person-map and ledger-flow values take their units from the enclosing field.
      const usesEnclosingBasis = field !== undefined &&
        (nonMoneyPersonMaps.has(field) || moneyPersonMaps.has(field) || field === 'flowsNominal')
      if (!usesEnclosingBasis && !nonMoneyFields.has(key)) {
        expect(key, childPath).toMatch(/(?:Real|Nominal)$/)
      }
    } else {
      expectMoneyBasis(child, childPath, key)
    }
  }
}

describe('MODEL §22 item 2 / §29 item 3 explicit money bases', () => {
  it('checks every returned money field carries a Real or Nominal basis', () => {
    const inputs = mortgageInputs()
    inputs.asOfDate = '2026-08-15'
    inputs.assumptions.inflation = 0.025
    inputs.assumptions.additionalWorkAfterFireMonths = 2
    inputs.nonSuper.balance = 500_000
    inputs.people[0]!.superBalance = 200_000
    inputs.expenses = [{ id: 'living', name: 'Living', annualAmount: 36_000 }]

    const { projection, ...result } = calculateFirePlan(inputs)
    expect(result.fireDate).not.toBeNull()
    expect(result.mortgagesAtFire).toHaveLength(1)
    expect(projection.some((month) => !month.hasRetired)).toBe(true)
    expect(projection.some((month) => month.hasRetired && month.debtBalanceReal > 0)).toBe(true)

    for (const month of projection) {
      expectMoneyBasis(month, `projection[${month.date}]`)
    }
    expectMoneyBasis(result, 'result')
  })
})

describe('MODEL §29 item 28 sequence-of-returns execution guard', () => {
  it('skips stressed simulations and returns null SOR when there is no FIRE date', () => {
    const inputs = firePlanInputs()
    inputs.nonSuper.balance = 0
    inputs.expenses = [{ id: 'living', name: 'Living', annualAmount: 1_200_000 }]

    const simulate = vi.spyOn(retirementSimulation, 'simulateRetirement')
    try {
      const result = calculateFirePlan(inputs)

      expect(result.fireDate).toBeNull()
      expect(result.sequenceOfReturns).toBeNull()
      expect(simulate.mock.calls.filter(([options]) => options.sequenceOfReturnsScenario !== undefined)).toEqual([])
    } finally {
      simulate.mockRestore()
    }
  })
})
