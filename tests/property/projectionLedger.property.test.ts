import { describe, expect, it } from 'vitest'

import {
  calculateFirePlan,
  type FireInputs,
  type LedgerAccountMonth,
  type LedgerFlow,
  type ProjectionLedgerMonth,
  type ProjectionMonth,
} from '../../src/engine'
import { buildWorkingAccumulationPath } from '../../src/model/accumulate'
import { createProjectedAustralianRuleRepository } from '../../src/rules/continuation'
import { goldenFireScenarios, inputs, mortgage, person, rng } from '../helpers/fireScenarioRegistry'
import { pooledSaleTaxWorkingHousehold } from '../helpers/pooledSaleTaxWorkingHousehold'

function expectClose(actual: number, expected: number, context: string, closing = expected) {
  expect(Math.abs(actual - expected), context).toBeLessThanOrEqual(1e-6 * Math.max(1, Math.abs(closing)))
}

function ledgerAccounts(month: ProjectionMonth, ledger: ProjectionLedgerMonth) {
  const nonSuperLines: LedgerFlow[] = [
    'investmentReturn', 'surplusInvested', 'excessOffsetReleased', 'investmentTax', 'soldForSpending',
  ]
  const debtLines: LedgerFlow[] = ['interest', 'repayment', 'recycled', 'reclassified']
  const accounts = new Map<string, [LedgerAccountMonth, number | undefined, LedgerFlow[]]>([
    ['emergencyFund', [ledger.emergencyFund, month.ringfencedOffsetEmergencyCashReal, []]],
    ['mortgageExcessOffset', [ledger.mortgageExcessOffset, month.mortgageExcessOffsetReal, ['surplusRetained', 'released']]],
    ['retirementCashReserve', [ledger.retirementCashReserve, month.retirementCashReserveReal, []]],
    ['privateDebt', [ledger.privateDebt, undefined, debtLines]],
    ['deductibleDebt', [ledger.deductibleDebt, undefined, debtLines]],
  ])
  for (const p of month.people) {
    accounts.set(`nonSuper.${p.id}`, [ledger.nonSuperByPerson[p.id]!, month.nonSuperBalanceRealByPerson[p.id], nonSuperLines])
    accounts.set(`superAccumulation.${p.id}`, [
      ledger.superAccumulationByPerson[p.id]!,
      p.superAccumulationBalanceReal,
      ['investmentReturn', 'contributions', 'contributionsTax', 'division293'],
    ])
    accounts.set(`superRetirement.${p.id}`, [ledger.superRetirementByPerson[p.id]!, p.superRetirementBalanceReal, []])
  }
  return accounts
}

