import { describe, expect, it, vi } from 'vitest'

import {
  calculateFirePlan,
  FireInputValidationError,
} from '../../src/model/calculateFirePlan'
import * as continuation from '../../src/rules/continuation'
import { superRules2026_27 } from '../../src/rules/super/2026-27'
import { getMaximumModelledExtraContribution } from '../../src/super/maximumModelledExtraContribution'
import type { FireInputs } from '../../src/types/inputs'
import { ruleRepositoryForTest } from '../helpers/ruleRepositoryForTest'

function inputs(): FireInputs {
  return {
    asOfDate: '2026-08-01',
    household: {
      relationshipStatus: 'single',
      homeownership: 'homeowner',
      assumeAgePensionResidenceEligible: false,
    },
    assumptions: {
      inflation: 0,
      nonSuperNominalReturnAfterFeesBeforeTax: 0,
      superNominalReturnAfterFeesBeforeTax: 0,
      incomeReturnShare: 0,
      frankingCreditRate: 0,
      targetAge: 68,
      targetEndingBalanceReal: 0,
      retirementCashReserveMonths: 0,
      additionalWorkAfterFireMonths: 0,
    },
    people: [
      {
        id: 'person-a',
        dateOfBirth: '1960-01-15',
        superBalance: 0,
        annualSalaryExcludingSuper: 0,
        annualBonus: 0,
        annualSalarySacrifice: 0,
        annualTaxDeductions: 0,
        bonusQualifiesForSuper: false,
      },
    ],
    nonSuper: { balance: 100, ownershipShareByPerson: { "person-a": 1 } },
    expenses: [],
    debts: [],
  }
}

