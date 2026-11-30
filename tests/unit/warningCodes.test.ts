import { afterEach, describe, expect, it, vi } from 'vitest'

import { assessRuleCurrency, calculateFirePlan as calculateFirePlanFromEngine } from '../../src/engine'
import { exampleInputs } from '../../src/features/calculator/exampleInputs'
import { buildWorkingAccumulationPath } from '../../src/model/accumulate'
import * as authoritativeCapital from '../../src/model/authoritativeCapitalRequirement'
import { calculateFirePlan } from '../../src/model/calculateFirePlan'
import { toRetirementOpeningState } from '../../src/model/candidateFireSearch'
import * as retirementSimulation from '../../src/model/retirementSimulation'
import { SOLVER_MAX_BRACKET_EXPANSIONS, SolverBracketError } from '../../src/model/solver'
import { createProjectedRuleRepository } from '../../src/rules/continuation'
import { pensionRules2026_07 } from '../../src/rules/pension/2026-07'
import { pensionRules2026_09, pensionRules2026_09Metadata } from '../../src/rules/pension/2026-09'
import { australianRuleRepository, type PensionRuleSet, type SuperRuleSet } from '../../src/rules/repository'
import { superRules2026_27 } from '../../src/rules/super/2026-27'
import type { ModelWarning, ModelWarningCode } from '../../src/types/warnings'
import { firePlanInputs } from '../helpers/firePlanInputs'
import { ruleRepositoryForTest } from '../helpers/ruleRepositoryForTest'

function codes({ warnings }: { warnings: readonly ModelWarning[] }) {
  return warnings.map(({ code }) => code)
}

function expectPair(
  code: ModelWarningCode,
  present: { warnings: readonly ModelWarning[] },
  absent: { warnings: readonly ModelWarning[] },
) {
  expect(codes(present)).toContain(code)
  expect(codes(absent)).not.toContain(code)
}

function workingSuperInputs() {
  const inputs = firePlanInputs()
  inputs.assumptions.targetAge = 59
  inputs.people[0]!.dateOfBirth = '1970-08-01'
  inputs.nonSuper.balance = 0
  inputs.expenses = [{ id: 'living', name: 'Living', annualAmount: 12_000 }]
  return inputs
}

function noFireInputs() {
  const inputs = firePlanInputs()
  inputs.expenses = [{ id: 'living', name: 'Living', annualAmount: 36_000 }]
  return inputs
}

function pensionInputs() {
  const inputs = firePlanInputs()
  inputs.household.assumeAgePensionResidenceEligible = true
  return inputs
}

function expectPensionAssetsTestPair(code: ModelWarningCode) {
  const inputs = pensionInputs()
  const eligible = calculateFirePlan(inputs)
  inputs.people[0]!.superBalance = 1_500_000
  const aboveAssetsCutoff = calculateFirePlan(inputs)

  expect(eligible.projection.some(({ agePensionReal }) => agePensionReal > 0)).toBe(true)
  expect(aboveAssetsCutoff.projection.every(({ agePensionReal }) => agePensionReal === 0)).toBe(true)
  expectPair(code, eligible, aboveAssetsCutoff)
}

function rulesWithSuper(superRules: SuperRuleSet, inflation: number) {
  const { resolveSuper } = ruleRepositoryForTest({
    super: [{ value: superRules, metadata: superRules.sgRate.metadata, futurePolicy: 'hold_nominal' }],
  })
  return createProjectedRuleRepository({ ...australianRuleRepository, resolveSuper }, inflation)
}

function rulesWithPension(pensionRules: PensionRuleSet, inflation: number) {
  const { resolvePension } = ruleRepositoryForTest({
    pension: [
      { value: pensionRules2026_07, metadata: pensionRules2026_07.deemingThresholds.metadata, futurePolicy: 'hold_nominal' },
      { value: pensionRules, metadata: pensionRules2026_09Metadata, futurePolicy: 'hold_nominal' },
    ],
  })
  return createProjectedRuleRepository({ ...australianRuleRepository, resolvePension }, inflation)
}

function expectUnconditionalWarning(code: ModelWarningCode) {
  // §19 requires MLS and HELP on every result, so neither has an absence case.
  const minimal = calculateFirePlan(firePlanInputs())
  const noFire = calculateFirePlan(noFireInputs())
  expect(minimal.fireDate).not.toBeNull()
  expect(noFire.fireDate).toBeNull()
  expect(codes(minimal)).toContain(code)
  expect(codes(noFire)).toContain(code)
}

