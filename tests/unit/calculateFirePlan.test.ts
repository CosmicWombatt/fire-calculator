import { describe, expect, expectTypeOf, it, vi } from 'vitest'

import { buildWorkingAccumulationPath } from '../../src/model/accumulate'
import { solveAuthoritativeCapitalRequirement } from '../../src/model/authoritativeCapitalRequirement'
import {
  calculateFirePlan,
  FireInputValidationError,
} from '../../src/model/calculateFirePlan'
import { toRetirementOpeningState } from '../../src/model/candidateFireSearch'
import { addCalendarMonths, calendarMonthsBetween, firstDayOfMonth } from '../../src/model/dates'
import { toAsOfReal, toNominalAtDate } from '../../src/model/money'
import { simulateRetirement } from '../../src/model/retirementSimulation'
import { validateFireDate } from '../../src/model/validateFireDate'
import * as continuation from '../../src/rules/continuation'
import { superRules2026_27 } from '../../src/rules/super/2026-27'
import { getMaximumModelledExtraContribution } from '../../src/super/maximumModelledExtraContribution'
import type { FireInputs, ISODate } from '../../src/types/inputs'
import type { FireResult } from '../../src/types/result'
import type { ModelWarningCode } from '../../src/types/warnings'
import { firePlanInputs as inputs } from '../helpers/firePlanInputs'
import { ruleRepositoryForTest } from '../helpers/ruleRepositoryForTest'
import { loweredSuperAccessRules, raisedSuperAccessRules } from '../helpers/superAccessRulesForTest'

function buildWorkingPath(
  inputs: FireInputs,
  { projectionStartDate, projectionEndDate }: FireResult,
) {
  const rules = continuation.createProjectedAustralianRuleRepository(inputs.assumptions.inflation)
  const accumulationPath = buildWorkingAccumulationPath({ inputs, projectionStartDate, projectionEndDate, rules })
  return { rules, accumulationPath }
}

function negativeReturnReserveInputs(): FireInputs {
  const modelInputs = inputs()
  modelInputs.nonSuper.balance = 1_473
  modelInputs.assumptions.targetAge = 67
  modelInputs.assumptions.targetEndingBalanceReal = 800
  modelInputs.assumptions.nonSuperNominalReturnAfterFeesBeforeTax = -0.05
  modelInputs.assumptions.retirementCashReserveMonths = 2
  modelInputs.assumptions.additionalWorkAfterFireMonths = 1
  modelInputs.expenses = [
    { id: 'living', name: 'Living', annualAmount: 1_200 },
    { id: 'work', name: 'Work', annualAmount: 540, retirementMultiplier: 0 },
  ]
  return modelInputs
}