describe('calculateFirePlan', () => {
  it('reports a super rule gap at asOfDate when projection months have coverage', () => {
    const modelInputs = inputs()
    modelInputs.asOfDate = '2026-08-02'
    const rules = ruleRepositoryForTest({
      super: [{
        value: superRules2026_27,
        metadata: { ...superRules2026_27.sgRate.metadata, effectiveFrom: '2026-09-01' },
        futurePolicy: 'hold_nominal',
      }],
    })

    expect(() => calculateFirePlan(modelInputs, { rules })).toThrow(expect.objectContaining({
      ruleKind: 'super',
      transactionDate: '2026-08-02',
      message: 'No super rule coverage for 2026-08-02',
    }))
  })

  it('produces a complete deterministic FireResult for valid inputs', () => {
    const modelInputs = inputs()
    const result = calculateFirePlan(modelInputs)

    expect(result).toMatchObject({
      asOfDate: '2026-08-01',
      projectionStartDate: '2026-08-01',
      projectionEndDate: '2028-01-01',
      financialIndependenceDate: '2026-08-01',
      fireDate: '2026-08-01',
      validation: { authoritativeRetirementSimulationValidated: true },
      targetAge: 68,
    })
    expect(result.capitalRequirementAtFire).not.toBeNull()
    expect(result.warnings.map(({ code }) => code)).toEqual(
      expect.arrayContaining(['MLS_NOT_MODELLED', 'HELP_NOT_MODELLED']),
    )
    expect(result.projection).toHaveLength(18)
    expect(result.projection.every(({ hasRetired }) => hasRetired)).toBe(true)

    const repeated = calculateFirePlan(modelInputs)
    expect(repeated).toEqual(result)
  })

  it('reports progressive retirement tax through balances while retaining CGT drag', () => {
    const modelInputs = inputs()
    modelInputs.assumptions.inflation = 0.025
    modelInputs.assumptions.nonSuperNominalReturnAfterFeesBeforeTax = 0.08
    modelInputs.assumptions.incomeReturnShare = 0.25
    modelInputs.assumptions.frankingCreditRate = 0.2
    const month = calculateFirePlan(modelInputs).projection[0]!
    const annualMarketAfterCgt = 0.08 - (0.06 - 0.025) * 0.3
    const monthlyMarketAfterCgt = (1 + annualMarketAfterCgt) ** (1 / 12) - 1
    const monthlyGrossReturn = 1.08 ** (1 / 12) - 1
    const firstMonthFrankingRefund = 100 * monthlyGrossReturn * 0.25 * 0.2
    const scale = monthlyMarketAfterCgt / annualMarketAfterCgt
    const nominalCgtDrag = 100 * 0.0105 * scale
    expect(month.nonSuperInvestmentTaxDragReal).toBe(0)
    expect(month.estimatedFutureCgtDragReal).toBeCloseTo(nominalCgtDrag, 12)
    expect(month.nonSuperBalanceReal).toBeCloseTo(
      100 + 100 * monthlyMarketAfterCgt + firstMonthFrankingRefund,
      12,
    )
    expect(month.householdTaxReal).toBe(0)
    expect(month.superInvestmentTaxDragReal).toBe(0)
    const nextMonth = calculateFirePlan(modelInputs).projection[1]!
    const nextOpeningNominal =
      100 * (1 + monthlyMarketAfterCgt) + firstMonthFrankingRefund
    expect(nextMonth.estimatedFutureCgtDragReal).toBeCloseTo(
      nextOpeningNominal * 0.0105 * scale / (1.025 ** (1 / 12)),
      12,
    )
  })

  it('keeps core FIRE investment returns balance-independent after standalone progressive settlement', () => {
    const smallInputs = inputs()
    smallInputs.people[0]!.dateOfBirth = '1990-01-15'
    smallInputs.people[0]!.annualSalaryExcludingSuper = 130_000
    smallInputs.nonSuper.balance = 100_000
    smallInputs.assumptions.targetAge = 61
    smallInputs.assumptions.nonSuperNominalReturnAfterFeesBeforeTax = 0.08
    smallInputs.assumptions.incomeReturnShare = 0.35
    smallInputs.assumptions.frankingCreditRate = 0.17
    smallInputs.expenses = [{ id: 'living', name: 'Living', annualAmount: 200_000 }]
    const largeInputs = structuredClone(smallInputs)
    largeInputs.nonSuper.balance = 1_000_000

    const smallMonth = calculateFirePlan(smallInputs).projection[0]!
    const largeMonth = calculateFirePlan(largeInputs).projection[0]!
    expect(
      largeMonth.nonSuperInvestmentTaxDragReal /
        smallMonth.nonSuperInvestmentTaxDragReal,
    ).toBeCloseTo(10, 10)
    expect(
      largeMonth.estimatedFutureCgtDragReal /
        smallMonth.estimatedFutureCgtDragReal,
    ).toBeCloseTo(10, 10)
  }, 15_000)

  it('reports accumulation-super tax drag already embedded in the applied return', () => {
    const modelInputs = inputs()
    modelInputs.people[0]!.dateOfBirth = '1990-01-15'
    modelInputs.people[0]!.superBalance = 100
    modelInputs.assumptions.targetAge = 61
    modelInputs.assumptions.superNominalReturnAfterFeesBeforeTax = 0.08
    modelInputs.assumptions.incomeReturnShare = 0.25
    modelInputs.assumptions.frankingCreditRate = 0.2
    modelInputs.expenses = [{ id: 'living', name: 'Living', annualAmount: 1_200_000 }]
    const month = calculateFirePlan(modelInputs).projection[0]!
    const annualIncomeTaxDrag = 0.15 * 0.024 - 0.004
    const annualCgtDrag = 0.1 * 0.06
    const annualEffective = 0.08 - annualIncomeTaxDrag - annualCgtDrag
    const monthlyEffective = (1 + annualEffective) ** (1 / 12) - 1
    const expectedDrag = 100 * (annualIncomeTaxDrag + annualCgtDrag) * monthlyEffective / annualEffective
    expect(month.superInvestmentTaxDragReal).toBeCloseTo(expectedDrag, 12)
    expect(month.people[0]!.superAccumulationBalanceReal).toBeCloseTo(100 * (1 + monthlyEffective), 12)
  })

  it('returns null rather than inventing FIRE before projection end', () => {
    const modelInputs = inputs()
    modelInputs.nonSuper.balance = 0
    modelInputs.expenses = [
      { id: 'living', name: 'Living', annualAmount: 1_200_000 },
    ]

    const result = calculateFirePlan(modelInputs)

    expect(result.fireDate).toBeNull()
    expect(result.financialIndependenceDate).toBeNull()
    expect(result.capitalRequirementAtFire).toBeNull()
    expect(result.validation.authoritativeRetirementSimulationValidated).toBeNull()
    expect(result.assumptionsSummary).toMatchObject({
      searchDiagnostics: {
        candidateMonthsExamined: expect.any(Array),
      },
    })
  })

  it('keeps FIRE equal to financial independence for zero additional work', () => {
    const result = calculateFirePlan(inputs())

    expect(result.additionalWorkAfterFireMonths).toBe(0)
    expect(result.financialIndependenceDate).toBe(result.fireDate)
    expect(result.additionalProjectedLegacyFromAdditionalWorkReal).toBe(0)
  })

  it('reports FIRE number today as a total requirement rather than a current-asset gap', () => {
    const lowAssets = inputs()
    lowAssets.expenses = [{ id: 'living', name: 'Living', annualAmount: 1_200 }]
    lowAssets.nonSuper.balance = 0
    const highAssets = structuredClone(lowAssets)
    highAssets.nonSuper.balance = 50
    const lowResult = calculateFirePlan(lowAssets)
    const highResult = calculateFirePlan(highAssets)
    expect(lowResult.fireNumberTodayReal).toBeGreaterThan(0)
    expect(highResult.fireNumberTodayReal).toBe(lowResult.fireNumberTodayReal)
  })

  it('models 12 additional working months after financial independence', () => {
    const modelInputs = inputs()
    modelInputs.assumptions.additionalWorkAfterFireMonths = 12
    modelInputs.people[0]!.annualSalaryExcludingSuper = 120_000

    const result = calculateFirePlan(modelInputs)

    expect(result.financialIndependenceDate).toBe('2026-08-01')
    expect(result.fireDate).toBe('2027-08-01')
    expect(result.additionalWorkAfterFireMonths).toBe(12)
    expect(result.capitalSurplusAtFireReal).toBeGreaterThan(0)
    expect(result.projection.slice(0, 12).every(({ hasRetired }) => !hasRetired)).toBe(true)
    expect(result.projection[12]!.hasRetired).toBe(true)
  })

  it('converts planned-retirement forecast values to as-of real dollars', () => {
    const modelInputs = inputs()
    modelInputs.assumptions.inflation = 0.1
    modelInputs.assumptions.additionalWorkAfterFireMonths = 12

    const result = calculateFirePlan(modelInputs)

    expect(result.accessibleNonSuperAtFireReal).toBeCloseTo(90.9090909090909, 10)
    // The unchanged nominal $100 balance one year later is $90.909... as-of real.
    expect(result.capitalSurplusAtFireReal).toBeCloseTo(
      90.9090909090909,
      10,
    )
  })

  it('does not let an injected core-search result bypass final progressive retesting', () => {
    const modelInputs = inputs()
    modelInputs.nonSuper.balance = 0
    modelInputs.expenses = [
      { id: 'living', name: 'Living', annualAmount: 1_200 },
    ]

    const result = calculateFirePlan(modelInputs, {
      evaluateRetirementFeasibility: () => true,
    })

    expect(result.financialIndependenceDate).toBe('2026-08-01')
    expect(result.fireDate).toBeNull()
    expect(result.validation.authoritativeRetirementSimulationValidated).toBeNull()
    expect(result.warnings.map(({ code }) => code)).toContain(
      'AUTHORITATIVE_SIMULATION_INCONSISTENCY',
    )
  })

  it('rejects a direct call with current salary sacrifice above the modelled maximum', () => {
    const modelInputs = inputs()
    modelInputs.people[0]!.annualSalaryExcludingSuper = 221_000
    modelInputs.people[0]!.annualBonus = 39_865
    modelInputs.people[0]!.bonusQualifiesForSuper = false
    modelInputs.people[0]!.annualSalarySacrifice = 6_000

    expect(() => calculateFirePlan(modelInputs)).toThrow(FireInputValidationError)
    expect(() => calculateFirePlan(modelInputs)).toThrow(expect.objectContaining({
      errors: expect.arrayContaining([expect.objectContaining({
        code: 'CONCESSIONAL_CONTRIBUTION_EXCEEDS_MODELLED_MAXIMUM',
        path: 'people[0].annualSalarySacrifice',
      })]),
    }))
  })

  it('calculates with employer contributions above the cap and zero salary sacrifice', () => {
    const modelInputs = inputs()
    modelInputs.people[0]!.annualSalaryExcludingSuper = 300_000
    modelInputs.people[0]!.employerSuperRate = 0.2
    modelInputs.people[0]!.annualSalarySacrifice = 0
    modelInputs.expenses = [{ id: 'living', name: 'Living', annualAmount: 1_000_000 }]
    modelInputs.nonSuper.balance = 0
    const result = calculateFirePlan(modelInputs)
    expect(result.warnings.map(({ code }) => code)).toContain('DIV293_APPLIES')
    expect(result.warnings.map(({ code }) => code)).not.toContain('CONCESSIONAL_CAP_EXCEEDED')
    expect(result.projection.flatMap(({ warnings }) => warnings).map(({ code }) => code)).not.toContain('CONCESSIONAL_CAP_EXCEEDED')
  })

  it('omits projected future concessional-cap warnings for a valid current contribution', () => {
    const modelInputs = inputs()
    modelInputs.people[0]!.annualSalaryExcludingSuper = 200_000
    modelInputs.people[0]!.annualSalarySacrifice = 7_000
    modelInputs.people[0]!.realSalaryGrowth = 0.1
    modelInputs.nonSuper.balance = 0
    modelInputs.expenses = [{ id: 'living', name: 'Living', annualAmount: 1_000_000 }]
    const result = calculateFirePlan(modelInputs)
    expect(result.projection.flatMap(({ warnings }) => warnings).map(({ code }) => code)).not.toContain('CONCESSIONAL_CAP_EXCEEDED')
    expect(result.warnings.map(({ code }) => code)).not.toContain('CONCESSIONAL_CAP_EXCEEDED')
  })

  it('rejects invalid inputs before projection', () => {
    const modelInputs = inputs()
    modelInputs.nonSuper.balance = -1

    expect(() => calculateFirePlan(modelInputs)).toThrow(
      FireInputValidationError,
    )
  })

  it('performs no network request', () => {
    const originalFetch = globalThis.fetch
    let requests = 0
    globalThis.fetch = (() => {
      requests += 1
      throw new Error('calculation engine attempted a network request')
    }) as typeof fetch

    try {
      calculateFirePlan(inputs())
      expect(requests).toBe(0)
    } finally {
      globalThis.fetch = originalFetch
    }
  })
})

describe('getMaximumModelledExtraContribution', () => {
  it('reports a super rule gap at asOfDate', () => {
    const rules = ruleRepositoryForTest({ super: [] })
    const repositoryFactory = vi.spyOn(continuation, 'createProjectedAustralianRuleRepository')
      .mockReturnValue(rules)
    const modelInputs = inputs()

    try {
      expect(() => getMaximumModelledExtraContribution({
        asOfDate: modelInputs.asOfDate,
        inflation: modelInputs.assumptions.inflation,
        person: modelInputs.people[0]!,
      })).toThrow(expect.objectContaining({
        ruleKind: 'super',
        transactionDate: '2026-08-01',
        message: 'No super rule coverage for 2026-08-01',
      }))
    } finally {
      repositoryFactory.mockRestore()
    }
  })
})
