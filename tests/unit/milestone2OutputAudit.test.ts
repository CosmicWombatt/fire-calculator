import { expect, it } from 'vitest'
import { calculateFirePlan } from '../../src/model/calculateFirePlan'
import { exampleInputs } from '../../src/features/calculator/exampleInputs'

it('audits the Milestone 5 authoritative-capital production output', () => {
  const result = calculateFirePlan(structuredClone(exampleInputs))
  expect({
    financialIndependenceDate: result.financialIndependenceDate,
    strategyReadyDate: result.strategyReadyDate,
    fireDate: result.fireDate,
    fireNumberTodayReal: result.fireNumberTodayReal,
    accessibleNonSuperAtFireReal: result.accessibleNonSuperAtFireReal,
    capitalRequirementAtFire: result.capitalRequirementAtFire,
  }).toEqual({
    financialIndependenceDate: '2033-12-01',
    strategyReadyDate: '2033-12-01',
    fireDate: '2033-12-01',
    fireNumberTodayReal: 1_547_892.837524414,
    accessibleNonSuperAtFireReal: 999_597.2469767919,
    capitalRequirementAtFire: {
      preSuperLivingCapitalAtFireReal: 727_905.3086261187,
      preSuperMortgageCapitalAtFireReal: 264_215.2659661856,
      postSuperFundingGapAtFirstAccessReal: -479_024.46437454404,
      positivePostSuperGapCapitalAtFireReal: 0,
      analyticalTotalRequiredAccessibleCapitalAtFireReal: 992_120.5745923042,
      simulationAdjustmentReal: -369.3827810343355,
      totalRequiredAccessibleCapitalAtFireReal: 991_751.1918112698,
    },
  })
  expect(result.projectedEndingBalanceAtFireReal).toBeCloseTo(
    594_597.8447828296,
    8,
  )
  expect(
    result.capitalRequirementAtFire!.analyticalTotalRequiredAccessibleCapitalAtFireReal +
      result.capitalRequirementAtFire!.simulationAdjustmentReal,
  ).toBe(result.capitalRequirementAtFire!.totalRequiredAccessibleCapitalAtFireReal)
  const firstRetiredMonth = result.projection.find(({ hasRetired }) => hasRetired)!
  expect({
    nonSuperBalanceReal: firstRetiredMonth.nonSuperBalanceReal,
    debtBalanceReal: firstRetiredMonth.debtBalanceReal,
    retirementCashReserveReal: firstRetiredMonth.retirementCashReserveReal,
    retirementPortfolioWithdrawalsReal:
      firstRetiredMonth.retirementPortfolioWithdrawalsReal,
  }).toEqual({
    nonSuperBalanceReal: 994_906.9875858084,
    debtBalanceReal: 280_038.7740327787,
    retirementCashReserveReal: 0,
    retirementPortfolioWithdrawalsReal: 9_169.981786383356,
  })
  expect(result.sequenceOfReturns!.scenarios.map((scenario) => ({
    id: scenario.id,
    passed: scenario.passed,
    failureDate: scenario.failureDate,
  }))).toEqual([
    { id: 'expected', passed: true, failureDate: null },
    { id: 'early_downturn', passed: false, failureDate: '2043-06-01' },
    { id: 'market_crash', passed: false, failureDate: '2041-01-01' },
    { id: 'extended_downturn', passed: false, failureDate: '2040-06-01' },
  ])
  const expectedScenarioEndings = [
    594_597.8447828296,
    586_427.7081903539,
    586_427.7081903681,
    586_427.7081903699,
  ]
  result.sequenceOfReturns!.scenarios.forEach((scenario, index) => {
    expect(scenario.projectedEndingAssetsReal).toBeCloseTo(
      expectedScenarioEndings[index]!,
      8,
    )
  })
}, 20_000)
