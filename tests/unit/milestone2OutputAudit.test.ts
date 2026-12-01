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
    financialIndependenceDate: '2032-10-01',
    strategyReadyDate: '2032-10-01',
    fireDate: '2032-10-01',
    fireNumberTodayReal: 1_318_097.1908569336,
    accessibleNonSuperAtFireReal: 972_837.1058635383,
    capitalRequirementAtFire: {
      preSuperLivingCapitalAtFireReal: 707_699.4889438321,
      preSuperMortgageCapitalAtFireReal: 262_761.9007451597,
      postSuperFundingGapAtFirstAccessReal: -819_822.5105590593,
      positivePostSuperGapCapitalAtFireReal: 0,
      analyticalTotalRequiredAccessibleCapitalAtFireReal: 970_461.3896889918,
      simulationAdjustmentReal: -711.4377082058927,
      totalRequiredAccessibleCapitalAtFireReal: 969_749.9519807859,
    },
  })
  expect(result.projectedEndingBalanceAtFireReal).toBeCloseTo(
    3_630_583.6375994254,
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
    nonSuperBalanceReal: 969_606.7289844605,
    debtBalanceReal: 318_304.4485519888,
    retirementCashReserveReal: 0,
    retirementPortfolioWithdrawalsReal: 9_248.017379702973,
  })
  expect(result.sequenceOfReturns!.scenarios.map((scenario) => ({
    id: scenario.id,
    passed: scenario.passed,
    failureDate: scenario.failureDate,
  }))).toEqual([
    { id: 'expected', passed: true, failureDate: null },
    { id: 'early_downturn', passed: false, failureDate: '2042-09-01' },
    { id: 'market_crash', passed: false, failureDate: '2040-01-01' },
    { id: 'extended_downturn', passed: false, failureDate: '2039-03-01' },
  ])
  const expectedScenarioEndings = [
    3_630_583.6375994254,
    3_590_954.9051782764,
    3_590_954.9051782405,
    3_590_954.905178111,
  ]
  result.sequenceOfReturns!.scenarios.forEach((scenario, index) => {
    expect(scenario.projectedEndingAssetsReal).toBeCloseTo(
      expectedScenarioEndings[index]!,
      8,
    )
  })
}, 20_000)