function expectOpeningAllocation(inputs: FireInputs, ledger: ProjectionLedgerMonth, context: string) {
  let emergency = 0
  let excessOffset = 0
  let privateDebt = 0
  let deductibleDebt = 0
  let openingOrdinary = inputs.nonSuper.balance
  let directAddition = 0
  const recycledByPerson = Object.fromEntries(inputs.people.map(({ id }) => [id, 0]))
  for (const debt of inputs.debts) {
    const fund = debt.minimumRingfencedOffsetBalance
    const dr = debt.debtRecycling?.enabled ? debt.debtRecycling : undefined
    const retained = debt.prioritiseOffsetDuringAccumulation
      ? Math.min(debt.currentOffsetBalance, Math.max(fund, debt.currentPrincipalBalance)) - fund
      : 0
    const invested = debt.currentOffsetBalance - fund - retained
    const openingDeductible = dr?.currentDeductibleDebt ?? 0
    const openingRecycled = dr ? Math.min(invested, debt.currentPrincipalBalance - openingDeductible) : 0
    emergency += fund
    excessOffset += retained
    privateDebt += debt.currentPrincipalBalance - openingDeductible - openingRecycled
    deductibleDebt += openingDeductible + openingRecycled
    directAddition += invested - openingRecycled
    if (dr) {
      openingOrdinary -= dr.currentDebtRecycledInvestmentsBalance
      for (const { id } of inputs.people) {
        recycledByPerson[id]! += (dr.currentDebtRecycledInvestmentsBalance + openingRecycled) * dr.ownershipShareByPerson[id]!
      }
    }
  }

  expectClose(ledger.emergencyFund.openingNominal, emergency, `${context} opening emergency fund`)
  expectClose(ledger.mortgageExcessOffset.openingNominal, excessOffset, `${context} opening excess offset`)
  expectClose(ledger.privateDebt.openingNominal, privateDebt, `${context} opening private debt`)
  expectClose(ledger.deductibleDebt.openingNominal, deductibleDebt, `${context} opening deductible debt`)
  expectClose(ledger.retirementCashReserve.openingNominal, 0, `${context} opening reserve`)
  for (const { id, superBalance } of inputs.people) {
    const openingNonSuper = openingOrdinary * inputs.nonSuper.ownershipShareByPerson[id]! +
      directAddition * inputs.nonSuper.futureAdditionsOwnershipShareByPerson[id]! + recycledByPerson[id]!
    expectClose(ledger.nonSuperByPerson[id]!.openingNominal, openingNonSuper, `${context} opening ${id} non-super`)
    expectClose(ledger.superAccumulationByPerson[id]!.openingNominal, superBalance, `${context} opening ${id} super`)
    expectClose(ledger.superRetirementByPerson[id]!.openingNominal, 0, `${context} opening ${id} retirement phase`)
  }
}

function checkProjection(id: string, inputs: FireInputs, projection: ProjectionMonth[]) {
  const workingProjection = projection.filter(({ hasRetired }) => !hasRetired)
  const workingPath = workingProjection.length === 0 ? [] : buildWorkingAccumulationPath({
    inputs,
    projectionStartDate: workingProjection[0]!.date,
    projectionEndDate: workingProjection.at(-1)!.date,
    rules: createProjectedAustralianRuleRepository(inputs.assumptions.inflation),
  }).months
  const workingByDate = new Map(workingPath.map((month) => [month.month, month]))
  let previous: ReturnType<typeof ledgerAccounts> | undefined
  const peopleIds = inputs.people.map(({ id }) => id).sort()
  for (const month of projection) {
    const context = `${id} ${month.date}`
    if (month.hasRetired) {
      expect(month, context).not.toHaveProperty('ledger')
      expect(month.unfundedCashFlowReal, context).toBe(0)
      for (const p of month.people) {
        expect(p, context).toMatchObject({
          grossEmploymentIncomeReal: 0,
          incomeTaxReal: 0,
          medicareLevyReal: 0,
          netEmploymentIncomeReal: 0,
          deductibleInterestTaxBenefitReal: 0,
          division293PaidFromCashReal: 0,
        })
      }
      continue
    }
    const ledger = month.ledger!
    expect(ledger, context).toBeDefined()
    for (const byPerson of [ledger.nonSuperByPerson, ledger.superAccumulationByPerson, ledger.superRetirementByPerson]) {
      expect(Object.keys(byPerson).sort(), context).toEqual(peopleIds)
    }
    expect(Object.keys(month.nonSuperBalanceRealByPerson).sort(), context).toEqual(peopleIds)
    if (previous === undefined) expectOpeningAllocation(inputs, ledger, context)

    const accounts = ledgerAccounts(month, ledger)
    for (const [name, [account, real, allowed]] of accounts) {
      const { openingNominal, flowsNominal, closingNominal } = account
      let total = openingNominal
      for (const line of Object.keys(flowsNominal) as LedgerFlow[]) {
        expect(allowed, `${context} ${name} uses ${line}`).toContain(line)
        expect(Math.abs(flowsNominal[line]!), `${context} ${name} ${line}`).toBeGreaterThan(0)
        total += flowsNominal[line]!
      }
      expectClose(total, closingNominal, `${context} ${name} identity`)
      if (previous !== undefined) {
        expectClose(openingNominal, previous.get(name)![0].closingNominal, `${context} ${name} continuity`)
      }
      if (real !== undefined) {
        expectClose(closingNominal * month.todayDollarFactor, real, `${context} ${name} tie-back`, closingNominal)
      }
    }
    previous = accounts

    const nonSuper = Object.values(ledger.nonSuperByPerson)
    const nonSuperClosing = nonSuper.reduce((sum, account) => sum + account.closingNominal, 0)
    expectClose(nonSuperClosing * month.todayDollarFactor, month.nonSuperBalanceReal, `${context} total non-super`, nonSuperClosing)
    const debtClosing = ledger.privateDebt.closingNominal + ledger.deductibleDebt.closingNominal
    expectClose(debtClosing * month.todayDollarFactor, month.debtBalanceReal, `${context} total debt`, debtClosing)
    const working = workingByDate.get(month.date)!
    const fees = working.debts.reduce((sum, debt) => sum + debt.feesNominal, 0)
    const repayments = -(ledger.privateDebt.flowsNominal.repayment ?? 0) -
      (ledger.deductibleDebt.flowsNominal.repayment ?? 0)
    expectClose(repayments + fees, month.debtRepaymentsReal / month.todayDollarFactor, `${context} repayments plus fees`)
    if (working.workingNonSuperSale !== undefined && working.workingOpeningCgtFundingShortfallNominal === 0) {
      const soldForSpending = nonSuper.reduce((sum, account) => sum - (account.flowsNominal.soldForSpending ?? 0), 0)
      expectClose(soldForSpending, working.workingNetCashProducedNominal!, `${context} net sale proceeds`)
    }
    const offsetReleased = nonSuper.reduce((sum, account) => sum + (account.flowsNominal.excessOffsetReleased ?? 0), 0)
    expectClose(offsetReleased, -(ledger.mortgageExcessOffset.flowsNominal.released ?? 0), `${context} released offset`, ledger.mortgageExcessOffset.closingNominal)
    for (const line of ['recycled', 'reclassified'] as const) {
      expectClose(ledger.privateDebt.flowsNominal[line] ?? 0, -(ledger.deductibleDebt.flowsNominal[line] ?? 0), `${context} ${line}`, debtClosing)
    }
  }
  return workingPath
}

