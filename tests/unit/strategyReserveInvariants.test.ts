import { afterEach, expect, it, vi } from 'vitest'

import * as accumulation from '../../src/model/accumulate'
import { calculateFirePlan } from '../../src/model/calculateFirePlan'
import * as retirement from '../../src/model/retirementSimulation'
import * as sequence from '../../src/model/sequenceOfReturns'
import { validateFireDate } from '../../src/model/validateFireDate'
import * as pension from '../../src/pension/calculateAgePension'
import type { FireInputs, MortgageInput } from '../../src/types/inputs'
import type { FireResult } from '../../src/types/result'
import { firePlanInputs } from '../helpers/firePlanInputs'

afterEach(() => vi.restoreAllMocks())

const personA = 'person-a'
const personB = 'person-b'

function sum(values: Record<string, number>): number {
  return Object.values(values).reduce((total, value) => total + value, 0)
}

function expectMoney(actual: number, expected: number, date: string) {
  expect(Math.abs(actual - expected), date).toBeLessThanOrEqual(1e-6)
}

function mortgage(): MortgageInput {
  return {
    id: 'mortgage',
    name: 'Mortgage',
    type: 'mortgage',
    repaymentType: 'principalAndInterest',
    currentPrincipalBalance: 80_000,
    scheduledMonthlyRepaymentExcludingFees: 1_000,
    annualInterestRate: 0.06,
    annualFees: 0,
    currentOffsetBalance: 10_000,
    minimumRingfencedOffsetBalance: 2_000,
    prioritiseOffsetDuringAccumulation: false,
    mortgageAtRetirement: 'continue_repayments',
  }
}

function workingInputs(): FireInputs {
  const inputs = firePlanInputs()
  inputs.people[0]!.annualSalaryExcludingSuper = 120_000
  inputs.assumptions.additionalWorkAfterFireMonths = 3
  inputs.assumptions.targetAge = 69
  inputs.nonSuper.balance = 200_000
  inputs.expenses = [{ id: 'living', name: 'Living', annualAmount: 24_000 }]
  return inputs
}

function expectSameWorkingMonths(inputs: FireInputs, debt: MortgageInput) {
  const build = vi.spyOn(accumulation, 'buildWorkingAccumulationPath')
  const continuing = calculateFirePlan({ ...inputs, debts: [debt] })
  const payoff = calculateFirePlan({
    ...inputs,
    debts: [{ ...debt, mortgageAtRetirement: 'pay_off' }],
  })
  expect(continuing.fireDate).not.toBeNull()
  expect(payoff.fireDate).not.toBeNull()
  const earlierFireDate = [continuing.fireDate!, payoff.fireDate!].sort()[0]!
  const commonWorking = (result: FireResult) =>
    result.projection.filter(({ hasRetired, date }) => !hasRetired && date < earlierFireDate)
  const working = commonWorking(continuing)
  expect(working.length).toBeGreaterThan(1)
  expect(commonWorking(payoff)).toEqual(working)

  // The working ledger also reports interest, debt character and each investment pool.
  expect(build).toHaveBeenCalledTimes(2)
  const [continueLedger, payoffLedger] = build.mock.results.map((run) => {
    if (run.type !== 'return') throw new Error('Working accumulation did not return a ledger')
    return run.value.months.filter(({ month }) => month < earlierFireDate)
  })
  expect(continueLedger!.map(({ month }) => month)).toEqual(working.map(({ date }) => date))
  expect(payoffLedger).toEqual(continueLedger)
  return continueLedger!
}

it('keeps every common working month identical under both Prioritise Offset retirement treatments', () => {
  const months = expectSameWorkingMonths(workingInputs(), {
    ...mortgage(),
    prioritiseOffsetDuringAccumulation: true,
  })
  expect(months[0]!.workingOffsetAllocationNominal).toBeGreaterThan(0)
  expect(months[0]!.debts[0]!.interestNominal).toBeGreaterThan(0)
  expect(months[0]!.people[0]!.monthlyGrossConcessionalContributionsNominal).toBeGreaterThan(0)
})

