import { describe, expect, it } from 'vitest'

import { buildSecondaryFireResultView } from '../../src/features/calculator/fireResultView'
import type { FireResult } from '../../src/types/result'
import type { ProjectionMonth } from '../../src/types/projection'

function month(overrides: Partial<ProjectionMonth> = {}): ProjectionMonth {
  return {
    date: '2030-01-01', people: [{ id: 'you', exactAge: 50, superAccumulationBalanceReal: 500_000, superRetirementBalanceReal: 0, canAccessSuper: false, grossConcessionalContributionsReal: 0, additionalConcessionalContributionHeadroomReal: 0, contributionsTaxReal: 0, division293TaxReal: 0 }],
    nonSuperBalanceReal: 400_000, nonSuperBalanceRealByPerson: { you: 400_000 }, ringfencedOffsetEmergencyCashReal: 80_000,
    debtBalanceReal: 180_000, householdEmploymentIncomeReal: 0,
    householdTaxReal: 0, nonSuperOrdinaryInvestmentTaxReal: 0, nonSuperInvestmentTaxDragReal: 0, superInvestmentTaxDragReal: 0, estimatedFutureCgtDragReal: 0, expensesReal: 5_000, debtRepaymentsReal: 2_000,
    agePensionReal: 0, householdSpendingReal: 7_000, retirementPortfolioWithdrawalsReal: 7_000,
    mortgageExcessOffsetReal: 0, retirementCashReserveReal: 0, cashReservesReal: 80_000,
    accessibleInvestableAssetsReal: 400_000, totalInvestableAssetsReal: 900_000,
    hasRetired: true, warnings: [], ...overrides,
  }
}

function resultWithGap(signedGap: number, positiveAtFire: number): FireResult {
  return {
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
    validation: { authoritativeRetirementSimulationValidated: true }, ruleSetSummary: {}, assumptionsSummary: {}, warnings: [], projection: [],
  }
}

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
})