function generatedScenarios() {
  const random = rng(22_093)
  const scenarios = Array.from({ length: 6 }, (_, index) => {
    const dr = index >= 3
    const model = inputs({
      people: [
        { ...person('p1', '1966-02-01', 100_000), annualSalaryExcludingSuper: 305_000, division293PaymentSource: 'cash' },
        { ...person('p2', '1966-05-01', 100_000), annualSalaryExcludingSuper: 280_000, division293PaymentSource: 'super' },
      ],
    })
    model.household.relationshipStatus = 'couple'
    model.assumptions.targetAge = 61
    model.assumptions.additionalWorkAfterFireMonths = 4
    model.assumptions.retirementCashReserveMonths = 2
    model.nonSuper.balance = 20_000 + Math.floor(random() * 10_000)
    model.nonSuper.ownershipShareByPerson = { p1: 0.75, p2: 0.25 }
    model.nonSuper.futureAdditionsOwnershipShareByPerson = { p1: 0, p2: 1 }
    model.expenses = [{ id: 'living', name: 'Living', annualAmount: 40_000 }]
    model.debts = [mortgage({
      mortgageAtRetirement: index % 2 === 0 ? 'pay_off' : 'continue_repayments',
      currentPrincipalBalance: dr ? 150_000 : 30_000,
      scheduledMonthlyRepaymentExcludingFees: dr ? 3_000 : 1_000,
      annualInterestRate: 0.03 + random() * 0.04,
      currentOffsetBalance: index === 0 ? 32_000 : index === 1 ? 400 : 5_000,
      minimumRingfencedOffsetBalance: 400,
      prioritiseOffsetDuringAccumulation: index < 2,
    })]
    if (dr) {
      model.debts[0]!.debtRecycling = {
        enabled: true,
        currentDeductibleDebt: 15_000,
        currentDebtRecycledInvestmentsBalance: 10_000,
        ownershipShareByPerson: { p1: 1, p2: 0 },
      }
      model.nonSuper.currentUnrealisedCapitalGain = 5_000
      model.expenses.push({ id: 'shock', name: 'Shock', annualAmount: 3_000_000, startDate: '2026-09-01' })
    }
    return { id: `generated-${index}`, model }
  })
  return [...scenarios, { id: 'generated-pooled-sale-tax', model: pooledSaleTaxWorkingHousehold() }]
}

