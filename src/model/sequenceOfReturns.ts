import type { SequenceOfReturnsScenarioId } from '../types/result'
import { annualEffectiveRateToMonthly } from './returns'

export const SEQUENCE_OF_RETURNS_SCENARIOS: ReadonlyArray<{
  id: SequenceOfReturnsScenarioId
  fixedAnnualReturns: readonly number[]
}> = [
  { id: 'expected', fixedAnnualReturns: [] },
  { id: 'early_downturn', fixedAnnualReturns: [-0.1, 0] },
  { id: 'market_crash', fixedAnnualReturns: [-0.4] },
  { id: 'extended_downturn', fixedAnnualReturns: [-0.13, -0.17, -0.2] },
]

export interface ReferenceMarketState {
  index: number
  recoveryNotYetReached: boolean
  reserveProtectionActive: boolean
}

export function createReferenceMarketState(): ReferenceMarketState {
  return {
    index: 1,
    recoveryNotYetReached: true,
    reserveProtectionActive: false,
  }
}

export function advanceReferenceMarketState(
  state: ReferenceMarketState,
  referenceMonthlyReturn: number,
): ReferenceMarketState {
  if (!Number.isFinite(referenceMonthlyReturn) || referenceMonthlyReturn < -1) {
    throw new RangeError('referenceMonthlyReturn must be finite and at least -100%')
  }
  const index = state.index * (1 + referenceMonthlyReturn)
  const recoveryNotYetReached =
    state.recoveryNotYetReached && index < 1
  return {
    index,
    recoveryNotYetReached,
    reserveProtectionActive: recoveryNotYetReached,
  }
}

export function calculateRecoveryAnnualReturn(
  normalAnnualReturn: number,
  fixedAnnualReturns: readonly number[],
): number {
  if (!Number.isFinite(normalAnnualReturn) || normalAnnualReturn < -1) {
    throw new RangeError('normalAnnualReturn must be finite and at least -100%')
  }
  if (fixedAnnualReturns.length >= 10) {
    throw new RangeError('fixedAnnualReturns must leave at least one recovery year')
  }
  const fixedGrowth = fixedAnnualReturns.reduce((growth, rate) => {
    if (!Number.isFinite(rate) || rate < -1) {
      throw new RangeError('fixed annual returns must be finite and at least -100%')
    }
    return growth * (1 + rate)
  }, 1)
  if (fixedGrowth === 0) {
    throw new RangeError('a -100% fixed return cannot recover to the normal CAGR')
  }
  return ((1 + normalAnnualReturn) ** 10 / fixedGrowth) **
    (1 / (10 - fixedAnnualReturns.length)) - 1
}

export function calculateRecoveryMonthlyReturn(
  normalMonthlyReturns: readonly number[],
  fixedAnnualReturns: readonly number[],
): number {
  if (normalMonthlyReturns.length !== 120) {
    throw new RangeError('normalMonthlyReturns must contain exactly 120 months')
  }
  const normalGrowth = normalMonthlyReturns.reduce((growth, rate) => {
    if (!Number.isFinite(rate) || rate < -1) throw new RangeError('normal monthly returns must be finite and at least -100%')
    return growth * (1 + rate)
  }, 1)
  const fixedGrowth = fixedAnnualReturns.reduce((growth, rate) => {
    if (!Number.isFinite(rate) || rate < -1) throw new RangeError('fixed annual returns must be finite and at least -100%')
    return growth * (1 + rate)
  }, 1)
  const recoveryMonths = 120 - fixedAnnualReturns.length * 12
  if (recoveryMonths <= 0 || fixedGrowth === 0) throw new RangeError('fixed returns must leave a recoverable period')
  return (normalGrowth / fixedGrowth) ** (1 / recoveryMonths) - 1
}

export function getScenarioMonthlyReturnFromSchedule(
  scenarioId: SequenceOfReturnsScenarioId,
  retirementMonthIndex: number,
  normalMonthlyReturn: number,
  normalFirstTenYears: readonly number[],
): number {
  if (!Number.isInteger(retirementMonthIndex) || retirementMonthIndex < 0) {
    throw new RangeError('retirementMonthIndex must be a non-negative integer')
  }
  if (scenarioId === 'expected' || retirementMonthIndex >= 120) return normalMonthlyReturn
  const scenario = SEQUENCE_OF_RETURNS_SCENARIOS.find(({ id }) => id === scenarioId)!
  const fixedMonths = scenario.fixedAnnualReturns.length * 12
  if (retirementMonthIndex < fixedMonths) {
    return annualEffectiveRateToMonthly(
      scenario.fixedAnnualReturns[Math.floor(retirementMonthIndex / 12)]!,
    )
  }
  return calculateRecoveryMonthlyReturn(normalFirstTenYears, scenario.fixedAnnualReturns)
}

export function getScenarioAnnualReturn(
  scenarioId: SequenceOfReturnsScenarioId,
  retirementYear: number,
  normalAnnualReturn: number,
): number {
  if (!Number.isInteger(retirementYear) || retirementYear < 1) {
    throw new RangeError('retirementYear must be a positive integer')
  }
  const scenario = SEQUENCE_OF_RETURNS_SCENARIOS.find(({ id }) => id === scenarioId)!
  if (scenario.id === 'expected' || retirementYear > 10) return normalAnnualReturn
  if (retirementYear <= scenario.fixedAnnualReturns.length) {
    return scenario.fixedAnnualReturns[retirementYear - 1]!
  }
  return calculateRecoveryAnnualReturn(normalAnnualReturn, scenario.fixedAnnualReturns)
}

export function getScenarioMonthlyReturn(
  scenarioId: SequenceOfReturnsScenarioId,
  retirementMonthIndex: number,
  normalAnnualReturn: number,
): number {
  if (!Number.isInteger(retirementMonthIndex) || retirementMonthIndex < 0) {
    throw new RangeError('retirementMonthIndex must be a non-negative integer')
  }
  const retirementYear = Math.floor(retirementMonthIndex / 12) + 1
  return annualEffectiveRateToMonthly(
    getScenarioAnnualReturn(scenarioId, retirementYear, normalAnnualReturn),
  )
}