it('keeps every common working month identical under both direct investing retirement treatments', () => {
  const months = expectSameWorkingMonths(workingInputs(), mortgage())
  expect(months[0]!.workingDirectAdditionNominal).toBeGreaterThan(0)
})

it('keeps every common working month identical under both debt recycling retirement treatments', () => {
  const months = expectSameWorkingMonths(workingInputs(), {
    ...mortgage(),
    debtRecycling: {
      enabled: true,
      currentDeductibleDebt: 4_000,
      currentDebtRecycledInvestmentsBalance: 5_000,
      ownershipShareByPerson: { [personA]: 1 },
    },
  })
  expect(months[0]!.workingRecycledNominal).toBeGreaterThan(0)
})

function validateBase(
  inputs: FireInputs,
  result: FireResult,
  path: accumulation.WorkingAccumulationPath,
) {
  expect(result.fireDate).not.toBeNull()
  const base = validateFireDate({
    inputs,
    fireDate: result.fireDate!,
    projectionEndDate: result.projectionEndDate,
    accumulationPath: path,
    reserveAware: inputs.assumptions.retirementCashReserveMonths > 0,
    calculateCapitalRequirement: false,
  })
  expect(base.validation.authoritativeRetirementSimulationValidated).toBe(true)
  return base.retirementSimulation!
}

it('reconciles separate ownership pools to accessible and pension-assessed non-super across the projection', () => {
  const inputs = workingInputs()
  inputs.household.relationshipStatus = 'couple'
  inputs.household.assumeAgePensionResidenceEligible = true
  inputs.assumptions.targetAge = 70
  inputs.people[0]!.dateOfBirth = '1958-01-15'
  inputs.people.push({ ...inputs.people[0]!, id: personB })
  inputs.nonSuper.ownershipShareByPerson = { [personA]: 0.7, [personB]: 0.3 }
  inputs.nonSuper.futureAdditionsOwnershipShareByPerson = { [personA]: 0, [personB]: 1 }
  inputs.debts = [{
    ...mortgage(),
    currentPrincipalBalance: 11_000,
    currentOffsetBalance: 0,
    minimumRingfencedOffsetBalance: 0,
    debtRecycling: {
      enabled: true,
      currentDeductibleDebt: 4_000,
      currentDebtRecycledInvestmentsBalance: 5_000,
      ownershipShareByPerson: { [personA]: 0.5, [personB]: 0.5 },
    },
  }]
  const build = vi.spyOn(accumulation, 'buildWorkingAccumulationPath')
  const result = calculateFirePlan(inputs)
  const path: accumulation.WorkingAccumulationPath = build.mock.results[0]!.value
  const assessment = vi.spyOn(pension, 'calculateAgePension')
  const base = validateBase(inputs, result, path)
  const opening = path.months[0]!
  const ordinary = opening.openingFireNonSuperState!.ordinary.balanceByPersonNominal
  const dr = opening.openingFireNonSuperState!.debtRecycled.balanceByPersonNominal
  expect(ordinary).toEqual({ [personA]: 136_500, [personB]: 58_500 })
  expect(dr).toEqual({ [personA]: 2_500, [personB]: 2_500 })

  const working = path.months.filter(({ month }) => month < result.fireDate!)
  expect(working[0]!.workingDirectAdditionNominal).toBeGreaterThan(0)
  expect(working[0]!.workingRecycledNominal).toBeGreaterThan(0)
  for (const month of working) {
    const closing = month.closingFireNonSuperState!
    expectMoney(closing.ordinary.balanceByPersonNominal[personA]!, ordinary[personA]!, month.month)
    expectMoney(
      closing.ordinary.balanceByPersonNominal[personB]! - month.openingFireNonSuperState!.ordinary.balanceByPersonNominal[personB]!,
      month.workingDirectAdditionNominal!,
      month.month,
    )
    expectMoney(closing.debtRecycled.balanceByPersonNominal[personA]!, closing.debtRecycled.balanceByPersonNominal[personB]!, month.month)
    expect(month.deductibleInterestTaxBenefitNominal).toBeGreaterThan(0)
    for (const person of month.people) {
      expectMoney(person.annualisedModelledDrDeductionNominal!, month.deductibleInterestNominal! * 12 / 2, month.month)
      expectMoney(person.monthlyDeductibleInterestTaxBenefitNominal!, month.deductibleInterestTaxBenefitNominal! / 2, month.month)
    }
  }

  for (const month of result.projection) {
    const accessibleSuper = month.hasRetired ? month.people.reduce((total, person) =>
      total + (person.canAccessSuper ? person.superAccumulationBalanceReal + person.superRetirementBalanceReal : 0), 0) : 0
    expectMoney(sum(month.nonSuperBalanceRealByPerson), month.nonSuperBalanceReal, month.date)
    expectMoney(sum(month.nonSuperBalanceRealByPerson), month.accessibleInvestableAssetsReal - accessibleSuper, month.date)
  }
  const retired = result.projection.filter(({ hasRetired }) => hasRetired)
  expect(retired.length).toBeGreaterThan(1)
  expect(base.months.map(({ month }) => month)).toEqual(retired.map(({ date }) => date))
  expect(assessment).toHaveBeenCalledTimes(retired.length)
  for (const [index, month] of base.months.entries()) {
    const assessed = assessment.mock.results[index]!.value
    expect(assessed.eligiblePersonCount).toBe(2)
    // Pension is assessed before spending. This fixture has zero returns and no
    // investment tax, opening gain, reserve funding or payoff at that instant.
    expect(month.nonSuperInvestmentReturnNominal).toBe(0)
    expect(month.progressiveInvestmentTax?.monthlyProgressiveTaxSettlementNominal).toBe(0)
    expectMoney(
      sum(month.returnBearingOpeningNonSuperBalanceByPersonNominal),
      assessed.assessableAssets.nonSuperInvestmentsNominal,
      month.month,
    )
  }
})