describe('calculateFirePlan', () => {
  it('excludes obsolete model warning codes', () => {
    expectTypeOf<Extract<ModelWarningCode,
      | 'INSUFFICIENT_PRE_SUPER_LIQUIDITY'
      | 'TRANSFER_BALANCE_HISTORY_REQUIRED'
      | 'MORTGAGE_NEGATIVE_AMORTISATION'
    >>().toBeNever()
  })

  it.each([
    { balance: 100, fireDate: null },
    { balance: 100_000, fireDate: '2026-08-01' },
  ])('reports immediate-solve Age Pension warnings with starting balance $balance and FIRE date $fireDate', ({ balance, fireDate }) => {
    const modelInputs = inputs()
    modelInputs.nonSuper.balance = balance
    modelInputs.household.assumeAgePensionResidenceEligible = true
    modelInputs.assumptions.inflation = 0.02
    modelInputs.assumptions.nonSuperNominalReturnAfterFeesBeforeTax = 0.04
    modelInputs.expenses = [{ id: 'living', name: 'Living', annualAmount: 36_000 }]

    const result = calculateFirePlan(modelInputs)
    expect(result.fireDate).toBe(fireDate)
    expect(result.fireNumberTodayReal).not.toBeNull()

    const { projectionStartDate, projectionEndDate } = result
    const { rules, accumulationPath } = buildWorkingPath(modelInputs, result)
    const { simulationAtRequiredCapital } = solveAuthoritativeCapitalRequirement({
      inputs: modelInputs,
      retirementStartDate: projectionStartDate,
      projectionEndDate,
      retirementStartingState: toRetirementOpeningState(accumulationPath.months[0]!),
      rules,
    })
    expect(simulationAtRequiredCapital.months.some(({ agePensionIncomeNominal }) =>
      agePensionIncomeNominal > 0,
    )).toBe(true)
    expect(simulationAtRequiredCapital.warnings.map(({ code }) => code))
      .toContain('CGT_MINIMUM_RATE_EXEMPTION_NOT_MODELLED')
    const codes = result.warnings.map(({ code }) => code)
    expect(codes).toEqual(expect.arrayContaining([
      'AGE_PENSION_TAX_APPROXIMATED',
      'AGE_PENSION_RATE_INDEXATION_APPROXIMATED',
      'AGE_PENSION_RESIDENCE_ASSUMED',
    ]))
    expect(codes).toContain('CGT_MINIMUM_RATE_EXEMPTION_NOT_MODELLED')
  })

  it('has no FIRE date when every final candidate fails the core plan, and solves core capital without a reserve', () => {
    const modelInputs = negativeReturnReserveInputs()
    const result = calculateFirePlan(modelInputs)
    const { accumulationPath, rules } = buildWorkingPath(modelInputs, result)
    const candidate = accumulationPath.months.find(({ month }) => month === '2026-09-01')!
    const startingState = toRetirementOpeningState(candidate)
    const request = {
      inputs: modelInputs,
      retirementStartDate: candidate.month,
      projectionEndDate: result.projectionEndDate,
      rules,
    }
    const simulationRequest = { ...request, startingState, nonSuperTaxation: 'person_progressive_ytd' as const }
    const reserveAware = simulateRetirement({ ...simulationRequest, requireFullRetirementCashReserve: true })
    expect(reserveAware.openingRetirementCashReserveAtFireNominal).toBe(200)
    expect(reserveAware.feasible).toBe(true)
    expect(simulateRetirement({ ...simulationRequest, requireFullRetirementCashReserve: false }).feasible).toBe(false)

    const standalone = solveAuthoritativeCapitalRequirement({ ...request, retirementStartingState: startingState })
    expect(standalone.requiredAccessibleCapitalAtRetirementNominal).toBeGreaterThan(candidate.openingNonSuperBalanceNominal)
    expect(standalone.simulationAtRequiredCapital).toMatchObject({
      feasible: true,
      openingRetirementCashReserveAtFireNominal: 0,
    })
    expect(result).toMatchObject({
      financialIndependenceDate: '2026-08-01',
      strategyReadyDate: '2026-08-01',
      fireDate: null,
      capitalRequirementAtFire: null,
      capitalSurplusAtFireReal: null,
    })
    expect(result.assumptionsSummary.performanceDiagnostics).toMatchObject({
      capitalRequirementAtFireSimulations: 0,
      sorRuns: 0,
    })
  })

  it('skips a reserve-only final candidate and selects the first later month that passes both simulations', () => {
    const modelInputs = negativeReturnReserveInputs()
    modelInputs.people[0]!.annualSalaryExcludingSuper = 120
    modelInputs.expenses[1]!.annualAmount = 660
    modelInputs.expenses[1]!.endDate = '2026-08-31'

    const result = calculateFirePlan(modelInputs)
    const { accumulationPath, rules } = buildWorkingPath(modelInputs, result)
    const extraWorkMinimum = addCalendarMonths(
      result.financialIndependenceDate!,
      modelInputs.assumptions.additionalWorkAfterFireMonths,
    )
    const initialCandidate = result.strategyReadyDate! > extraWorkMinimum
      ? result.strategyReadyDate!
      : extraWorkMinimum
    const firstPassingMonth = '2026-10-01'
    const simulateCandidate = (date: ISODate, requireFullRetirementCashReserve: boolean) =>
      simulateRetirement({
        inputs: modelInputs,
        retirementStartDate: date,
        projectionEndDate: result.projectionEndDate,
        startingState: toRetirementOpeningState(accumulationPath.months.find(({ month }) => month === date)!),
        rules,
        nonSuperTaxation: 'person_progressive_ytd',
        requireFullRetirementCashReserve,
      })

    expect(initialCandidate).toBe('2026-09-01')
    for (let date = initialCandidate; date < firstPassingMonth; date = addCalendarMonths(date, 1)) {
      const reserveFeasible = simulateCandidate(date, true).feasible
      const coreFeasible = simulateCandidate(date, false).feasible
      if (date === initialCandidate) {
        expect(reserveFeasible).toBe(true)
        expect(coreFeasible).toBe(false)
      }
      expect(reserveFeasible && coreFeasible, date).toBe(false)
    }
    expect(simulateCandidate(firstPassingMonth, true).feasible).toBe(true)
    expect(simulateCandidate(firstPassingMonth, false).feasible).toBe(true)
    expect(result.fireDate).toBe(firstPassingMonth)
    expect(result.capitalSurplusAtFireReal).toBeGreaterThanOrEqual(0)
    expect(result.assumptionsSummary.performanceDiagnostics).toMatchObject({
      totalCandidateMonthsExamined: 4,
      postAccessFeasibilitySimulationsExecuted: 6,
      fullProgressiveCandidateSimulationsExecuted: 6,
      sorRuns: 4,
    })
    expect(result.assumptionsSummary.performanceDiagnostics).toHaveProperty(
      'sorRuns',
      result.sequenceOfReturns!.scenarios.length,
    )
  })

  it('reports a non-negative core capital surplus at FIRE across reserve scenarios', () => {
    let fireDatesFound = 0
    for (const startingBalance of [1_473, 1_600, 2_000]) {
      for (const reserveMonths of [1, 2, 4]) {
        const modelInputs = negativeReturnReserveInputs()
        modelInputs.nonSuper.balance = startingBalance
        modelInputs.assumptions.retirementCashReserveMonths = reserveMonths
        const result = calculateFirePlan(modelInputs)
        if (result.fireDate === null) continue
        fireDatesFound += 1
        expect(result.capitalSurplusAtFireReal, `balance ${startingBalance}, reserve ${reserveMonths}`)
          .toBeGreaterThanOrEqual(-1e-9)
      }
    }
    expect(fireDatesFound).toBeGreaterThan(0)
  })

  it('reuses the feasible reserve-free FIRE simulation in the capital solve', () => {
    const modelInputs = inputs()
    modelInputs.nonSuper.balance = 2_000
    modelInputs.assumptions.targetAge = 67
    modelInputs.expenses = [{ id: 'living', name: 'Living', annualAmount: 1_200 }]

    const result = calculateFirePlan(modelInputs)
    expect(result.fireDate).toBe(result.projectionStartDate)
    const { accumulationPath, rules } = buildWorkingPath(modelInputs, result)
    const standalone = solveAuthoritativeCapitalRequirement({
      inputs: modelInputs,
      retirementStartDate: result.projectionStartDate,
      projectionEndDate: result.projectionEndDate,
      retirementStartingState: toRetirementOpeningState(accumulationPath.months[0]!),
      rules,
    })

    expect(standalone.upperBoundSource).toBe('candidate')
    expect(result.capitalRequirementAtFire?.totalRequiredAccessibleCapitalAtFireReal)
      .toBe(standalone.requiredAccessibleCapitalAtRetirementNominal)
    expect(result.assumptionsSummary.performanceDiagnostics).toMatchObject({
      authoritativeCapitalSolverSimulations: standalone.simulationsExecuted - 1,
      capitalRequirementAtFireSimulations: standalone.simulationsExecuted - 1,
    })
  })

  it('reports current and projected Age Pension values in the rule set summary', () => {
    const modelInputs = inputs()
    modelInputs.assumptions.inflation = 0.03
    const result = calculateFirePlan(modelInputs)
    expect(result.ruleSetSummary).toMatchObject({
      asOf: {
        pension: {
          requestedDate: '2026-08-01',
          projectedBeyondKnownHorizon: false,
          values: {
            agePensionAge: { status: 'explicit' },
            deemingThresholds: { status: 'explicit' },
            lowerDeemingRate: { status: 'explicit' },
            upperDeemingRate: { status: 'explicit' },
            incomeFreeAreasPerFortnight: { status: 'explicit' },
            incomeTaperPerDollarByEligiblePerson: { status: 'explicit' },
            assetThresholds: { status: 'explicit' },
            assetTaperPerFortnightPerThousandByEligiblePerson: { status: 'explicit' },
            maximumPensionPerFortnight: { status: 'explicit', metadata: { effectiveFrom: '2026-03-20' } },
          },
        },
      },
      projectionEnd: {
        pension: {
          projectedBeyondKnownHorizon: true,
          values: {
            maximumPensionPerFortnight: { status: 'approximated', proxy: 'cpi' },
            deemingThresholds: { status: 'indexed' },
            lowerDeemingRate: { status: 'held' },
          },
        },
      },
    })
  })

  it('reports the explicit source and continuation method for each resolved rule member', () => {
    const modelInputs = inputs()
    modelInputs.assumptions.inflation = 0.03
    const result = calculateFirePlan(modelInputs)
    expect(result.ruleSetSummary).toMatchObject({
      asOf: {
        super: {
          status: 'resolved', requestedDate: '2026-08-01', configuredFuturePolicy: 'hold_nominal',
          appliedFuturePolicy: null, projectedBeyondKnownHorizon: false,
          metadata: { effectiveFrom: '2026-07-01' },
          values: { generalConcessionalCap: { status: 'explicit' } },
        },
      },
      projectionEnd: {
        super: {
          status: 'resolved', requestedDate: result.projectionEndDate, configuredFuturePolicy: 'hold_nominal',
          appliedFuturePolicy: 'statutory_indexation', projectedBeyondKnownHorizon: true,
          explicitKnownHorizonEnd: '2027-06-30', unsupportedStatutoryIndexation: false,
          metadata: { effectiveFrom: '2026-07-01' },
          values: {
            generalConcessionalCap: {
              status: 'indexed', proxy: 'national_wage', appliedFuturePolicy: 'statutory_indexation',
              explicitHorizonEnd: '2027-06-30',
              roundingMethod: 'round down to $2,500 increments',
              metadata: {
                sourceUrl: 'https://www.ato.gov.au/individuals-and-families/super-for-individuals-and-families/super/growing-and-keeping-track-of-your-super/caps-limits-and-tax-on-super-contributions/concessional-contributions-cap',
              },
            },
            generalTransferBalanceCap: { status: 'indexed', proxy: 'cpi' },
            division293Threshold: { status: 'held', proxy: null },
          },
        },
      },
    })
    expect(result.warnings.map(({ code }) => code)).not.toContain('UNSUPPORTED_RULE_INDEXATION')
  })

  it.each([
    ['2026-07-15', 4_020, 0],
    ['2027-07-15', 3_752, 250],
  ] as const)('reports employment tax after offsets from %s', (asOfDate, baseTax, wato) => {
    const modelInputs = inputs()
    modelInputs.asOfDate = asOfDate
    modelInputs.assumptions.inflation = 0.025
    modelInputs.assumptions.additionalWorkAfterFireMonths = 1
    modelInputs.people[0]!.annualSalaryExcludingSuper = 50_000
    modelInputs.people[0]!.realSalaryGrowth = -modelInputs.assumptions.inflation
    const result = calculateFirePlan(modelInputs)
    const month = result.projection[0]!
    const { accumulationPath } = buildWorkingPath(modelInputs, result)
    const annualTax = baseTax + 0.3 * 4_000 - (325 - 0.015 * 4_000) - wato + 980
    const deflator = 1.025 ** (1 / 12)
    expect(month.hasRetired).toBe(false)
    expect(month.householdTaxReal).toBeCloseTo(annualTax / 12 / deflator, 10)
    expect(month.householdEmploymentIncomeReal).toBeCloseTo((50_000 - annualTax) / 12 / deflator, 10)
    expect(accumulationPath.months[0]!.people[0]!.monthlyEmploymentTaxNominal).toBeCloseTo(annualTax / 12, 10)
  })

  it('reports annual concessional headroom in the working month’s real dollars', () => {
    const modelInputs = inputs()
    modelInputs.asOfDate = '2026-07-15'
    modelInputs.assumptions.inflation = 0.025
    modelInputs.assumptions.additionalWorkAfterFireMonths = 1
    modelInputs.people[0]!.annualSalaryExcludingSuper = 100_000
    modelInputs.people[0]!.realSalaryGrowth = -modelInputs.assumptions.inflation

    const month = calculateFirePlan(modelInputs).projection[0]!

    expect(month.hasRetired).toBe(false)
    expect(month.people[0]!.additionalConcessionalContributionHeadroomReal).toBeCloseTo(
      (32_500 - 12_000) / 1.025 ** (1 / 12),
      10,
    )
  })

  it.each([
    ['1960-01-15', true],
    ['1961-08-15', true],
    ['1964-01-15', false],
    ['1967-01-15', false],
  ] as const)('reports working super access for a person born %s', (dateOfBirth, canAccessSuper) => {
    const modelInputs = inputs()
    modelInputs.people[0]!.dateOfBirth = dateOfBirth
    modelInputs.assumptions.additionalWorkAfterFireMonths = 1

    const month = calculateFirePlan(modelInputs).projection[0]!

    expect(month.hasRetired).toBe(false)
    expect(month.people[0]!.canAccessSuper).toBe(canAccessSuper)
  })

  it.each(['single', 'couple'] as const)('reports balances and progressive retirement tax by owner for a %s household', (relationshipStatus) => {
    const modelInputs = inputs()
    modelInputs.household.relationshipStatus = relationshipStatus
    modelInputs.nonSuper.balance = 3_000_000
    modelInputs.assumptions.inflation = 0.025
    modelInputs.assumptions.nonSuperNominalReturnAfterFeesBeforeTax = 0.08
    modelInputs.assumptions.incomeReturnShare = 1
    modelInputs.assumptions.additionalWorkAfterFireMonths = 2
    if (relationshipStatus === 'couple') {
      modelInputs.people.push({ ...modelInputs.people[0]!, id: 'person-b' })
      modelInputs.nonSuper.ownershipShareByPerson = { 'person-a': 0.7, 'person-b': 0.3 }
      modelInputs.nonSuper.futureAdditionsOwnershipShareByPerson = { 'person-a': 0.5, 'person-b': 0.5 }
    }

    const result = calculateFirePlan(modelInputs)
    const { projectionEndDate, fireDate } = result
    expect(fireDate).toBe('2026-10-01')
    const { rules, accumulationPath } = buildWorkingPath(modelInputs, result)
    const { retirementSimulation } = validateFireDate({
      inputs: modelInputs, accumulationPath, fireDate: fireDate!, projectionEndDate, rules,
      calculateCapitalRequirement: false,
    })
    const simulationMonths = retirementSimulation!.months
    const expectedTax = simulationMonths.reduce(
      (sum, month) => sum + month.progressiveInvestmentTax!.monthlyProgressiveTaxSettlementNominal,
      0,
    )
    expect(expectedTax).toBeGreaterThan(0)
    let reportedTax = 0
    for (const month of result.projection) {
      const years = calendarMonthsBetween(firstDayOfMonth(modelInputs.asOfDate), month.date) / 12
      const nominal = (real: number) => toNominalAtDate(real, years, modelInputs.assumptions.inflation)
      expect(sumValues(month.nonSuperBalanceRealByPerson)).toBeCloseTo(month.nonSuperBalanceReal, 6)
      for (const person of month.people) {
        expect(person.nonSuperBalanceReal).toBe(month.nonSuperBalanceRealByPerson[person.id])
      }
      if (!month.hasRetired) {
        const workingMonth = accumulationPath.months.find(({ month: date }) => date === month.date)!
        expect(month.nonSuperOrdinaryInvestmentTaxReal).toBe(0)
        for (const person of month.people) {
          expect(person.retirementOrdinaryInvestmentTaxReal).toBeUndefined()
          expect(nominal(person.nonSuperBalanceReal!)).toBeCloseTo(
            workingMonth.closingNonSuperBalanceByPersonNominal[person.id]!,
            6,
          )
        }
        continue
      }
      const simulationMonth = simulationMonths.find(({ month: date }) => date === month.date)!
      expect(month.householdTaxReal).toBe(0)
      expect(nominal(month.nonSuperOrdinaryInvestmentTaxReal)).toBeCloseTo(
        simulationMonth.progressiveInvestmentTax!.monthlyProgressiveTaxSettlementNominal,
        6,
      )
      for (const person of month.people) {
        expect(nominal(person.retirementOrdinaryInvestmentTaxReal!)).toBeCloseTo(
          simulationMonth.progressiveInvestmentTax!.byPerson[person.id]!.monthlyProgressiveTaxSettlementNominal,
          6,
        )
        expect(nominal(person.nonSuperBalanceReal!)).toBeCloseTo(
          simulationMonth.closingNonSuperBalanceByPersonNominal[person.id]!,
          6,
        )
      }
      reportedTax += nominal(month.nonSuperOrdinaryInvestmentTaxReal)
    }
    expect(reportedTax).toBeCloseTo(expectedTax, 6)
    const balances = result.balancesAtFire!
    expect(sumValues(balances.nonSuperRealByPerson)).toBeCloseTo(balances.nonSuperReal, 6)
    const openingBalances = simulationMonths[0]!.openingNonSuperBalanceByPersonNominal
    for (const [id, balanceReal] of Object.entries(balances.nonSuperRealByPerson)) {
      expect(toNominalAtDate(balanceReal, 2 / 12, modelInputs.assumptions.inflation)).toBeCloseTo(openingBalances[id]!, 6)
    }
  })

  it.each([
    { reserve: 12, extraWork: 0, strategyReadyDate: null },
    { reserve: 0, extraWork: 24, strategyReadyDate: '2026-08-01' },
  ])('preserves core FI validation with $reserve reserve months and $extraWork extra work months', ({ reserve, extraWork, strategyReadyDate }) => {
    const modelInputs = inputs()
    modelInputs.household.assumeAgePensionResidenceEligible = true
    modelInputs.nonSuper.balance = 0
    modelInputs.people[0]!.superBalance = 20_000
    modelInputs.expenses = [{ id: 'living', name: 'Living', annualAmount: 1_200 }]
    modelInputs.assumptions.retirementCashReserveMonths = reserve
    modelInputs.assumptions.additionalWorkAfterFireMonths = extraWork

    const result = calculateFirePlan(modelInputs)
    const { rules, accumulationPath } = buildWorkingPath(modelInputs, result)
    const core = validateFireDate({
      inputs: modelInputs,
      accumulationPath,
      fireDate: result.financialIndependenceDate!,
      projectionEndDate: result.projectionEndDate,
      rules,
      calculateCapitalRequirement: false,
    })

    expect(result).toMatchObject({
      financialIndependenceDate: '2026-08-01',
      strategyReadyDate,
      fireDate: null,
      validation: { authoritativeRetirementSimulationValidated: true },
    })
    expect(result.validation).toEqual(core.validation)
    const coreWarnings = [...core.warnings, ...core.retirementSimulation!.warnings]
    expect(coreWarnings.map(({ code }) => code)).toContain('AGE_PENSION_TAX_APPROXIMATED')
    expect(result.warnings).toEqual(expect.arrayContaining(coreWarnings))
  })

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
    expect(month.nonSuperOrdinaryInvestmentTaxReal).toBeCloseTo(-firstMonthFrankingRefund, 12)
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

  it.each([
    { dateOfBirth: '1960-01-15', accessDate: '2025-01-15', reachesFire: true },
    { dateOfBirth: '1960-01-15', accessDate: '2025-01-15', reachesFire: false },
    { dateOfBirth: '1961-07-20', accessDate: '2026-07-20', reachesFire: true },
    { dateOfBirth: '1961-07-20', accessDate: '2026-07-20', reachesFire: false },
  ] as const)('uses the first projection balance for earlier super access ($dateOfBirth, reaches FIRE: $reachesFire)', ({ dateOfBirth, accessDate, reachesFire }) => {
    const modelInputs = inputs()
    modelInputs.people[0]!.dateOfBirth = dateOfBirth
    modelInputs.people[0]!.superBalance = 300_000
    if (!reachesFire) {
      modelInputs.assumptions.targetEndingBalanceReal = 1_000_000
      modelInputs.nonSuper.balance = 0
      modelInputs.expenses = [{ id: 'living', name: 'Living', annualAmount: 1_200_000 }]
    }

    const result = calculateFirePlan(modelInputs)
    if (reachesFire) {
      expect(result.fireDate).not.toBeNull()
    } else {
      expect(result.fireDate).toBeNull()
    }
    const access = result.superAccessByPerson['person-a']!
    expect(access.accessDate).toBe(accessDate)
    expect(result.projectionStartDate).toBe('2026-08-01')
    expect(firstDayOfMonth(access.accessDate) < result.projectionStartDate).toBe(true)
    const firstRow = result.projection[0]!
    expect(firstRow.date).toBe(result.projectionStartDate)
    const person = firstRow.people.find(({ id }) => id === 'person-a')!
    expect(access.projectedBalanceAtAccessReal).not.toBeNull()
    expect(access.projectedBalanceAtAccessReal).toBeCloseTo(
      person.superAccumulationBalanceReal + person.superRetirementBalanceReal,
      6,
    )
  })

  it('reports the raised preservation date and delays retirement super withdrawals until that month', () => {
    const modelInputs = inputs()
    modelInputs.people[0]!.dateOfBirth = '1967-09-10'
    modelInputs.people[0]!.superBalance = 10_000
    modelInputs.assumptions.targetAge = 63
    // Fund 37 months from August 2026 through August 2029 at $100 per month.
    modelInputs.nonSuper.balance = 3_700
    modelInputs.expenses = [{ id: 'living', name: 'Living', annualAmount: 1_200 }]
    const rules = raisedSuperAccessRules

    const result = calculateFirePlan(modelInputs, { rules })
    expect(result.fireDate).toBe('2026-08-01')
    expect(result.superAccessByPerson['person-a']!.accessDate).toBe('2029-09-10')

    const { projectionStartDate, projectionEndDate } = result
    // Exhaust non-super after 12 months so the simulation attempts to draw on super before access.
    const simulationInputs = { ...modelInputs, nonSuper: { ...modelInputs.nonSuper, balance: 1_200 } }
    const accumulationPath = buildWorkingAccumulationPath({ inputs: simulationInputs, projectionStartDate, projectionEndDate, rules })
    const simulation = simulateRetirement({
      inputs: simulationInputs,
      retirementStartDate: projectionStartDate,
      projectionEndDate,
      startingState: toRetirementOpeningState(accumulationPath.months[0]!),
      rules,
    })
    expect(simulation.firstUnfundedMonth).toBe('2027-08-01')
    const firstSuperWithdrawal = simulation.months.find(({ withdrawals }) => withdrawals.some(
      ({ accountType, personId }) => personId === 'person-a' &&
        (accountType === 'retirement_phase_super' || accountType === 'accessible_accumulation_super'),
    ))
    expect(firstSuperWithdrawal?.month).toBe('2029-09-01')
  })

  it('uses the lowered unrestricted access date in the working projection', () => {
    const modelInputs = inputs()
    modelInputs.people[0]!.dateOfBirth = '1963-08-20'
    modelInputs.people[0]!.superBalance = 10_000
    modelInputs.expenses = [{ id: 'living', name: 'Living', annualAmount: 1_200_000 }]

    const result = calculateFirePlan(modelInputs, { rules: loweredSuperAccessRules })

    expect(result.fireDate).toBeNull()
    expect(result.projection.find(({ date }) => date === '2027-06-01')?.people[0]?.canAccessSuper).toBe(false)
    expect(result.projection.find(({ date }) => date === '2027-07-01')?.people[0]?.canAccessSuper).toBe(true)
  })

  it('reports immediate FIRE when the projection ends before first super access', () => {
    const modelInputs = inputs()
    modelInputs.people[0]!.dateOfBirth = '1990-03-15'
    modelInputs.assumptions.targetAge = 37
    modelInputs.assumptions.targetEndingBalanceReal = 5_000
    modelInputs.expenses = [{ id: 'living', name: 'Living', annualAmount: 12_000 }]
    modelInputs.nonSuper.balance = 100_000

    const result = calculateFirePlan(modelInputs)

    expect(result.projectionEndDate).toBe('2027-03-01')
    expect(result.projectionStartDate).toBe('2026-08-01')
    expect(result.fireDate).toBe(result.projectionStartDate)
    const access = result.superAccessByPerson['person-a']!
    expect(access.accessDate).toBe('2050-03-15')
    expect(access.accessDate > result.projectionEndDate).toBe(true)
    expect(access.projectedBalanceAtAccessReal).toBeNull()
    expect(result.capitalRequirementAtFire).toMatchObject({
      preSuperLivingCapitalAtFireReal: 8_000,
      preSuperMortgageCapitalAtFireReal: 0,
      postSuperFundingGapAtFirstAccessReal: 0,
      positivePostSuperGapCapitalAtFireReal: 0,
      analyticalTotalRequiredAccessibleCapitalAtFireReal: 8_000,
    })
    const requirement = result.capitalRequirementAtFire!
    const total = requirement.totalRequiredAccessibleCapitalAtFireReal
    expect(total).toBeGreaterThanOrEqual(13_000)
    expect(total).toBeLessThanOrEqual(13_001)
    expect(requirement.simulationAdjustmentReal).toBe(total - 8_000)
    expect(result.fireNumberTodayReal).toBe(total)
    expect(result.warnings.map(({ code }) => code)).not.toContain('SOLVER_FAILED_TO_BRACKET')
    expect(result.assumptionsSummary.performanceDiagnostics).toMatchObject({
      signedGapSolverCalls: 0,
      signedGapSolverIterations: 0,
    })
  })

  it('reports a null super access balance after plan end when FIRE is not reached', () => {
    const modelInputs = inputs()
    modelInputs.people[0]!.dateOfBirth = '1990-03-15'
    modelInputs.assumptions.targetAge = 37
    modelInputs.assumptions.targetEndingBalanceReal = 5_000
    modelInputs.nonSuper.balance = 0
    modelInputs.expenses = [{ id: 'living', name: 'Living', annualAmount: 1_200_000 }]

    const result = calculateFirePlan(modelInputs)

    expect(result.fireDate).toBeNull()
    expect(result.superAccessByPerson['person-a']!.projectedBalanceAtAccessReal).toBeNull()
  })

  it.each([
    { nonSuper: 0, living: 1_200_000, reachesFire: false },
    { nonSuper: 2_000_000, living: 40_000, reachesFire: true },
  ])('uses the projection for super access within the plan (reaches FIRE: $reachesFire)', ({ nonSuper, living, reachesFire }) => {
    const modelInputs = inputs()
    modelInputs.people[0]!.dateOfBirth = '1980-01-15'
    modelInputs.people[0]!.superBalance = 200_000
    modelInputs.assumptions.superNominalReturnAfterFeesBeforeTax = 0.04
    if (!reachesFire) modelInputs.assumptions.targetEndingBalanceReal = 1_000_000
    modelInputs.nonSuper.balance = nonSuper
    modelInputs.expenses = [{ id: 'living', name: 'Living', annualAmount: living }]

    const result = calculateFirePlan(modelInputs)
    const access = result.superAccessByPerson['person-a']!
    const accessMonth = firstDayOfMonth(access.accessDate)

    if (reachesFire) {
      expect(result.fireDate).not.toBeNull()
      expect(result.fireDate! < accessMonth).toBe(true)
    } else {
      expect(result.fireDate).toBeNull()
    }

    const row = result.projection.find(({ date }) => date === accessMonth)
    expect(row).toBeDefined()
    const person = row!.people.find(({ id }) => id === 'person-a')!
    expect(access.projectedBalanceAtAccessReal).toBeCloseTo(
      person.superAccumulationBalanceReal + person.superRetirementBalanceReal,
      6,
    )
    if (!reachesFire) {
      const years = calendarMonthsBetween(firstDayOfMonth(modelInputs.asOfDate), accessMonth) / 12
      expect(access.projectedBalanceAtAccessReal).not.toBeCloseTo(
        toAsOfReal(200_000, years, modelInputs.assumptions.inflation),
        6,
      )
    }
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
    expect(result.validation).toEqual({
      authoritativeRetirementSimulationValidated: false,
      firstUnfundedMonth: '2026-08-01',
    })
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

function sumValues(amounts: Record<string, number>): number {
  return Object.values(amounts).reduce((sum, amount) => sum + amount, 0)
}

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
