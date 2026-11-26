import { describe, expect, it } from 'vitest'

import { calculateFirePlan, type LedgerAccountMonth } from '../../src/engine'
import { buildWorkingAccumulationPath } from '../../src/model/accumulate'
import { createProjectedAustralianRuleRepository } from '../../src/rules/continuation'
import { firePlanInputs } from '../helpers/firePlanInputs'
import { pooledSaleTaxWorkingHousehold } from '../helpers/pooledSaleTaxWorkingHousehold'

function formulaInputs() {
  const inputs = firePlanInputs()
  inputs.assumptions.targetAge = 61
  inputs.people[0] = {
    ...inputs.people[0]!,
    id: 'p1',
    dateOfBirth: '1970-01-01',
    annualSalaryExcludingSuper: 90_000,
    superBalance: 100_000,
  }
  inputs.nonSuper = {
    balance: 50_000,
    ownershipShareByPerson: { p1: 1 },
    futureAdditionsOwnershipShareByPerson: { p1: 1 },
  }
  inputs.expenses = [{ id: 'living', name: 'Living', annualAmount: 40_000 }]
  return inputs
}

function expectAmount(actual: number, expected: number) {
  expect(Math.abs(actual - expected)).toBeLessThanOrEqual(1e-6)
}

function expectAccount(
  actual: LedgerAccountMonth,
  opening: number,
  flows: LedgerAccountMonth['flowsNominal'],
  closing: number,
) {
  expectAmount(actual.openingNominal, opening)
  expect(Object.keys(actual.flowsNominal).sort()).toEqual(Object.keys(flows).sort())
  for (const [line, amount] of Object.entries(flows)) {
    expectAmount(actual.flowsNominal[line as keyof typeof flows]!, amount)
  }
  expectAmount(actual.closingNominal, closing)
}

describe('MODEL §17.1 pinned working-month ledger', () => {
  it('reconciles two months of wages, taxes, spending and contributions', () => {
    const { projection } = calculateFirePlan(formulaInputs())
    const august = projection[0]!
    const september = projection[1]!
    expect(august).toMatchObject({ date: '2026-08-01', hasRetired: false })
    expect(september).toMatchObject({ date: '2026-09-01', hasRetired: false })
    expectAmount(august.nonSuperBalanceReal, 52_583.333333)
    expectAmount(september.nonSuperBalanceReal, 55_166.666667)
    expectAmount(august.householdEmploymentIncomeReal, 5_916.666667)
    expectAmount(august.people[0]!.superAccumulationBalanceReal, 100_765)
    expectAmount(september.people[0]!.superAccumulationBalanceReal, 101_530)

    const ledger = august.ledger!
    expect(ledger).toBeDefined()
    expectAccount(ledger.nonSuperByPerson.p1!, 50_000, { surplusInvested: 2_583.333333 }, 52_583.333333)
    expectAccount(
      ledger.superAccumulationByPerson.p1!,
      100_000,
      { contributions: 900, contributionsTax: -135 },
      100_765,
    )
    for (const account of [
      ledger.superRetirementByPerson.p1!, ledger.emergencyFund, ledger.mortgageExcessOffset,
      ledger.retirementCashReserve, ledger.privateDebt, ledger.deductibleDebt,
    ]) {
      expectAccount(account, 0, {}, 0)
    }
    expectAmount(august.todayDollarFactor, 1)
    expectAmount(august.unfundedCashFlowReal, 0)

    const p1 = august.people[0]!
    expectAmount(p1.grossEmploymentIncomeReal, 7_500)
    expectAmount(p1.incomeTaxReal, 1_435)
    expectAmount(p1.medicareLevyReal, 148.333333)
    expectAmount(p1.netEmploymentIncomeReal, 5_916.666667)
    expectAmount(p1.deductibleInterestTaxBenefitReal, 0)
    expectAmount(p1.division293PaidFromCashReal, 0)

    expectAccount(september.ledger!.nonSuperByPerson.p1!, 52_583.333333, {
      surplusInvested: 2_583.333333,
    }, 55_166.666667)
    expectAccount(september.ledger!.superAccumulationByPerson.p1!, 100_765, {
      contributions: 900, contributionsTax: -135,
    }, 101_530)
  })

  it('uses whole calendar months for the nominal-to-today-dollar multiplier', () => {
    const inputs = formulaInputs()
    inputs.assumptions.inflation = 0.025

    const { projection } = calculateFirePlan(inputs)
    const october = projection[2]!
    expect(october).toMatchObject({ date: '2026-10-01', hasRetired: false })
    expect(october.todayDollarFactor).toBeCloseTo(1 / 1.025 ** (2 / 12), 14)
  })

  it('pays both partners’ sale tax from the sole owner’s proceeds', () => {
    const inputs = pooledSaleTaxWorkingHousehold()
    const result = calculateFirePlan(inputs)
    expect(result.fireDate).toBeNull()
    const { months } = buildWorkingAccumulationPath({
      inputs,
      projectionStartDate: result.projectionStartDate,
      projectionEndDate: result.projectionStartDate,
      rules: createProjectedAustralianRuleRepository(inputs.assumptions.inflation),
    })
    const working = months[0]!
    const sale = working.workingNonSuperSale!
    const paid = working.workingOpeningCgtPaidNominal!
    const gross = working.workingNonSuperGrossSaleNominal!
    expect(gross).toBeGreaterThan(0)
    expect(paid).toBeGreaterThan(0)
    expect(sale.saleByPersonNominal.b).toBe(0)
    expect(sale.incrementalSaleTaxByPersonNominal.b!).toBeGreaterThan(sale.saleByPersonNominal.b!)
    expectAmount(working.workingOpeningCgtPaidByPersonNominal!.a!, paid)
    expectAmount(working.workingOpeningCgtPaidByPersonNominal!.b!, 0)

    const month = result.projection.find(({ date }) => date === working.month)!
    expect(month.hasRetired).toBe(false)
    const { a, b } = month.ledger!.nonSuperByPerson
    expectAmount(a!.flowsNominal.investmentTax!, -paid)
    expectAmount(a!.flowsNominal.soldForSpending!, -(gross - paid))
    expect(b!.flowsNominal).not.toHaveProperty('investmentTax')
    expect(b!.flowsNominal).not.toHaveProperty('soldForSpending')
    const accounts = Object.values(month.ledger!.nonSuperByPerson)
    expectAmount(accounts.reduce((sum, account) => sum + (account.flowsNominal.investmentTax ?? 0), 0), -paid)
    for (const { flowsNominal } of accounts) {
      expect(flowsNominal.soldForSpending ?? 0).toBeLessThanOrEqual(0)
    }
  })
})