function pensionReserveInputs(): FireInputs {
  const inputs = firePlanInputs()
  inputs.household.assumeAgePensionResidenceEligible = true
  inputs.people[0]!.dateOfBirth = '1958-01-15'
  inputs.people[0]!.superBalance = 50_000
  inputs.assumptions.targetAge = 70
  inputs.assumptions.retirementCashReserveMonths = 48
  inputs.nonSuper.balance = 210_000
  inputs.expenses = [{ id: 'living', name: 'Living', annualAmount: 48_000 }]
  return inputs
}

it('keeps retirement dates and core capital unchanged when only stressed paths change', () => {
  const inputs = pensionReserveInputs()
  const baseline = calculateFirePlan(inputs)
  const normalSchedule = sequence.getScenarioMonthlyReturnFromSchedule
  const schedule = vi.spyOn(sequence, 'getScenarioMonthlyReturnFromSchedule')
    .mockImplementation((id, month, monthlyReturn, firstTenYears) =>
      id !== 'expected' && month === 0 ? 0.10 : normalSchedule(id, month, monthlyReturn, firstTenYears),
    )
  const changed = calculateFirePlan(inputs)

  expect(baseline.financialIndependenceDate).not.toBeNull()
  expect(baseline.strategyReadyDate).not.toBeNull()
  expect(baseline.fireDate).not.toBeNull()
  expect(baseline.fireNumberTodayReal).not.toBeNull()
  expect(baseline.capitalRequirementAtFire).not.toBeNull()
  expect(changed.financialIndependenceDate).toBe(baseline.financialIndependenceDate)
  expect(changed.strategyReadyDate).toBe(baseline.strategyReadyDate)
  expect(changed.fireDate).toBe(baseline.fireDate)
  expect(changed.fireNumberTodayReal).toBe(baseline.fireNumberTodayReal)
  expect(changed.capitalRequirementAtFire).toEqual(baseline.capitalRequirementAtFire)
  expect(schedule).toHaveBeenCalled()
  const before = baseline.sequenceOfReturns!.scenarios
  const after = changed.sequenceOfReturns!.scenarios
  expect(after.map(({ id }) => id)).toEqual(before.map(({ id }) => id))
  expect(before).toHaveLength(4)
  for (const [index, scenario] of before.entries()) {
    if (scenario.id === 'expected') {
      expect(after[index]).toEqual(scenario)
    } else {
      expect(after[index]!.projectedEndingAssetsReal, scenario.id).not.toBe(scenario.projectedEndingAssetsReal)
    }
  }
})

