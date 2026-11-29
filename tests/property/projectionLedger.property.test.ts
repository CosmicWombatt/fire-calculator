import { describe, expect, it } from 'vitest'

import {
  buildProjectionYears,
  calculateFirePlan,
  type FireInputs,
  type FireResult,
  type LedgerAccountMonth,
  type LedgerFlow,
  type ProjectionLedgerMonth,
  type ProjectionMonth,
  type ProjectionYear,
} from '../../src/engine'
import { buildWorkingAccumulationPath } from '../../src/model/accumulate'
import { toRetirementOpeningState } from '../../src/model/candidateFireSearch'
import { addCalendarMonths, calendarMonthsBetween } from '../../src/model/dates'
import { simulateRetirement } from '../../src/model/retirementSimulation'
import { createProjectedAustralianRuleRepository } from '../../src/rules/continuation'
import { goldenFireScenarios, inputs, mortgage, person, rng } from '../helpers/fireScenarioRegistry'
import { pooledSaleTaxWorkingHousehold } from '../helpers/pooledSaleTaxWorkingHousehold'

function expectClose(actual: number, expected: number, context: string, closing = expected) {
  expect(Math.abs(actual - expected), context).toBeLessThanOrEqual(1e-6 * Math.max(1, Math.abs(closing)))
}