const cases = {
  DIV293_APPLIES: () => {
    it('warns in working months when salary plus concessional contributions crosses the Division 293 threshold', () => {
      const code = 'DIV293_APPLIES'
      const inputs = workingSuperInputs()
      inputs.expenses[0]!.annualAmount = 1_000_000
      const { division293Threshold, sgRate } = superRules2026_27
      const person = inputs.people[0]!
      // Enter deductions above the standard deduction so the same taxable
      // salary calculation applies throughout the working projection.
      person.annualTaxDeductions = 2_000
      const salaryAtThreshold = (division293Threshold.value + person.annualTaxDeductions) / (1 + sgRate.value)
      person.annualSalaryExcludingSuper = salaryAtThreshold + 1
      const above = calculateFirePlan(inputs)
      person.annualSalaryExcludingSuper = salaryAtThreshold - 1
      const below = calculateFirePlan(inputs)
      const aboveMonth = above.projection[0]!
      const belowMonth = below.projection[0]!

      expect(aboveMonth.hasRetired).toBe(false)
      expect(belowMonth.hasRetired).toBe(false)
      expect(aboveMonth.people[0]!.division293TaxReal).toBeGreaterThan(0)
      expect(belowMonth.people[0]!.division293TaxReal).toBe(0)
      expectPair(code, aboveMonth, belowMonth)
      expectPair(code, above, below)
    })
  },
  DIV296_NOT_MODELLED: () => {
    it('warns from the first projected Division 296 crossing and continues the ordinary super return', () => {
      const code = 'DIV296_NOT_MODELLED'
      const inputs = workingSuperInputs()
      const { accumulationEarningsTaxRate, division296LargeBalanceThreshold } = superRules2026_27
      const openingSuper = division296LargeBalanceThreshold.value - 100_000
      const annualReturn = 0.06
      inputs.people[0]!.superBalance = openingSuper
      inputs.assumptions.incomeReturnShare = 1
      inputs.assumptions.superNominalReturnAfterFeesBeforeTax = annualReturn
      const growing = calculateFirePlan(inputs)
      inputs.assumptions.superNominalReturnAfterFeesBeforeTax = 0
      const flat = calculateFirePlan(inputs)

      // §7.9: income-only returns with no franking incur only ordinary
      // accumulation earnings tax. Nine monthly periods take super over the threshold.
      const annualAfterTax = annualReturn * (1 - accumulationEarningsTaxRate.value)
      const firstWarning = growing.projection.findIndex((month) => codes(month).includes(code))
      expect(firstWarning).toBe(8)
      for (const [index, month] of growing.projection.slice(0, 10).entries()) {
        expect(month.hasRetired).toBe(false)
        expect(month.people[0]!.superAccumulationBalanceReal)
          .toBeCloseTo(openingSuper * (1 + annualAfterTax) ** ((index + 1) / 12), 6)
      }
      expect(growing.projection[firstWarning - 1]!.people[0]!.superAccumulationBalanceReal)
        .toBeLessThan(division296LargeBalanceThreshold.value)
      expect(growing.projection[firstWarning]!.people[0]!.superAccumulationBalanceReal)
        .toBeGreaterThanOrEqual(division296LargeBalanceThreshold.value)
      expect(flat.projection.every((month) =>
        month.people[0]!.superAccumulationBalanceReal === openingSuper && !codes(month).includes(code),
      )).toBe(true)
      expectPair(code, growing, flat)
    })
  },
  MLS_NOT_MODELLED: () => {
    it('always discloses the MLS exclusion, including with no FIRE date', () => expectUnconditionalWarning('MLS_NOT_MODELLED'))
  },
  HELP_NOT_MODELLED: () => {
    it('always discloses the HELP exclusion, including with no FIRE date', () => expectUnconditionalWarning('HELP_NOT_MODELLED'))
  },
  AGE_PENSION_TAX_APPROXIMATED: () => {
    it('discloses the pension tax approximation only with a positive payment', () => expectPensionAssetsTestPair('AGE_PENSION_TAX_APPROXIMATED'))
  },
  AGE_PENSION_RESIDENCE_ASSUMED: () => {
    it('discloses the pension residence assumption only with a positive payment', () => expectPensionAssetsTestPair('AGE_PENSION_RESIDENCE_ASSUMED'))
  },
  AGE_PENSION_RATE_INDEXATION_APPROXIMATED: () => {
    it('warns when a positive pension first uses a projected maximum rate', () => {
      const code = 'AGE_PENSION_RATE_INDEXATION_APPROXIMATED'
      // Match the October-to-March pension fixture in retirementSimulation.test.ts.
      const inputs = pensionInputs()
      inputs.asOfDate = '2026-10-01'
      inputs.people[0]!.dateOfBirth = '1950-03-01'
      inputs.assumptions.targetAge = 77
      inputs.assumptions.inflation = 0.03
      const inflation = inputs.assumptions.inflation
      const projected = calculateFirePlan(inputs, { rules: rulesWithPension(pensionRules2026_09, inflation) })
      const rate = pensionRules2026_09.maximumPensionPerFortnight
      const explicitThroughMarch = rulesWithPension({
        ...pensionRules2026_09,
        maximumPensionPerFortnight: { ...rate, metadata: { ...rate.metadata, effectiveTo: '2027-03-31' } },
      }, inflation)
      const explicit = calculateFirePlan(inputs, { rules: explicitThroughMarch })

      for (const result of [projected, explicit]) {
        expect(result.projection.at(-1)!.date).toBe('2027-03-01')
        expect(result.projection.every(({ agePensionReal }) => agePensionReal > 0)).toBe(true)
      }
      expect(projected.projection.filter((month) => codes(month).includes(code)).map(({ date }) => date))
        .toEqual(['2027-03-01'])
      expectPair(code, projected, explicit)
    })
  },
  RULES_PROJECTED_BEYOND_KNOWN_HORIZON: () => {
    it('warns when a rule is used beyond its own explicit horizon', () => {
      const code = 'RULES_PROJECTED_BEYOND_KNOWN_HORIZON'
      const inputs = workingSuperInputs()
      inputs.people[0]!.dateOfBirth = '1967-09-01'
      const threshold = superRules2026_27.division293Threshold
      const shortHorizon = rulesWithSuper({
        ...superRules2026_27,
        division293Threshold: { ...threshold, metadata: { ...threshold.metadata, effectiveTo: '2026-08-31' } },
      }, 0)
      const pastHorizon = calculateFirePlan(inputs, { rules: shortHorizon })
      const withinHorizon = calculateFirePlan(inputs, { rules: rulesWithSuper(superRules2026_27, 0) })

      expect(pastHorizon.projection.map(({ date }) => date)).toEqual(['2026-08-01', '2026-09-01'])
      expect(codes(pastHorizon.projection[0]!)).not.toContain(code)
      expectPair(code, pastHorizon.projection[1]!, withinHorizon.projection[1]!)
      expectPair(code, pastHorizon, withinHorizon)
    })
  },
  UNSUPPORTED_RULE_INDEXATION: () => {
    it('holds the last explicit threshold and warns only when statutory indexation is unsupported', () => {
      const code = 'UNSUPPORTED_RULE_INDEXATION'
      const inputs = workingSuperInputs()
      inputs.asOfDate = '2028-08-01'
      inputs.assumptions.inflation = 0.03
      const threshold = superRules2026_27.division296LargeBalanceThreshold
      inputs.people[0]!.superBalance = threshold.value
      const { indexation: _supportedMethod, ...unsupportedThreshold } = threshold
      const unsupported = rulesWithSuper({
        ...superRules2026_27,
        division296LargeBalanceThreshold: unsupportedThreshold,
      }, inputs.assumptions.inflation)
      const supported = rulesWithSuper(superRules2026_27, inputs.assumptions.inflation)
      const held = calculateFirePlan(inputs, { rules: unsupported })
      const indexed = calculateFirePlan(inputs, { rules: supported })

      // At the last explicit threshold, the held rule triggers Division 296 and
      // the supported July indexation raises the threshold above the balance.
      expect(unsupported.resolveSuper('2028-08-31')).toMatchObject({
        value: { division296LargeBalanceThreshold: { value: threshold.value } },
      })
      expectPair('DIV296_NOT_MODELLED', held.projection[0]!, indexed.projection[0]!)
      expectPair(code, held, indexed)
    })
  },
  NEGATIVE_INVESTABLE_SURPLUS: () => {
    it('warns on negative working surplus and names the amount non-super leaves unfunded', () => {
      const code = 'NEGATIVE_INVESTABLE_SURPLUS'
      const inputs = firePlanInputs()
      inputs.assumptions.targetEndingBalanceReal = 100_000
      inputs.people[0]!.annualSalaryExcludingSuper = 12_000
      inputs.expenses = [{ id: 'living', name: 'Living', annualAmount: 18_000 }]
      const deficit = calculateFirePlan(inputs)
      inputs.expenses[0]!.annualAmount = 11_988
      const surplus = calculateFirePlan(inputs)
      const firstMonth = deficit.projection[0]!

      expect(firstMonth.hasRetired).toBe(false)
      const surplusMonth = surplus.projection[0]!
      expect(surplusMonth.hasRetired).toBe(false)
      expect(surplusMonth.householdEmploymentIncomeReal - surplusMonth.householdSpendingReal).toBe(1)
      // First month has $1,000 take-home, $1,500 spending and $100 in non-super.
      const warning = firstMonth.warnings.find((warning) => warning.code === code)
      expect(warning?.message.match(/\d+(?:\.\d+)?/g)?.map(Number)).toEqual([400])
      expectPair(code, firstMonth, surplusMonth)
      expectPair(code, deficit, surplus)
    })
  },
  CGT_MINIMUM_RATE_EXEMPTION_NOT_MODELLED: () => {
    it('discloses the CGT minimum-rate exemption only with pension and above-inflation capital growth', () => {
      const code = 'CGT_MINIMUM_RATE_EXEMPTION_NOT_MODELLED'
      const inputs = pensionInputs()
      inputs.people[0]!.dateOfBirth = '1950-01-01'
      inputs.assumptions.targetAge = 77
      inputs.assumptions.inflation = 0.02
      inputs.assumptions.nonSuperNominalReturnAfterFeesBeforeTax = 0.08
      const aboveInflation = calculateFirePlan(inputs)
      inputs.assumptions.nonSuperNominalReturnAfterFeesBeforeTax = inputs.assumptions.inflation
      const atInflation = calculateFirePlan(inputs)

      for (const result of [aboveInflation, atInflation]) {
        expect(result.projection[0]!.agePensionReal).toBeGreaterThan(0)
      }
      expectPair(code, aboveInflation, atInflation)
    })
  },
  AUTHORITATIVE_SIMULATION_INCONSISTENCY: () => {
    it('warns on a failed Expected scenario and omits the warning for stressed failures alone', () => {
      const code = 'AUTHORITATIVE_SIMULATION_INCONSISTENCY'
      const inputs = firePlanInputs()
      inputs.people[0]!.dateOfBirth = '1960-01-01'
      inputs.assumptions.targetEndingBalanceReal = 100
      const simulateNormally = retirementSimulation.simulateRetirement
      const expectedPasses = calculateFirePlan(inputs)
      vi.spyOn(retirementSimulation, 'simulateRetirement').mockImplementation((options) => {
        const result = simulateNormally(options)
        // Reuse the zero-reserve Expected diagnostic seam from sequenceOfReturns.test.ts.
        if (options.nonSuperTaxation === 'person_progressive_ytd' &&
            options.requireFullRetirementCashReserve === true) {
          return { ...result, feasible: false, targetEndingBalanceMet: false }
        }
        return result
      })
      const expectedFails = calculateFirePlan(inputs)

      expect(expectedPasses.fireDate).not.toBeNull()
      expect(expectedFails.fireDate).toBe(expectedPasses.fireDate)
      expect(expectedPasses.sequenceOfReturns!.scenarios.map(({ id, passed }) => [id, passed]))
        .toEqual([['expected', true], ['early_downturn', false], ['market_crash', false], ['extended_downturn', false]])
      expect(expectedFails.sequenceOfReturns!.scenarios.find(({ id }) => id === 'expected'))
        .toMatchObject({ passed: false, failureReason: 'target_ending_balance' })
      expectPair(code, expectedFails, expectedPasses)
    })
  },
  SOLVER_FAILED_TO_BRACKET: () => {
    it('warns and leaves the FIRE number today null when the immediate solver fails to bracket', () => {
      const code = 'SOLVER_FAILED_TO_BRACKET'
      const inputs = noFireInputs()
      const solve = vi.spyOn(authoritativeCapital, 'solveAuthoritativeCapitalRequirement')
      solve.mockImplementationOnce(() => {
        throw new SolverBracketError('positive', SOLVER_MAX_BRACKET_EXPANSIONS, 1)
      })
      const failed = calculateFirePlan(inputs)
      const bracketed = calculateFirePlan(inputs)

      expect(failed.fireDate).toBeNull()
      expect(bracketed.fireDate).toBeNull()
      expect(failed.fireNumberTodayReal).toBeNull()
      expect(bracketed.fireNumberTodayReal).toBeGreaterThan(0)
      expectPair(code, failed, bracketed)
    })
  },
  RULES_REFRESH_OVERDUE: () => {
    const code = 'RULES_REFRESH_OVERDUE'

    it.each([
      ['2027-03-19', false, 0],
      ['2027-03-20', true, 1],
    ] as const)('reports rule currency for the FIRE example on %s', (asOfDate, overdue, warningCount) => {
      const result = calculateFirePlanFromEngine({ ...exampleInputs, asOfDate })

      expect(result.ruleCurrency).toEqual(assessRuleCurrency(asOfDate))
      expect(result.ruleCurrency.overdue).toBe(overdue)
      expect(codes(result).filter((warningCode) => warningCode === code)).toHaveLength(warningCount)
      expect(result.projection.flatMap(codes)).not.toContain(code)
    }, 30_000)

    it('reports overdue rules once when there is no FIRE date', () => {
      const asOfDate = '2027-03-20'
      const result = calculateFirePlan({ ...noFireInputs(), asOfDate })

      expect(result.fireDate).toBeNull()
      expect(result.ruleCurrency).toEqual(assessRuleCurrency(asOfDate))
      expect(result.ruleCurrency.overdue).toBe(true)
      expect(codes(result).filter((warningCode) => warningCode === code)).toHaveLength(1)
      expect(result.projection.flatMap(codes)).not.toContain(code)
    })
  },
} satisfies Record<ModelWarningCode, () => void>

