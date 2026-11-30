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
    fireNumberTodayReal: 1_550_838.4323120117,
    accessibleNonSuperAtFireReal: 999_614.507547466,
    capitalRequirementAtFire: {
      preSuperLivingCapitalAtFireReal: 727_905.3086261187,
      preSuperMortgageCapitalAtFireReal: 264_215.2659661856,
      postSuperFundingGapAtFirstAccessReal: -455_314.1422091807,
      positivePostSuperGapCapitalAtFireReal: 0,
      analyticalTotalRequiredAccessibleCapitalAtFireReal: 992_120.5745923042,
      simulationAdjustmentReal: -369.41721259464975,
      totalRequiredAccessibleCapitalAtFireReal: 991_751.1573797095,
    },
  })
  expect(result.projectedEndingBalanceAtFireReal).toBeCloseTo(
    577_111.424093659,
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
    nonSuperBalanceReal: 994_924.3255102017,
    debtBalanceReal: 291_868.7041342888,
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
    577_111.424093659,
    569_658.8489231619,
    569_658.848923174,
    569_658.8489231765,
  ]
  result.sequenceOfReturns!.scenarios.forEach((scenario, index) => {
    expect(scenario.projectedEndingAssetsReal).toBeCloseTo(
      expectedScenarioEndings[index]!,
      8,
    )
  })
}, 20_000)
