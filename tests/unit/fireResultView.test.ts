import { describe, expect, it } from 'vitest'

import { assessRuleCurrency, MODEL_VERSION } from '../../src/engine'
import { buildSecondaryFireResultView, capitalBreakdownUnavailable, solverFailureLines } from '../../src/features/calculator/fireResultView'
import type { FireResult } from '../../src/types/result'
import type { ProjectionMonth } from '../../src/types/projection'
import { ledgerAccount } from '../../src/model/workingProjectionLedger'
import { emptyRuleSetSummary } from '../helpers/emptyRuleSetSummary'

function month(overrides: Partial<ProjectionMonth> = {}): ProjectionMonth {
  return {
    date: '2030-01-01', people: [{
      id: 'you', exactAge: 50, superAccumulationBalanceReal: 500_000, superRetirementBalanceReal: 0,
      canAccessSuper: false, grossConcessionalContributionsReal: 0, additionalConcessionalContributionHeadroomReal: 0,
      contributionsTaxReal: 0, division293TaxReal: 0, grossEmploymentIncomeReal: 0, incomeTaxReal: 0,
      medicareLevyReal: 0, netEmploymentIncomeReal: 0, deductibleInterestTaxBenefitReal: 0, division293PaidFromCashReal: 0,
    }],
    nonSuperBalanceReal: 400_000, nonSuperBalanceRealByPerson: { you: 400_000 }, ringfencedOffsetEmergencyCashReal: 80_000,
    debtBalanceReal: 180_000, householdEmploymentIncomeReal: 0,
    householdTaxReal: 0, nonSuperOrdinaryInvestmentTaxReal: 0, nonSuperInvestmentTaxDragReal: 0, superInvestmentTaxDragReal: 0, estimatedFutureCgtDragReal: 0, expensesReal: 5_000, debtRepaymentsReal: 2_000,
    agePensionReal: 0, householdSpendingReal: 7_000, retirementPortfolioWithdrawalsReal: 7_000,
    mortgageExcessOffsetReal: 0, retirementCashReserveReal: 0, cashReservesReal: 80_000,
    accessibleInvestableAssetsReal: 400_000, totalInvestableAssetsReal: 900_000,
    ledger: {
      nonSuperByPerson: { you: ledgerAccount(400_000, {}, 400_000) },
      superAccumulationByPerson: { you: ledgerAccount(500_000, {}, 500_000) },
      superRetirementByPerson: { you: ledgerAccount(0, {}, 0) },
      emergencyFund: ledgerAccount(80_000, {}, 80_000),
      mortgageExcessOffset: ledgerAccount(0, {}, 0),
      retirementCashReserve: ledgerAccount(0, {}, 0),
      privateDebt: ledgerAccount(180_000, {}, 180_000),
      deductibleDebt: ledgerAccount(0, {}, 0),
    },
    hasRetired: true, unfundedCashFlowReal: 0, todayDollarFactor: 1, warnings: [], ...overrides,
  }
}

function resultWithGap(signedGap: number, positiveAtFire: number): FireResult {
  return {
    modelVersion: MODEL_VERSION,
    asOfDate: '2026-01-01', projectionStartDate: '2026-01-01', projectionEndDate: '2060-01-01',
    financialIndependenceDate: '2030-01-01', strategyReadyDate: '2030-01-01', fireDate: '2030-01-01', fireAgeByPerson: { you: 50 }, yearsToFire: 4, fireNumberTodayReal: 900_000,
    capitalRequirementAtFire: {
      preSuperLivingCapitalAtFireReal: 620_000,
      preSuperMortgageCapitalAtFireReal: 180_000,
      postSuperFundingGapAtFirstAccessReal: signedGap,
      positivePostSuperGapCapitalAtFireReal: positiveAtFire,
      analyticalTotalRequiredAccessibleCapitalAtFireReal: 800_000 + positiveAtFire,
      simulationAdjustmentReal: 0,
      totalRequiredAccessibleCapitalAtFireReal: 800_000 + positiveAtFire,
    },
    accessibleNonSuperAtFireReal: 1_000_000,
    ringfencedOffsetEmergencyCashAtFireReal: 80_000,
    mortgageExcessOffsetAtFireReal: 0, mortgageOffsetBalanceAtFireReal: 80_000,
    capitalSurplusAtFireReal: 1,
    additionalWorkAfterFireMonths: 0,
    targetAge: 95, targetEndingBalanceReal: 100_000,
    projectedEndingBalanceAtFireReal: 100_000,
    additionalProjectedLegacyFromAdditionalWorkReal: 0,
    concessionalCapHeadroomRealByPerson: { you: 0 },
    superAccessByPerson: { you: { accessDate: '2040-01-01', projectedBalanceAtAccessReal: 500_000 } },
    sequenceOfReturns: null,
    validation: { authoritativeRetirementSimulationValidated: true },
    ruleSetSummary: emptyRuleSetSummary('2026-01-01', '2060-01-01'),
    ruleCurrency: assessRuleCurrency('2026-01-01'),
    assumptionsSummary: {}, warnings: [], firstUnfundedMonthInProjection: null, projection: [],
  }
}