describe('MODEL §17.1 working projection ledger (invariants 92–93)', () => {
  it.each(goldenFireScenarios)('reconciles every working month of $id', ({ id, build }) => {
    const model = build()
    checkProjection(id, model, calculateFirePlan(model).projection)
  })

  it('reconciles generated working months and exercises each allocation and shortfall path', () => {
    const working = []
    const workingStrategies = new Set<FireInputs['debts'][number]['mortgageAtRetirement']>()
    let hasFundedReserve = false
    let hasPooledSaleTax = false
    for (const { id, model } of generatedScenarios()) {
      const { projection } = calculateFirePlan(model)
      const workingPath = checkProjection(id, model, projection)
      hasFundedReserve ||= projection.some(({ retirementCashReserveReal }) => retirementCashReserveReal > 0)
      hasPooledSaleTax ||= workingPath.some(({ workingNonSuperSale: sale, workingOpeningCgtFundingShortfallNominal }) =>
        sale !== undefined && workingOpeningCgtFundingShortfallNominal === 0 &&
        Object.entries(sale.incrementalSaleTaxByPersonNominal).some(([personId, tax]) =>
          tax > (sale.saleByPersonNominal[personId] ?? 0)))
      if (workingPath.length > 0) {
        for (const debt of model.debts) workingStrategies.add(debt.mortgageAtRetirement)
      }
      for (const month of projection.filter(({ hasRetired }) => !hasRetired)) {
        working.push({ month, ledger: month.ledger! })
      }
    }

    expect(working.some(({ month }) => month.people.length === 2)).toBe(true)
    expect(workingStrategies).toEqual(new Set(['pay_off', 'continue_repayments']))
    expect(hasFundedReserve).toBe(true)
    expect(hasPooledSaleTax).toBe(true)
    expect(working.some(({ ledger }) => (ledger.deductibleDebt.flowsNominal.recycled ?? 0) > 0)).toBe(true)
    expect(working.some(({ ledger }) => (ledger.privateDebt.flowsNominal.reclassified ?? 0) > 0)).toBe(true)
    expect(working.some(({ ledger }) => (ledger.mortgageExcessOffset.flowsNominal.released ?? 0) < 0)).toBe(true)
    expect(working.some(({ ledger }) => (ledger.mortgageExcessOffset.flowsNominal.surplusRetained ?? 0) > 0)).toBe(true)
    expect(working.some(({ ledger }) => (ledger.nonSuperByPerson.p1?.flowsNominal.investmentTax ?? 0) < 0)).toBe(true)
    expect(working.some(({ ledger }) => (ledger.nonSuperByPerson.p1?.flowsNominal.soldForSpending ?? 0) < 0)).toBe(true)
    expect(working.some(({ month }) => month.unfundedCashFlowReal > 0)).toBe(true)
    expect(working.some(({ month }) => month.people[0]!.deductibleInterestTaxBenefitReal > 0)).toBe(true)
    expect(working.some(({ month }) => month.people[0]!.division293PaidFromCashReal > 0)).toBe(true)
    expect(working.some(({ ledger }) => (ledger.superAccumulationByPerson.p2?.flowsNominal.division293 ?? 0) < 0)).toBe(true)
  })
})