it('includes the remaining reserve in pension assets and the deeming base in every retirement month', () => {
  const inputs = pensionReserveInputs()
  const withoutReserve = {
    ...inputs,
    assumptions: { ...inputs.assumptions, retirementCashReserveMonths: 0 },
  }
  const build = vi.spyOn(accumulation, 'buildWorkingAccumulationPath')
  const withResult = calculateFirePlan(inputs)
  const withoutResult = calculateFirePlan(withoutReserve)
  expect(withResult.fireDate).toBe(withoutResult.fireDate)

  const assessment = vi.spyOn(pension, 'calculateAgePension')
  const withBase = validateBase(inputs, withResult, build.mock.results[0]!.value)
  expect(assessment).toHaveBeenCalledTimes(withBase.months.length)
  const withPension = assessment.mock.results.slice()
  const withPensionInputs = assessment.mock.calls.slice()
  assessment.mockClear()
  const withoutBase = validateBase(withoutReserve, withoutResult, build.mock.results[1]!.value)
  expect(assessment).toHaveBeenCalledTimes(withoutBase.months.length)
  expect(withBase.months.length).toBeGreaterThan(1)
  expect(withBase.months.map(({ month }) => month)).toEqual(withoutBase.months.map(({ month }) => month))

  for (const [index, month] of withBase.months.entries()) {
    const withCash: pension.AgePensionResult = withPension[index]!.value
    const withoutCash: pension.AgePensionResult = assessment.mock.results[index]!.value
    expect(withCash.eligiblePersonCount).toBe(1)
    expect(withoutCash.eligiblePersonCount).toBe(1)
    const reserve = month.openingRetirementCashReserveNominal
    expect(reserve).toBeGreaterThan(0)
    expect(withoutBase.months[index]!.openingRetirementCashReserveNominal).toBe(0)
    expect(withPensionInputs[index]![0].assets.retirementCashReserveNominal).toBe(reserve)
    expect(assessment.mock.calls[index]![0].assets.retirementCashReserveNominal ?? 0).toBe(0)
    // The reserve is split from invested assets. Remove the change in the other
    // reported components before measuring the reserve's effect on each test.
    const investedAssets = ({ assessableAssets }: pension.AgePensionResult) =>
      assessableAssets.nonSuperInvestmentsNominal + assessableAssets.totalAssessableSuperNominal
    const investedDifference = investedAssets(withCash) - investedAssets(withoutCash)
    expectMoney(
      withCash.assessableAssets.totalAssessableAssetsNominal - withoutCash.assessableAssets.totalAssessableAssetsNominal - investedDifference,
      reserve,
      month.month,
    )
    expectMoney(
      withCash.deemedIncome.financialAssetsNominal - withoutCash.deemedIncome.financialAssetsNominal - investedDifference,
      reserve,
      month.month,
    )
  }
})

it('includes a positive remaining reserve in the base and all scenario ending totals', () => {
  const simulate = vi.spyOn(retirement, 'simulateRetirement')
  const result = calculateFirePlan(pensionReserveInputs())
  expect(result.fireDate).not.toBeNull()
  const ending = result.projection.at(-1)!
  expect(ending.hasRetired).toBe(true)
  expect(ending.retirementCashReserveReal).toBeGreaterThan(0)
  expectMoney(result.projectedEndingBalanceAtFireReal!, ending.nonSuperBalanceReal +
    ending.people.reduce((total, person) => total +
      person.superAccumulationBalanceReal + person.superRetirementBalanceReal, 0) +
    ending.retirementCashReserveReal, ending.date)

  const scenarios = result.sequenceOfReturns!.scenarios
  expect(scenarios).toHaveLength(4)
  // The four downstream SOR reruns are the final simulation calls. With zero
  // inflation the reported real totals can be compared directly to their ledgers.
  const calls = simulate.mock.calls.slice(-scenarios.length)
  const simulations = simulate.mock.results.slice(-scenarios.length)
  for (const [index, scenario] of scenarios.entries()) {
    const options = calls[index]![0]
    expect(options.sequenceOfReturnsScenario ?? 'expected').toBe(scenario.id)
    expect(options.requireFullRetirementCashReserve).toBe(true)
    const simulation: retirement.RetirementSimulationResult = simulations[index]!.value
    const last = simulation.months.at(-1)!
    expect(last.month).toBe(result.projectionEndDate)
    expect(scenario.retirementCashRemainingReal, scenario.id).toBeGreaterThan(0)
    expectMoney(scenario.retirementCashRemainingReal, last.closingRetirementCashReserveNominal, scenario.id)
    expectMoney(scenario.projectedEndingAssetsReal, last.closingNonSuperBalanceNominal +
      last.people.reduce((total, person) => total +
        person.closingAccumulationSuperBalanceNominal + person.closingRetirementPhaseSuperBalanceNominal, 0) +
      scenario.retirementCashRemainingReal, scenario.id)
  }
})