const solverWarning = { code: 'SOLVER_FAILED_TO_BRACKET', message: 'Solver diagnostic.' } as const
const fundingFailureLine = 'A reliable retirement funding requirement could not be found for these inputs.'
const breakdownFailureLine = "The breakdown of this amount couldn't be calculated. The total comes from the full retirement projection."
const retireTodayFailureLine = "Investments needed to retire today couldn't be calculated for these inputs."

function resultWithBreakdownFailure(): FireResult {
  const result = resultWithGap(0, 0)
  const requirement = result.capitalRequirementAtFire!
  requirement.preSuperLivingCapitalAtFireReal = 0
  requirement.preSuperMortgageCapitalAtFireReal = 0
  requirement.analyticalTotalRequiredAccessibleCapitalAtFireReal = 0
  requirement.simulationAdjustmentReal = requirement.totalRequiredAccessibleCapitalAtFireReal
  result.warnings = [solverWarning]
  return result
}

function resultWithCapital(living: number, mortgage: number, afterSuper: number, total: number): FireResult {
  const result = resultWithGap(afterSuper, afterSuper)
  const analyticalTotal = living + mortgage + afterSuper
  result.capitalRequirementAtFire = {
    preSuperLivingCapitalAtFireReal: living,
    preSuperMortgageCapitalAtFireReal: mortgage,
    postSuperFundingGapAtFirstAccessReal: afterSuper,
    positivePostSuperGapCapitalAtFireReal: afterSuper,
    analyticalTotalRequiredAccessibleCapitalAtFireReal: analyticalTotal,
    simulationAdjustmentReal: total - analyticalTotal,
    totalRequiredAccessibleCapitalAtFireReal: total,
  }
  return result
}

describe('capital reconciliation disclosure rows', () => {
  it('reconciles the rounded quick estimate and a positive adjustment to the rounded total', () => {
    const view = buildSecondaryFireResultView(resultWithCapital(598_040, 180_030, 139_960, 962_345))!
    expect(view.reconciliationRows).toEqual([
      { label: 'Living costs before super is available (quick estimate)', value: 598_000 },
      { label: 'Mortgage costs before super is available', value: 180_000 },
      { label: 'Extra capital needed after super access', value: 140_000 },
      { label: 'Adjustment from the full retirement projection', value: 44_000 },
      { label: 'Total investments needed at retirement', value: 962_000 },
    ])
    expect(view.reconciliationRows.slice(0, 4).reduce((sum, row) => sum + row.value, 0)).toBe(962_000)
  })

  it.each([
    [650_049, 0, 637_900, 650_000, -12_000, 638_000],
    [500_020, 0, 500_000, 500_000, 0, 500_000],
    [500_020, 40, 500_000, 500_000, 0, 500_000],
    [5_649, 0, 5_678.4, 5_600, 80, 5_680],
  ])('reconciles living costs of %i and mortgage costs of %i to a total of %s', (living, mortgage, total, displayedLiving, adjustment, displayedTotal) => {
    const view = buildSecondaryFireResultView(resultWithCapital(living, mortgage, 0, total))!
    expect(view.rows).toEqual([{ label: 'Living costs before super is available', value: displayedTotal }])
    expect(view.reconciliationRows).toEqual([
      { label: 'Living costs before super is available (quick estimate)', value: displayedLiving },
      { label: 'Adjustment from the full retirement projection', value: adjustment },
      { label: 'Total investments needed at retirement', value: displayedTotal },
    ])
  })

  it('omits the disclosure rows when the breakdown or requirement is unavailable', () => {
    expect(buildSecondaryFireResultView(resultWithBreakdownFailure())!.reconciliationRows).toEqual([])
    const result = { ...resultWithGap(0, 0), capitalRequirementAtFire: null }
    expect(buildSecondaryFireResultView(result)!.reconciliationRows).toEqual([])
  })

  it('always adds to the main displayed total across rounding boundaries', () => {
    for (let seed = 0; seed < 300; seed += 1) {
      const result = resultWithCapital(seed * 3_271.75, seed % 83, seed % 107, seed * 3_117.5 + 17.5)
      const view = buildSecondaryFireResultView(result)!
      const total = view.reconciliationRows.at(-1)?.value
      expect(total).toBe(view.totalRequiredAtFire)
      expect(view.reconciliationRows.slice(0, -1).reduce((sum, row) => sum + row.value, 0)).toBe(total)
    }
  })
})

