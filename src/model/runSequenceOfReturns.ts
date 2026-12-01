import type { FireInputs, ISODate } from '../types/inputs'
import type {
  SequenceOfReturnsResult,
  SequenceOfReturnsScenarioResult,
} from '../types/result'
import { calculateExactAge } from './dates'
import { toAsOfReal } from './money'
import { closingAccessibleAssetsNominal } from './retirementAccessibleAssets'
import type {
  RetirementRuleResolver,
  RetirementStartingState,
} from './retirementSimulation'
import { simulateRetirement } from './retirementSimulation'
import { SEQUENCE_OF_RETURNS_SCENARIOS } from './sequenceOfReturns'

export interface RunSequenceOfReturnsOptions {
  inputs: FireInputs
  fireDate: ISODate
  projectionEndDate: ISODate
  startingState: RetirementStartingState
  rules?: RetirementRuleResolver
}

export function runSequenceOfReturns(
  options: RunSequenceOfReturnsOptions,
): SequenceOfReturnsResult {
  const reserveMonths = options.inputs.assumptions.retirementCashReserveMonths
  const simulations = SEQUENCE_OF_RETURNS_SCENARIOS.map((scenario) => ({
    scenario,
    simulation: simulateRetirement({
      inputs: options.inputs,
      retirementStartDate: options.fireDate,
      projectionEndDate: options.projectionEndDate,
      startingState: options.startingState,
      ...(options.rules === undefined ? {} : { rules: options.rules }),
      ...(scenario.id === 'expected'
        ? { nonSuperTaxation: 'person_progressive_ytd' as const }
        : { sequenceOfReturnsScenario: scenario.id }),
      requireFullRetirementCashReserve: true,
    }),
  }))
  const first = simulations[0]!.simulation
  const fireYears = yearsFromAsOf(options.inputs.asOfDate, options.fireDate)
  const reserveShortfallNominal = Math.max(
    0,
    first.targetRetirementCashReserveAtFireNominal -
      first.openingRetirementCashReserveAtFireNominal,
  )

  return {
    retirementCashReserveMonths: reserveMonths,
    targetRetirementCashReserveAtFireReal: toAsOfReal(
      first.targetRetirementCashReserveAtFireNominal,
      fireYears,
      options.inputs.assumptions.inflation,
    ),
    openingRetirementCashReserveAtFireReal: toAsOfReal(
      first.openingRetirementCashReserveAtFireNominal,
      fireYears,
      options.inputs.assumptions.inflation,
    ),
    retirementCashReserveShortfallAtFireReal: toAsOfReal(
      reserveShortfallNominal,
      fireYears,
      options.inputs.assumptions.inflation,
    ),
    scenarios: simulations.map(({ scenario, simulation }) =>
      toScenarioResult(options.inputs, scenario.id, simulation),
    ),
  }
}

function toScenarioResult(
  inputs: FireInputs,
  id: SequenceOfReturnsScenarioResult['id'],
  simulation: ReturnType<typeof simulateRetirement>,
): SequenceOfReturnsScenarioResult {
  const failureReason = simulation.firstUnfundedMonth !== undefined
    ? 'unfunded_month'
    : simulation.targetEndingBalanceMet
      ? null
      : 'target_ending_balance'
  const failureDate = failureReason === 'unfunded_month'
    ? simulation.firstUnfundedMonth!
    : failureReason === 'target_ending_balance'
      ? simulation.projectionEndDate
      : null
  const endingYears = yearsFromAsOf(inputs.asOfDate, simulation.projectionEndDate)
  const inflation = inputs.assumptions.inflation
  let minimumAccessibleAssetsReal = Number.POSITIVE_INFINITY
  let minimumAccessibleAssetsMonth = simulation.retirementStartDate
  let unfundedSpendingReal = 0
  let unfundedMonthCount = 0
  let retirementCashUsedReal = 0

  for (const month of simulation.months) {
    const years = yearsFromAsOf(inputs.asOfDate, month.month)
    const accessibleAssetsReal = toAsOfReal(closingAccessibleAssetsNominal(month), years, inflation)
    if (accessibleAssetsReal < minimumAccessibleAssetsReal) {
      minimumAccessibleAssetsReal = accessibleAssetsReal
      minimumAccessibleAssetsMonth = month.month
    }
    if (month.unfundedCashFlowNominal > 0) {
      unfundedSpendingReal += toAsOfReal(month.unfundedCashFlowNominal, years, inflation)
      unfundedMonthCount++
    }
    retirementCashUsedReal += toAsOfReal(month.retirementCashWithdrawalNominal, years, inflation)
  }

  return {
    id,
    passed: failureReason === null,
    failureReason,
    failureDate,
    failureAgeByPerson: failureDate === null
      ? null
      : Object.fromEntries(inputs.people.map((person) => [
          person.id,
          calculateExactAge(person.dateOfBirth, failureDate),
        ])),
    retirementCashUsedReal,
    retirementCashRemainingReal: toAsOfReal(
      simulation.endingRetirementCashReserveNominal,
      endingYears,
      inputs.assumptions.inflation,
    ),
    retirementCashExhausted:
      simulation.openingRetirementCashReserveAtFireNominal > 0 &&
      simulation.endingRetirementCashReserveNominal <= 1e-9,
    minimumAccessibleAssetsReal: Number.isFinite(minimumAccessibleAssetsReal)
      ? minimumAccessibleAssetsReal
      : 0,
    minimumAccessibleAssetsMonth,
    unfundedSpendingReal,
    unfundedMonthCount,
    projectedEndingAssetsReal: toAsOfReal(
      simulation.endingInvestableAssetsNominal +
        simulation.endingRetirementCashReserveNominal,
      endingYears,
      inputs.assumptions.inflation,
    ),
  }
}

function yearsFromAsOf(asOfDate: ISODate, date: ISODate): number {
  const [asOfYear, asOfMonth] = asOfDate.split('-').map(Number)
  const [year, month] = date.split('-').map(Number)
  return ((year! - asOfYear!) * 12 + month! - asOfMonth!) / 12
}