it('holds the full reserve at its opening target throughout ordinary retirement validation', () => {
  const inputs = pensionReserveInputs()
  inputs.assumptions.nonSuperNominalReturnAfterFeesBeforeTax = 0.05
  inputs.nonSuper.balance = 400_000
  const build = vi.spyOn(accumulation, 'buildWorkingAccumulationPath')
  const result = calculateFirePlan(inputs)
  const base = validateBase(inputs, result, build.mock.results[0]!.value)
  const target = base.targetRetirementCashReserveAtFireNominal
  expect(target).toBeGreaterThan(0)
  expect(base.openingRetirementCashReserveAtFireNominal).toBe(target)
  expect(base.months.length).toBeGreaterThan(1)
  for (const month of base.months) {
    expect(month.openingRetirementCashReserveNominal, month.month).toBe(target)
    expect(month.closingRetirementCashReserveNominal, month.month).toBe(target)
    expect(month.retirementCashWithdrawalNominal, month.month).toBe(0)
    expect(month.nonSuperInvestmentReturnNominal, month.month).toBeGreaterThan(0)
    expect(month.withdrawals.some(({ accountType, amount }) => accountType === 'non_super' && amount > 0), month.month).toBe(true)
  }
})

it('never replenishes the stressed reserve or drives it below zero, including after recovery', () => {
  const inputs = firePlanInputs()
  inputs.assumptions.targetAge = 77
  inputs.assumptions.nonSuperNominalReturnAfterFeesBeforeTax = 0.07
  inputs.assumptions.retirementCashReserveMonths = 2
  inputs.nonSuper.balance = 100_000
  inputs.expenses = [{ id: 'living', name: 'Living', annualAmount: 120 }]
  const simulate = vi.spyOn(retirement, 'simulateRetirement')
  const result = calculateFirePlan(inputs)
  expect(result.fireDate).not.toBeNull()
  const index = simulate.mock.calls.findIndex(([options]) => options.sequenceOfReturnsScenario === 'early_downturn')
  expect(index).toBeGreaterThanOrEqual(0)
  const stressed: retirement.RetirementSimulationResult = simulate.mock.results[index]!.value
  expect(stressed.months[0]!.month).toBe(result.fireDate)
  expect(stressed.months.at(-1)!.month).toBe(result.projectionEndDate)
  const recovered = stressed.months.findIndex(({ referenceMarketIndex }) => referenceMarketIndex !== null && referenceMarketIndex >= 1)
  expect(recovered).toBeGreaterThan(1)
  expect(recovered).toBeLessThan(stressed.months.length - 1)
  expect(stressed.retirementCashUsedNominal).toBeGreaterThan(0)
  expect(stressed.months.slice(0, recovered).some(({ closingRetirementCashReserveNominal }) => closingRetirementCashReserveNominal === 0)).toBe(true)

  let previous = stressed.openingRetirementCashReserveAtFireNominal
  expect(previous).toBeGreaterThan(0)
  for (const month of stressed.months) {
    expect(month.openingRetirementCashReserveNominal, month.month).toBe(previous)
    expect(month.closingRetirementCashReserveNominal, month.month).toBeLessThanOrEqual(previous)
    expect(month.closingRetirementCashReserveNominal, month.month).toBeGreaterThanOrEqual(0)
    previous = month.closingRetirementCashReserveNominal
  }
})