describe('solver failure details', () => {
  it('reports an unavailable retirement funding requirement', () => {
    const result = { ...resultWithGap(0, 0), warnings: [solverWarning], capitalRequirementAtFire: null }
    expect(solverFailureLines(result)).toEqual([fundingFailureLine])
    expect(capitalBreakdownUnavailable(result)).toBe(false)
  })

  it('reports a breakdown failure when the authoritative total is available', () => {
    const result = resultWithBreakdownFailure()
    expect(solverFailureLines(result)).toEqual([breakdownFailureLine])
    expect(capitalBreakdownUnavailable(result)).toBe(true)
  })

  it('reports an unavailable retire-today amount without treating a populated breakdown as failed', () => {
    const result = { ...resultWithGap(150_000, 140_000), warnings: [solverWarning], fireNumberTodayReal: null }
    expect(solverFailureLines(result)).toEqual([retireTodayFailureLine])
    expect(capitalBreakdownUnavailable(result)).toBe(false)
  })

  it('orders either retirement-date failure before the retire-today failure', () => {
    const breakdownFailure = { ...resultWithBreakdownFailure(), fireNumberTodayReal: null }
    const fundingFailure = { ...breakdownFailure, capitalRequirementAtFire: null }
    expect(solverFailureLines(breakdownFailure)).toEqual([breakdownFailureLine, retireTodayFailureLine])
    expect(solverFailureLines(fundingFailure)).toEqual([fundingFailureLine, retireTodayFailureLine])
  })

  it('requires a warning even when the breakdown is zero and the retire-today amount is unavailable', () => {
    const result = { ...resultWithBreakdownFailure(), warnings: [], fireNumberTodayReal: null }
    expect(solverFailureLines(result)).toEqual([])
    expect(capitalBreakdownUnavailable(result)).toBe(false)
  })
})