describe('MODEL §19 warning codes', () => {
  afterEach(() => vi.restoreAllMocks())

  for (const registerCase of Object.values(cases)) registerCase()
})

describe('MODEL §19 warning collection', () => {
  it('collects each code and distinct message once across working months', () => {
    const result = calculateFirePlan(noFireInputs())
    const code = 'NEGATIVE_INVESTABLE_SURPLUS'
    const monthlyMessages = result.projection.flatMap(({ warnings }) =>
      warnings.filter((warning) => warning.code === code).map(({ message }) => message),
    )
    const distinctMessages = [...new Set(monthlyMessages)]

    expect(distinctMessages.length).toBeGreaterThan(1)
    expect(monthlyMessages.length).toBeGreaterThan(distinctMessages.length)
    expect(new Set(result.warnings.filter((warning) => warning.code === code).map(({ message }) => message)))
      .toEqual(new Set(distinctMessages))
    const warningPairs = result.warnings.map(({ code, message }) => JSON.stringify([code, message]))
    expect(new Set(warningPairs).size).toBe(warningPairs.length)
  })

  it('collects only the four pension warnings from the immediate solve when there is no FIRE date', () => {
    const inputs = noFireInputs()
    inputs.household.assumeAgePensionResidenceEligible = true
    inputs.assumptions.inflation = 0.02
    inputs.assumptions.nonSuperNominalReturnAfterFeesBeforeTax = 0.04
    // Working months never use deeming rates. Requesting unimplemented statutory
    // indexation for one therefore supplies a warning unique to hypothetical retirement.
    const rules = rulesWithPension({
      ...pensionRules2026_09,
      lowerDeemingRate: { ...pensionRules2026_09.lowerDeemingRate, futurePolicy: 'statutory_indexation' },
    }, inputs.assumptions.inflation)
    const result = calculateFirePlan(inputs, { rules })
    expect(result.fireDate).toBeNull()
    expect(result.fireNumberTodayReal).not.toBeNull()

    const { projectionStartDate, projectionEndDate } = result
    const path = buildWorkingAccumulationPath({ inputs, projectionStartDate, projectionEndDate, rules })
    const { simulationAtRequiredCapital } = authoritativeCapital.solveAuthoritativeCapitalRequirement({
      inputs,
      retirementStartDate: projectionStartDate,
      projectionEndDate,
      retirementStartingState: toRetirementOpeningState(path.months[0]!),
      rules,
    })
    expect(simulationAtRequiredCapital.months.some(({ agePensionIncomeNominal }) => agePensionIncomeNominal > 0)).toBe(true)
    const pensionCodes = [
      'AGE_PENSION_TAX_APPROXIMATED',
      'AGE_PENSION_RATE_INDEXATION_APPROXIMATED',
      'AGE_PENSION_RESIDENCE_ASSUMED',
      'CGT_MINIMUM_RATE_EXEMPTION_NOT_MODELLED',
    ]
    const workingAndUnconditional = new Set([
      ...result.projection.flatMap(codes),
      'MLS_NOT_MODELLED',
      'HELP_NOT_MODELLED',
    ])
    const immediateOnly = new Set(codes(simulationAtRequiredCapital).filter((code) => !workingAndUnconditional.has(code)))
    expect(immediateOnly).toEqual(new Set([...pensionCodes, 'UNSUPPORTED_RULE_INDEXATION']))
    expect(new Set(codes(result))).toEqual(new Set([...workingAndUnconditional, ...pensionCodes]))
  })
})