function ledgerAccounts(month: ProjectionMonth, ledger: ProjectionLedgerMonth) {
  const nonSuperLines: LedgerFlow[] = [
    'investmentReturn', 'surplusInvested', 'excessOffsetReleased', 'investmentTax', 'soldForSpending',
    'soldForMortgagePayoff', 'soldForReserve',
  ]
  const debtLines: LedgerFlow[] = ['interest', 'repayment', 'recycled', 'reclassified', 'paidOffFromOffset', 'paidOffFromAssets']
  const retirementSuperLines: LedgerFlow[] = [
    'investmentReturn', 'phaseTransfer', 'withdrawnForSpending', 'withdrawnForMortgagePayoff', 'withdrawnForTax',
  ]
  const accounts = new Map<string, [LedgerAccountMonth, number | undefined, LedgerFlow[]]>([
    ['emergencyFund', [ledger.emergencyFund, month.ringfencedOffsetEmergencyCashReal, []]],
    ['mortgageExcessOffset', [ledger.mortgageExcessOffset, month.mortgageExcessOffsetReal, ['surplusRetained', 'released', 'usedForMortgagePayoff']]],
    ['retirementCashReserve', [ledger.retirementCashReserve, month.retirementCashReserveReal, ['carved']]],
    ['privateDebt', [ledger.privateDebt, undefined, debtLines]],
    ['deductibleDebt', [ledger.deductibleDebt, undefined, debtLines]],
  ])
  for (const p of month.people) {
    accounts.set(`nonSuper.${p.id}`, [ledger.nonSuperByPerson[p.id]!, month.nonSuperBalanceRealByPerson[p.id], nonSuperLines])
    accounts.set(`superAccumulation.${p.id}`, [
      ledger.superAccumulationByPerson[p.id]!,
      p.superAccumulationBalanceReal,
      [...retirementSuperLines, 'contributions', 'contributionsTax', 'division293'],
    ])
    accounts.set(`superRetirement.${p.id}`, [ledger.superRetirementByPerson[p.id]!, p.superRetirementBalanceReal, retirementSuperLines])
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

function sumFlow(accounts: readonly LedgerAccountMonth[], line: LedgerFlow) {
  return accounts.reduce((sum, account) => sum + (account.flowsNominal[line] ?? 0), 0)
}

function checkFireOpenings(result: FireResult, month: ProjectionMonth, context: string) {
  const balances = result.balancesAtFire!
  const { ledger, todayDollarFactor } = month
  const real = (amount: number) => amount * todayDollarFactor
  let nonSuper = 0
  for (const { id } of month.people) {
    const nonSuperOpening = ledger.nonSuperByPerson[id]!.openingNominal
    nonSuper += nonSuperOpening
    expectClose(real(nonSuperOpening), balances.nonSuperRealByPerson[id]!, `${context} ${id} opening non-super at FIRE`)
    expectClose(real(ledger.superAccumulationByPerson[id]!.openingNominal +
      ledger.superRetirementByPerson[id]!.openingNominal), balances.superRealByPerson[id]!, `${context} ${id} opening super at FIRE`)
  }
  expectClose(real(nonSuper), balances.nonSuperReal, `${context} opening total non-super at FIRE`)
  expectClose(real(ledger.emergencyFund.openingNominal), balances.ringfencedOffsetEmergencyCashReal, `${context} opening emergency fund at FIRE`)
  expectClose(real(ledger.mortgageExcessOffset.openingNominal), balances.mortgageExcessOffsetReal, `${context} opening excess offset at FIRE`)
  expectClose(real(ledger.emergencyFund.openingNominal + ledger.mortgageExcessOffset.openingNominal), balances.mortgageOffsetBalanceReal, `${context} opening total offset at FIRE`)
  expectClose(real(ledger.privateDebt.openingNominal + ledger.deductibleDebt.openingNominal), balances.debtReal, `${context} opening debt at FIRE`)
}

function yearAccounts({ accounts }: ProjectionYear) {
  const { nonSuperByPerson, superAccumulationByPerson, superRetirementByPerson, ...household } = accounts
  return new Map([
    ...Object.entries(household),
    ...Object.entries(nonSuperByPerson).map(([id, account]) => [`nonSuper.${id}`, account] as const),
    ...Object.entries(superAccumulationByPerson).map(([id, account]) => [`superAccumulation.${id}`, account] as const),
    ...Object.entries(superRetirementByPerson).map(([id, account]) => [`superRetirement.${id}`, account] as const),
  ])
}

function peopleClosingTotal(accounts: Record<string, { closing: number }>) {
  return Object.values(accounts).reduce((sum, { closing }) => sum + closing, 0)
}

function checkProjectionYears(id: string, result: FireResult) {
  for (const basis of ['today', 'future'] as const) {
    const rows = buildProjectionYears(result, basis)
    let previous: ReturnType<typeof yearAccounts> | undefined
    for (const row of rows) {
      const context = `${id} FY ${row.financialYearEnding} ${basis}`
      const employmentIncome = Object.values(row.people).reduce(
        (sum, person) => sum + person.netEmploymentIncome + person.deductibleInterestTaxBenefit, 0,
      )
      expectClose(employmentIncome, row.household.employmentIncome,
        `${context} sum of netEmploymentIncome + deductibleInterestTaxBenefit vs household.employmentIncome`)

      const { accounts: closingAccounts, closingTotals } = row
      const outsideSuper = peopleClosingTotal(closingAccounts.nonSuperByPerson)
      const superTotal = peopleClosingTotal(closingAccounts.superAccumulationByPerson) +
        peopleClosingTotal(closingAccounts.superRetirementByPerson)
      const cash = closingAccounts.emergencyFund.closing + closingAccounts.mortgageExcessOffset.closing +
        closingAccounts.retirementCashReserve.closing
      const mortgageDebt = closingAccounts.privateDebt.closing + closingAccounts.deductibleDebt.closing
      expectClose(closingTotals.outsideSuper, outsideSuper, `${context} closing outside super`)
      expectClose(closingTotals.super, superTotal, `${context} closing super`)
      expectClose(closingTotals.cash, cash, `${context} closing cash`)
      expectClose(closingTotals.mortgageDebt, mortgageDebt, `${context} closing mortgage debt`)

      const accounts = yearAccounts(row)
      for (const [name, { opening, flows, inflationAdjustment, closing }] of accounts) {
        const totalFlows = Object.values(flows).reduce((sum, flow) => sum + flow, 0)
        expectClose(opening + totalFlows + inflationAdjustment, closing, `${context} ${name} identity`)
        if (previous !== undefined) {
          expectClose(opening, previous.get(name)!.closing, `${context} ${name} continuity`)
        }
        if (basis === 'future') expect(inflationAdjustment, `${context} ${name}`).toBe(0)
      }
      previous = accounts
    }
    const coveredMonths = rows.flatMap(({ firstMonth, lastMonth }) => Array.from(
      { length: calendarMonthsBetween(firstMonth, lastMonth) + 1 },
      (_, index) => addCalendarMonths(firstMonth, index),
    ))
    expect(coveredMonths, `${id} ${basis} projection coverage`).toEqual(result.projection.map(({ date }) => date))
  }
}

function checkProjection(id: string, inputs: FireInputs, result: FireResult) {
  const { projection } = result
  const rules = createProjectedAustralianRuleRepository(inputs.assumptions.inflation)
  const { months: path } = buildWorkingAccumulationPath({
    inputs,
    projectionStartDate: result.projectionStartDate,
    projectionEndDate: result.fireDate ?? result.projectionEndDate,
    rules,
  })
  const workingPath = result.fireDate === null ? path : path.slice(0, -1)
  const workingByDate = new Map(workingPath.map((month) => [month.month, month]))
  const retirement = result.fireDate === null ? undefined : simulateRetirement({
    inputs,
    retirementStartDate: result.fireDate,
    projectionEndDate: result.projectionEndDate,
    startingState: toRetirementOpeningState(path.at(-1)!),
    nonSuperTaxation: 'person_progressive_ytd',
    requireFullRetirementCashReserve: inputs.assumptions.retirementCashReserveMonths > 0,
    rules,
  })
  const retirementByDate = new Map(retirement?.months.map((month) => [month.month, month]))
  let previous: ReturnType<typeof ledgerAccounts> | undefined
  const peopleIds = inputs.people.map(({ id }) => id).sort()
  for (const month of projection) {
    const context = `${id} ${month.date}`
    if (month.hasRetired) {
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
    }
    const ledger = month.ledger
    expect(ledger, context).toBeDefined()
    for (const byPerson of [ledger.nonSuperByPerson, ledger.superAccumulationByPerson, ledger.superRetirementByPerson]) {
      expect(Object.keys(byPerson).sort(), context).toEqual(peopleIds)
    }
    expect(Object.keys(month.nonSuperBalanceRealByPerson).sort(), context).toEqual(peopleIds)
    if (previous === undefined) expectOpeningAllocation(inputs, ledger, context)

    if (month.date === result.fireDate) checkFireOpenings(result, month, context)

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
    const working = workingByDate.get(month.date)
    const debts = month.hasRetired ? retirementByDate.get(month.date)!.debts : working!.debts
    const fees = debts.reduce((sum, debt) => sum + debt.feesNominal, 0)
    const debtAccounts = [ledger.privateDebt, ledger.deductibleDebt]
    const repayments = -sumFlow(debtAccounts, 'repayment')
    expectClose(repayments + fees, month.debtRepaymentsReal / month.todayDollarFactor, `${context} repayments plus fees`)
    if (working !== undefined) {
      if (working.workingNonSuperSale !== undefined && working.workingOpeningCgtFundingShortfallNominal === 0) {
        expectClose(-sumFlow(nonSuper, 'soldForSpending'), working.workingNetCashProducedNominal!, `${context} net sale proceeds`)
      }
    } else {
      const privateInterest = debts.reduce((sum, debt) => sum + (debt.privateInterestNominal ?? 0), 0)
      const deductibleInterest = debts.reduce((sum, debt) => sum + (debt.deductibleInterestNominal ?? 0), 0)
      expectClose(ledger.privateDebt.flowsNominal.interest ?? 0, privateInterest, `${context} private interest`)
      expectClose(ledger.deductibleDebt.flowsNominal.interest ?? 0, deductibleInterest, `${context} deductible interest`)
      const netSpendingWithdrawals = -sumFlow(nonSuper, 'soldForSpending') -
        sumFlow(Object.values(ledger.superAccumulationByPerson), 'withdrawnForSpending') -
        sumFlow(Object.values(ledger.superRetirementByPerson), 'withdrawnForSpending')
      expectClose(netSpendingWithdrawals * month.todayDollarFactor, Math.max(0, month.householdSpendingReal - month.agePensionReal), `${context} net spending withdrawals`)
    }
    expectClose(sumFlow(nonSuper, 'excessOffsetReleased'), -(ledger.mortgageExcessOffset.flowsNominal.released ?? 0), `${context} released offset`, ledger.mortgageExcessOffset.closingNominal)
    expectClose(sumFlow(nonSuper, 'soldForReserve'), -(ledger.retirementCashReserve.flowsNominal.carved ?? 0), `${context} reserve carve`, ledger.retirementCashReserve.closingNominal)
    expectClose(ledger.mortgageExcessOffset.flowsNominal.usedForMortgagePayoff ?? 0, sumFlow(debtAccounts, 'paidOffFromOffset'), `${context} payoff from offset`)
    const payoffFromAssets = sumFlow(nonSuper, 'soldForMortgagePayoff') +
      sumFlow(Object.values(ledger.superAccumulationByPerson), 'withdrawnForMortgagePayoff') +
      sumFlow(Object.values(ledger.superRetirementByPerson), 'withdrawnForMortgagePayoff')
    expectClose(payoffFromAssets, sumFlow(debtAccounts, 'paidOffFromAssets'), `${context} payoff from assets`)
    for (const personId of peopleIds) {
      expectClose(sumFlow([ledger.superAccumulationByPerson[personId]!, ledger.superRetirementByPerson[personId]!], 'phaseTransfer'), 0, `${context} ${personId} phase transfer`)
    }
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
    if (index < 3) model.nonSuper.currentUnrealisedCapitalGain = 2_000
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
  const retirementScenarios = Array.from({ length: 6 }, (_, index) => {
    const model = inputs({ people: [person('p1', '1960-01-15', 100_000)] })
    model.assumptions.targetAge = 67
    model.nonSuper.balance = 40_000 + Math.floor(random() * 5_000)
    model.expenses = [{ id: 'living', name: 'Living', annualAmount: 12_000 }]
    if (index === 0) {
      model.nonSuper.balance = 500
    } else if (index === 1 || index === 2) {
      model.assumptions.incomeReturnShare = 1
      model.assumptions.nonSuperNominalReturnAfterFeesBeforeTax = 0.1
      model.assumptions.frankingCreditRate = index === 1 ? 0.3 : 0
      if (index === 2) model.nonSuper.balance = 1_000_000
    } else if (index === 3) {
      model.people[0]!.dateOfBirth = '1959-01-15'
      model.assumptions.targetAge = 68
      model.household.assumeAgePensionResidenceEligible = true
      model.nonSuper.balance = 5_000
    } else if (index === 4) {
      model.debts = [mortgage({
        currentPrincipalBalance: 12_000,
        scheduledMonthlyRepaymentExcludingFees: 250,
        debtRecycling: {
          enabled: true,
          currentDeductibleDebt: 10_000,
          currentDebtRecycledInvestmentsBalance: 10_000,
          ownershipShareByPerson: { p1: 1 },
        },
      })]
    } else {
      model.debts = [mortgage({
        prioritiseOffsetDuringAccumulation: true,
        currentOffsetBalance: 1_000,
        minimumRingfencedOffsetBalance: 200,
      })]
    }
    return { id: `generated-retirement-${index}`, model }
  })
  return [...scenarios, ...retirementScenarios, { id: 'generated-pooled-sale-tax', model: pooledSaleTaxWorkingHousehold() }]
}

describe('MODEL §17.1 projection ledger (invariants 92–93)', () => {
  it.each(goldenFireScenarios)('reconciles every projection month of $id', ({ id, build }) => {
    const model = build()
    const result = calculateFirePlan(model)
    checkProjection(id, model, result)
    checkProjectionYears(id, result)
  })

  it('reconciles generated projections and exercises working and retirement paths', () => {
    const working = []
    const retired: ProjectionMonth[] = []
    let hasWorkingToRetiredTransition = false
    const fireMonths: ProjectionMonth[] = []
    const workingStrategies = new Set<FireInputs['debts'][number]['mortgageAtRetirement']>()
    let hasFundedReserve = false
    let hasPooledSaleTax = false
    for (const { id, model } of generatedScenarios()) {
      const result = calculateFirePlan(model)
      const { projection } = result
      const workingPath = checkProjection(id, model, result)
      checkProjectionYears(id, result)
      retired.push(...projection.filter(({ hasRetired }) => hasRetired))
      hasWorkingToRetiredTransition ||= result.fireDate !== null && workingPath.length > 0
      const fireMonth = projection.find(({ date }) => date === result.fireDate)
      if (fireMonth !== undefined) fireMonths.push(fireMonth)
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
    expect(hasWorkingToRetiredTransition).toBe(true)
    expect(retired.some(({ people }) => people.length === 2)).toBe(true)
    expect(fireMonths.some(({ ledger }) => (ledger.privateDebt.flowsNominal.paidOffFromAssets ?? 0) < 0)).toBe(true)
    expect(fireMonths.some(({ ledger }) => (ledger.privateDebt.flowsNominal.paidOffFromOffset ?? 0) < 0)).toBe(true)
    expect(retired.some(({ ledger }) => (ledger.privateDebt.flowsNominal.repayment ?? 0) < 0)).toBe(true)
    expect(retired.some(({ ledger }) =>
      (ledger.privateDebt.flowsNominal.interest ?? 0) > 0 &&
      (ledger.deductibleDebt.flowsNominal.interest ?? 0) > 0,
    )).toBe(true)
    expect(fireMonths.some(({ ledger }) => (ledger.mortgageExcessOffset.flowsNominal.released ?? 0) < 0)).toBe(true)
    expect(fireMonths.some(({ ledger, nonSuperOrdinaryInvestmentTaxReal }) =>
      (ledger.retirementCashReserve.flowsNominal.carved ?? 0) > 0 &&
      nonSuperOrdinaryInvestmentTaxReal === 0 &&
      sumFlow(Object.values(ledger.nonSuperByPerson), 'investmentTax') < 0,
    )).toBe(true)
    expect(retired.some(({ ledger }) => sumFlow(Object.values(ledger.superRetirementByPerson), 'phaseTransfer') > 0)).toBe(true)
    expect(retired.some(({ ledger }) => sumFlow(Object.values(ledger.superRetirementByPerson), 'withdrawnForSpending') < 0)).toBe(true)
    expect(retired.some(({ ledger }) => sumFlow(Object.values(ledger.nonSuperByPerson), 'soldForSpending') < 0)).toBe(true)
    for (const sign of [-1, 1]) {
      expect(retired.some(({ people, ledger }) => people.some(({ id, retirementOrdinaryInvestmentTaxReal }) =>
        (retirementOrdinaryInvestmentTaxReal ?? 0) * sign > 0 &&
        (ledger.nonSuperByPerson[id]!.flowsNominal.investmentTax ?? 0) * sign < 0,
      ))).toBe(true)
    }
    expect(retired.some(({ ledger }) => sumFlow(Object.values(ledger.nonSuperByPerson), 'surplusInvested') > 0)).toBe(true)
    expect(retired.some(({ ledger }) => (ledger.deductibleDebt.flowsNominal.reclassified ?? 0) < 0 &&
      sumFlow(Object.values(ledger.nonSuperByPerson), 'soldForSpending') < 0)).toBe(true)
  })
})