describe('secondary FIRE result mapping', () => {
  it('preserves a null super access balance after plan end', () => {
    const result = resultWithGap(0, 0)
    result.superAccessByPerson.you = { accessDate: '2065-01-01', projectedBalanceAtAccessReal: null }

    expect(buildSecondaryFireResultView(result)!.superAccess[0]!.balance).toBeNull()
  })

  it('places a positive super top-up inside the additive capital rows', () => {
    const view = buildSecondaryFireResultView(resultWithGap(150_000, 140_000))!
    expect(view.rows).toEqual([
      { label: 'Living costs before super is available', value: 620_000 },
      { label: 'Mortgage costs before super is available', value: 180_000 },
      { label: 'Extra capital needed after super access', value: 140_000 },
    ])
    expect(view.totalRequiredAtFire).toBe(940_000)
    expect(view.rows.reduce((sum, row) => sum + row.value, 0)).toBe(view.totalRequiredAtFire)
    expect(view.superFundingSurplus).toBeNull()
  })

  it('presents a negative signed gap as a separate absolute surplus', () => {
    const view = buildSecondaryFireResultView(resultWithGap(-65_000, 0))!
    expect(view.rows.some(({ label }) => label === 'Extra capital needed after super access')).toBe(false)
    expect(view.superFundingSurplus).toBe(65_000)
    expect(view.totalRequiredAtFire).toBe(800_000)
    expect(view.emergencyFund).toBe(80_000)
  })

  it('absorbs a signed projection adjustment into living costs and reconciles to one total', () => {
    for (const adjustment of [-25_000, 30_000]) {
      const result = resultWithGap(150_000, 140_000)
      result.capitalRequirementAtFire!.simulationAdjustmentReal = adjustment
      result.capitalRequirementAtFire!.totalRequiredAccessibleCapitalAtFireReal =
        result.capitalRequirementAtFire!
          .analyticalTotalRequiredAccessibleCapitalAtFireReal + adjustment
      const view = buildSecondaryFireResultView(result)!
      expect(view.rows[0]).toEqual({
        label: 'Living costs before super is available',
        value: 620_000 + adjustment,
      })
      expect(view.rows.map(({ label }) => label)).not.toContain('Projection and tax adjustment')
      expect(view.capitalRowsReconcile).toBe(true)
      expect(view.rows.reduce((sum, row) => sum + row.value, 0)).toBe(
        view.totalRequiredAtFire,
      )
    }
  })

  it('omits a zero super position and does not promote candidate surplus', () => {
    const view = buildSecondaryFireResultView(resultWithGap(0, 0))!
    expect(view.rows).toHaveLength(2)
    expect(view.superFundingSurplus).toBeNull()
    expect(view).not.toHaveProperty('capitalSurplusAtFireReal')
  })

  it('reconciles displayed rows exactly after each component is rounded to currency precision', () => {
    const result = resultWithGap(150_000, 139_999.6)
    result.capitalRequirementAtFire = {
      ...result.capitalRequirementAtFire!,
      preSuperLivingCapitalAtFireReal: 620_000.1,
      preSuperMortgageCapitalAtFireReal: 180_000.4,
      simulationAdjustmentReal: 0.3,
      totalRequiredAccessibleCapitalAtFireReal: 940_000.4,
    }
    const view = buildSecondaryFireResultView(result)!
    expect(view.rows).toEqual([
      { label: 'Living costs before super is available', value: 620_000 },
      { label: 'Mortgage costs before super is available', value: 180_000 },
      { label: 'Extra capital needed after super access', value: 140_000 },
    ])
    expect(view.totalRequiredAtFire).toBe(940_000)
    expect(view.capitalRowsReconcile).toBe(true)
  })

  it('reconciles headline and detail precision in the displayed capital breakdown', () => {
    const result = resultWithGap(150_000, 140_050)
    result.capitalRequirementAtFire!.totalRequiredAccessibleCapitalAtFireReal = 1_234_567.89
    result.capitalRequirementAtFire!.preSuperMortgageCapitalAtFireReal = 180_049.9

    const view = buildSecondaryFireResultView(result)!
    expect(view.rows).toEqual([
      { label: 'Living costs before super is available', value: 909_900 },
      { label: 'Mortgage costs before super is available', value: 180_000 },
      { label: 'Extra capital needed after super access', value: 140_100 },
    ])
    expect(view.totalRequiredAtFire).toBe(1_230_000)
    expect(view.capitalRowsReconcile).toBe(true)
  })

  it('reconciles a headline total below $10,000 without rounding the living row again', () => {
    const result = resultWithGap(0, 0)
    result.capitalRequirementAtFire!.totalRequiredAccessibleCapitalAtFireReal = 5_678.4
    result.capitalRequirementAtFire!.preSuperMortgageCapitalAtFireReal = 1_234

    const view = buildSecondaryFireResultView(result)!
    expect(view.rows).toEqual([
      { label: 'Living costs before super is available', value: 4_480 },
      { label: 'Mortgage costs before super is available', value: 1_200 },
    ])
    expect(view.totalRequiredAtFire).toBe(5_680)
    expect(view.rows.reduce((sum, row) => sum + row.value, 0)).toBe(view.totalRequiredAtFire)
  })

  it('omits a mortgage row that rounds to zero', () => {
    const result = resultWithGap(0, 0)
    result.capitalRequirementAtFire!.preSuperMortgageCapitalAtFireReal = 49.9

    const view = buildSecondaryFireResultView(result)!
    expect(view.rows).toEqual([
      { label: 'Living costs before super is available', value: view.totalRequiredAtFire },
    ])
  })

  it('does not create a successful secondary summary for no-FIRE results', () => {
    const result = resultWithGap(0, 0)
    result.fireDate = null
    result.capitalRequirementAtFire = null
    expect(buildSecondaryFireResultView(result)).toBeNull()
  })

  it('maps assets from engine accessibility and keeps non-super separate', () => {
    const result = resultWithGap(0, 0)
    result.projection = [
      month(),
      month({ date: '2040-01-01', people: [{ ...month().people[0]!, exactAge: 60, canAccessSuper: true }], nonSuperBalanceReal: 300_000, accessibleInvestableAssetsReal: 800_000 }),
    ]
    const view = buildSecondaryFireResultView(result)!
    expect(view.assets).toEqual([
      { date: '2030-01-01', accessible: 400_000, nonSuper: 400_000, cashReserves: 80_000, retirementReserve: 0, emergencyFund: 80_000, excessOffset: 0 },
      { date: '2040-01-01', accessible: 800_000, nonSuper: 300_000, cashReserves: 80_000, retirementReserve: 0, emergencyFund: 80_000, excessOffset: 0 },
    ])
    expect(view.events).toContainEqual({ date: '2040-01-01', label: 'You — super accessible', kind: 'super' })
  })

  it('keeps base chart data unchanged when sequence results are present', () => {
    const result = resultWithGap(0, 0)
    result.projection = [month()]
    result.sequenceOfReturns = {
      retirementCashReserveMonths: 12,
      targetRetirementCashReserveAtFireReal: 60_000,
      openingRetirementCashReserveAtFireReal: 60_000,
      retirementCashReserveShortfallAtFireReal: 0,
      scenarios: [],
    }
    expect(buildSecondaryFireResultView(result)!.assets[0]).toEqual({
      date: '2030-01-01', accessible: 400_000, nonSuper: 400_000,
      cashReserves: 80_000, retirementReserve: 0, emergencyFund: 80_000, excessOffset: 0,
    })
  })

  it('keeps retirement reserve and Emergency cash separately available to chart tooltips', () => {
    const result = resultWithGap(0, 0)
    result.projection = [month({
      retirementCashReserveReal: 60_000,
      cashReservesReal: 140_000,
    })]
    expect(buildSecondaryFireResultView(result)!.assets[0]).toMatchObject({
      cashReserves: 140_000,
      retirementReserve: 60_000,
      emergencyFund: 80_000,
    })
  })

  it('annualises already-real monthly spending and portfolio withdrawals', () => {
    const result = resultWithGap(0, 0)
    result.projection = [month()]
    const view = buildSecondaryFireResultView(result)!
    expect(view.funding[0]).toEqual({ date: '2030-01-01', householdSpending: 84_000, livingExpenses: 60_000, mortgage: 24_000, portfolioFunding: 84_000 })
  })

  it('finds household Age Pension from the first positive modelled month', () => {
    const result = resultWithGap(0, 0)
    result.projection = [month(), month({ date: '2047-06-01', agePensionReal: 900 })]
    expect(buildSecondaryFireResultView(result)!.agePensionStart).toEqual({ date: '2047-06-01', alreadyReceiving: false })
  })

  it('marks a mortgage paid off through repayments in the first projected month', () => {
    const result = resultWithGap(0, 0)
    result.projection = [
      month({ debtBalanceReal: 0 }),
      month({ date: '2030-02-01', debtBalanceReal: 1 }),
      month({ date: '2030-03-01', debtBalanceReal: 0 }),
    ]
    expect(buildSecondaryFireResultView(result)!.events.filter(({ kind }) => kind === 'mortgage'))
      .toEqual([{ date: '2030-01-01', label: 'Mortgage paid off', kind: 'mortgage' }])
  })

  it('marks a payoff at FIRE in the first projected month without monthly repayments', () => {
    const result = resultWithGap(0, 0)
    result.fireDate = '2030-01-15'
    result.projection = [month({ debtBalanceReal: 0, debtRepaymentsReal: 0 })]
    result.mortgagesAtFire = [{
      id: 'home', treatment: 'pay_off', projectedBalanceReal: 180_000,
      mortgageOffsetBalanceReal: 0, ringfencedOffsetEmergencyCashReal: 0,
      offsetAvailableForPayoffReal: 0, remainingPayoffFromAccessibleAssetsReal: 180_000,
    }]
    expect(buildSecondaryFireResultView(result)!.events.filter(({ kind }) => kind === 'mortgage'))
      .toEqual([{ date: '2030-01-01', label: 'Mortgage paid off', kind: 'mortgage' }])
  })

  it('omits a payoff marker when there is no mortgage to pay off', () => {
    const result = resultWithGap(0, 0)
    result.projection = [month({ debtBalanceReal: 0, debtRepaymentsReal: 0 })]
    expect(buildSecondaryFireResultView(result)!.events.filter(({ kind }) => kind === 'mortgage')).toEqual([])
  })

  it('marks the first later month in which a positive mortgage is paid off', () => {
    const result = resultWithGap(0, 0)
    result.projection = [
      month(),
      month({ date: '2030-02-01', debtBalanceReal: 0 }),
      month({ date: '2030-03-01', debtBalanceReal: 0, debtRepaymentsReal: 0 }),
    ]
    expect(buildSecondaryFireResultView(result)!.events.filter(({ kind }) => kind === 'mortgage'))
      .toEqual([{ date: '2030-02-01', label: 'Mortgage paid off', kind: 'mortgage' }])
  })
})
