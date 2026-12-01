import { describe, expect, it } from 'vitest'

import { calculateFirePlan, type FireInputs } from '../../src/engine'
import { person } from '../helpers/fireScenarioRegistry'

const asOfDate = '2026-08-01'

function inputs(): FireInputs {
  return {
    asOfDate,
    household: {
      relationshipStatus: 'single',
      homeownership: 'homeowner',
      assumeAgePensionResidenceEligible: false,
    },
    assumptions: {
      inflation: 0,
      nonSuperNominalReturnAfterFeesBeforeTax: 0,
      superNominalReturnAfterFeesBeforeTax: 0,
      incomeReturnShare: 0,
      frankingCreditRate: 0,
      targetAge: 62,
      targetEndingBalanceReal: 0,
      retirementCashReserveMonths: 0,
      additionalWorkAfterFireMonths: 0,
    },
    people: [person('p', '1976-09-15', 500_000)],
    nonSuper: {
      balance: 500_000,
      ownershipShareByPerson: { p: 1 },
      futureAdditionsOwnershipShareByPerson: { p: 1 },
    },
    expenses: [{ id: 'living', name: 'Living', annualAmount: 48_000 }],
    debts: [],
  }
}

function bridgeLedger(stressReturns: readonly number[]) {
  const stressGrowth = stressReturns.reduce((growth, rate) => growth * (1 + rate), 1)
  const recoveryReturn = (1 / stressGrowth) ** (1 / (10 - stressReturns.length)) - 1
  let balance = 500_000
  let minimum = balance
  let minimumMonth = asOfDate
  let unfunded = 0
  let unfundedMonths = 0

  // August 2026 through August 2036. September's end-of-month spending can use super.
  for (let index = 0; index < 121; index++) {
    const month = new Date(Date.UTC(2026, 7 + index, 1)).toISOString().slice(0, 10)
    const year = Math.floor(index / 12)
    const annualReturn = year < 10 ? (stressReturns[year] ?? recoveryReturn) : 0
    const monthlyReturn = (1 + annualReturn) ** (1 / 12) - 1
    const available = balance * (1 + monthlyReturn)
    if (available < 4_000) {
      unfunded += 4_000 - available
      unfundedMonths++
    }
    balance = Math.max(0, available - 4_000)
    if (balance < minimum) {
      minimum = balance
      minimumMonth = month
    }
  }

  return { minimum, minimumMonth, unfunded, unfundedMonths }
}

describe('MODEL §6.1.6 scenario diagnostics', () => {
  const result = calculateFirePlan(inputs())

  it('starts retirement immediately and leaves super locked until after the bridge', () => {
    expect(result.fireDate).toBe(asOfDate)
    expect(result.projectionEndDate).toBe('2038-09-01')
    expect(result.superAccessByPerson.p?.accessDate).toBe('2036-09-15')
  })

  it.each([
    { id: 'expected', returns: [], month: '2036-08-01', minimum: 16_000, count: 0, spending: 0 },
    { id: 'early_downturn', returns: [-0.1, 0], month: '2036-05-01', minimum: 0, count: 4, spending: 12_905.951868 },
    { id: 'market_crash', returns: [-0.4], month: '2034-02-01', minimum: 0, count: 31, spending: 122_100.200195 },
    { id: 'extended_downturn', returns: [-0.13, -0.17, -0.2], month: '2034-01-01', minimum: 0, count: 32, spending: 125_757.054178 },
  ])('matches the hand ledger for $id', ({ id, returns, month, minimum, count, spending }) => {
    const ledger = bridgeLedger(returns)
    expect(ledger.minimumMonth).toBe(month)
    expect(ledger.minimum).toBeCloseTo(minimum, 4)
    expect(ledger.unfundedMonths).toBe(count)
    expect(ledger.unfunded).toBeCloseTo(spending, 4)

    const scenario = result.sequenceOfReturns!.scenarios.find((scenario) => scenario.id === id)!
    expect(scenario.passed).toBe(count === 0)
    expect(scenario.failureReason).toBe(count === 0 ? null : 'unfunded_month')
    expect(scenario.failureDate).toBe(count === 0 ? null : month)
    expect(scenario.minimumAccessibleAssetsMonth).toBe(ledger.minimumMonth)
    expect(scenario.minimumAccessibleAssetsReal).toBeCloseTo(ledger.minimum, 4)
    if (count > 0) expect(scenario.minimumAccessibleAssetsReal).toBeLessThanOrEqual(1e-6)
    expect(scenario.unfundedMonthCount).toBe(ledger.unfundedMonths)
    expect(scenario.unfundedSpendingReal).toBeCloseTo(ledger.unfunded, 4)
  })
})
