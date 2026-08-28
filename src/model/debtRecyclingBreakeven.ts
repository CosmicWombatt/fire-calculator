import { australianRuleRepository } from '../rules/repository'
import type {
  BreakevenReturnResult,
  BreakevenStrategy,
  DebtRecyclingComparisonInput,
} from '../types/debtRecycling'
import type { ISODate } from '../types/inputs'
import {
  calculateDebtRecyclingBaselineComparison,
  simulateBaselineScenario,
  simulateDebtRecycleScenario,
  type DebtRecyclingComparisonRuleResolver,
} from './debtRecyclingComparison'

export const BREAKEVEN_LOWER_ANNUAL_RETURN = -0.2
export const BREAKEVEN_UPPER_ANNUAL_RETURN = 0.2
export const BREAKEVEN_RETURN_TOLERANCE = 0.000_001
export const BREAKEVEN_WEALTH_TOLERANCE_REAL = 0.01
export const BREAKEVEN_MAX_ITERATIONS = 100

export interface BreakevenDifferenceEvaluation {
  comparisonDate: ISODate
  annualNominalReturn: number
  strategyAfterTaxWealthReal: number
  matchedOffsetAfterTaxWealthReal: number
  wealthDifferenceReal: number
}

export function evaluateBreakevenDifference(
  input: DebtRecyclingComparisonInput,
  strategy: BreakevenStrategy,
  annualNominalReturn: number,
  comparisonDate: ISODate,
  monthsToSimulate: number,
  rules: DebtRecyclingComparisonRuleResolver = australianRuleRepository,
): BreakevenDifferenceEvaluation {
  const assumptions = {
    ...input.assumptions,
    nonSuperNominalReturnAfterFeesBeforeTax: annualNominalReturn,
  }
  const scenarioInput = {
    ...input,
    assumptions,
    ownership: strategy.ownership,
    realisationStrategy: strategy.realisationStrategy,
  }
  const offset = simulateBaselineScenario(
    scenarioInput,
    'offset',
    comparisonDate,
    monthsToSimulate,
    rules,
  )
  const scenario =
    strategy.family === 'direct_invest'
      ? simulateBaselineScenario(
          scenarioInput,
          'direct_invest',
          comparisonDate,
          monthsToSimulate,
          rules,
        )
      : simulateDebtRecycleScenario(
          {
            ...scenarioInput,
            debtRecyclingOwnership: strategy.ownership,
            recyclingTrancheStrategy: strategy.trancheStrategy,
          },
          comparisonDate,
          monthsToSimulate,
          rules,
        )

  return {
    comparisonDate,
    annualNominalReturn,
    strategyAfterTaxWealthReal: scenario.afterTaxStrategyWealthReal,
    matchedOffsetAfterTaxWealthReal: offset.afterTaxStrategyWealthReal,
    wealthDifferenceReal:
      scenario.afterTaxStrategyWealthReal -
      offset.afterTaxStrategyWealthReal,
  }
}

export function solveBreakevenDifference(
  difference: (annualReturn: number) => number,
  comparisonDate: ISODate,
  lowerBound = BREAKEVEN_LOWER_ANNUAL_RETURN,
  upperBound = BREAKEVEN_UPPER_ANNUAL_RETURN,
): BreakevenReturnResult {
  if (
    !Number.isFinite(lowerBound) ||
    !Number.isFinite(upperBound) ||
    lowerBound <= -1 ||
    lowerBound >= upperBound
  ) {
    throw new RangeError('invalid breakeven search bounds')
  }
  const lowerDifference = difference(lowerBound)
  const upperDifference = difference(upperBound)
  if (!Number.isFinite(lowerDifference) || !Number.isFinite(upperDifference)) {
    throw new RangeError('breakeven difference must be finite')
  }
  const found = (
    annualReturn: number,
    wealthDifferenceAtSolutionReal: number,
    iterations: number,
  ): BreakevenReturnResult => ({
    status: 'found',
    breakevenAnnualNominalReturn: annualReturn,
    iterations,
    lowerBound,
    upperBound,
    wealthDifferenceAtSolutionReal,
    comparisonDate,
  })
  if (Math.abs(lowerDifference) <= BREAKEVEN_WEALTH_TOLERANCE_REAL) {
    return found(lowerBound, lowerDifference, 0)
  }
  if (Math.abs(upperDifference) <= BREAKEVEN_WEALTH_TOLERANCE_REAL) {
    return found(upperBound, upperDifference, 0)
  }
  if (Math.sign(lowerDifference) === Math.sign(upperDifference)) {
    return {
      status: 'no_crossing',
      lowerBound,
      upperBound,
      lowerWealthDifferenceReal: lowerDifference,
      upperWealthDifferenceReal: upperDifference,
      comparisonDate,
    }
  }

  const sampleReturns = [0, 0.25, 0.5, 0.75, 1].map(
    (share) => lowerBound + (upperBound - lowerBound) * share,
  )
  const sampleDifferences = sampleReturns.map((value, index) =>
    index === 0
      ? lowerDifference
      : index === sampleReturns.length - 1
        ? upperDifference
        : difference(value),
  )
  const increasing = upperDifference > lowerDifference
  const materiallyReverses = sampleDifferences.slice(1).some(
    (value, index) =>
      increasing
        ? value <
          sampleDifferences[index]! - BREAKEVEN_WEALTH_TOLERANCE_REAL
        : value >
          sampleDifferences[index]! + BREAKEVEN_WEALTH_TOLERANCE_REAL,
  )
  if (materiallyReverses) {
    return {
      status: 'non_monotonic',
      lowerBound,
      upperBound,
      lowerWealthDifferenceReal: lowerDifference,
      upperWealthDifferenceReal: upperDifference,
      comparisonDate,
    }
  }

  let lower = lowerBound
  let upper = upperBound
  let lowerValue = lowerDifference
  for (let iterations = 1; iterations <= BREAKEVEN_MAX_ITERATIONS; iterations += 1) {
    const midpoint = (lower + upper) / 2
    const midpointValue = difference(midpoint)
    if (!Number.isFinite(midpointValue)) {
      throw new RangeError('breakeven difference must be finite')
    }
    if (
      Math.abs(midpointValue) <= BREAKEVEN_WEALTH_TOLERANCE_REAL ||
      upper - lower <= BREAKEVEN_RETURN_TOLERANCE
    ) {
      return found(midpoint, midpointValue, iterations)
    }
    if (Math.sign(midpointValue) === Math.sign(lowerValue)) {
      lower = midpoint
      lowerValue = midpointValue
    } else {
      upper = midpoint
    }
  }

  const midpoint = (lower + upper) / 2
  return found(midpoint, difference(midpoint), BREAKEVEN_MAX_ITERATIONS)
}

export function calculateBreakevenReturn(
  input: DebtRecyclingComparisonInput,
  strategy: BreakevenStrategy,
  rules: DebtRecyclingComparisonRuleResolver = australianRuleRepository,
): BreakevenReturnResult {
  const selected = calculateDebtRecyclingBaselineComparison(input, rules)
  const comparisonDate = selected.comparisonDate
  const monthsToSimulate = selected.offset.monthsSimulated
  return solveBreakevenDifference(
    (annualReturn) =>
      evaluateBreakevenDifference(
        input,
        strategy,
        annualReturn,
        comparisonDate,
        monthsToSimulate,
        rules,
      ).wealthDifferenceReal,
    comparisonDate,
  )
}
