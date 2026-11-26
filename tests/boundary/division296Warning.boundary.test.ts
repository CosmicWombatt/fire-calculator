import { describe, expect, it } from 'vitest'

import { calculateFirePlan } from '../../src/model/calculateFirePlan'
import { firePlanInputs } from '../helpers/firePlanInputs'

// Formula from Act C2026A00008 Sch 1 (https://www.legislation.gov.au/C2026A00008/asmade)
// for the threshold and indexation. MODEL §9.6 defines the warning at or above it.
describe('Division 296 working closing balance warning (§9.6)', () => {
  // ruleContinuation.boundary.test.ts pins $3,150,000 from 1 July 2028 at 3% inflation.
  it.each([
    { date: '2026-08-01', balance: 2_999_999, warns: false },
    { date: '2026-08-01', balance: 3_000_000, warns: true },
    { date: '2026-08-01', balance: 3_000_001, warns: true },
    { date: '2028-07-01', balance: 3_149_999, warns: false },
    { date: '2028-07-01', balance: 3_150_000, warns: true },
    { date: '2028-07-01', balance: 3_150_001, warns: true },
  ] as const)('reports warning=$warns on $date at closing super $$balance', ({ date, balance, warns }) => {
    const inputs = firePlanInputs()
    inputs.asOfDate = date
    inputs.assumptions.inflation = 0.03
    inputs.assumptions.targetAge = 59
    // No contributions or returns change the balance. Spending and no accessible
    // assets keep the person on the working path through the horizon.
    inputs.people[0]!.dateOfBirth = '1970-08-01'
    inputs.people[0]!.superBalance = balance
    inputs.nonSuper.balance = 0
    inputs.expenses = [{ id: 'living', name: 'Living', annualAmount: 12_000 }]

    const result = calculateFirePlan(inputs)
    const firstMonth = result.projection[0]!

    expect(firstMonth.date).toBe(date)
    expect(firstMonth.hasRetired).toBe(false)
    expect(firstMonth.people[0]!.superAccumulationBalanceReal).toBe(balance)
    expect(firstMonth.warnings.some(({ code }) => code === 'DIV296_NOT_MODELLED')).toBe(warns)
    expect(result.warnings.some(({ code }) => code === 'DIV296_NOT_MODELLED')).toBe(warns)
  })
})
