import { afterEach, expect, it, vi } from 'vitest'

import { calculateFirePlan } from '../../src/engine'
import * as accumulation from '../../src/model/accumulate'
import { calculateProgressiveInvestmentTaxYtd } from '../../src/model/progressiveInvestmentTax'
import type { RetirementSimulationMonth } from '../../src/model/retirementSimulation'
import { validateFireDate } from '../../src/model/validateFireDate'
import * as pension from '../../src/pension/calculateAgePension'
import { createProjectedAustralianRuleRepository } from '../../src/rules/continuation'
import type { FireInputs } from '../../src/types/inputs'
import { firePlanInputs } from '../helpers/firePlanInputs'

afterEach(() => vi.restoreAllMocks())

const owners = ['a', 'b'] as const
type Owner = typeof owners[number]

function soleOwnership(owner: Owner) {
  return { a: Number(owner === 'a'), b: Number(owner === 'b') }
}

function couple(
  drOwner: Owner,
  futureOwner: Owner,
  treatment: 'continue_repayments' | 'pay_off',
): FireInputs {
  const inputs = firePlanInputs()
  inputs.household = {
    relationshipStatus: 'couple',
    homeownership: 'homeowner',
    assumeAgePensionResidenceEligible: true,
  }
  inputs.people = owners.map((id) => ({
    ...inputs.people[0]!,
    id,
    dateOfBirth: '1959-01-15',
    annualSalaryExcludingSuper: 120_000,
  }))
  inputs.assumptions.targetAge = 69
  inputs.assumptions.additionalWorkAfterFireMonths = treatment === 'pay_off' ? 1 : 3
  inputs.assumptions.nonSuperNominalReturnAfterFeesBeforeTax = 0.14
  inputs.assumptions.incomeReturnShare = 1
  // Three months of salary surplus exhaust private debt and produce a direct
  // remainder. After one month both debt components still need to be paid off.
  // The opening pool can fund those sales and earns taxable retirement income
  // by June. The ordinary pool starts at zero, so its first addition is visible.
  inputs.nonSuper = {
    balance: 490_000,
    ownershipShareByPerson: { a: 0.5, b: 0.5 },
    futureAdditionsOwnershipShareByPerson: soleOwnership(futureOwner),
  }
  inputs.expenses = [{ id: 'living', name: 'Living', annualAmount: 24_000 }]
  inputs.debts = [{
    id: 'mortgage',
    name: 'Mortgage',
    type: 'mortgage',
    currentPrincipalBalance: 45_000,
    scheduledMonthlyRepaymentExcludingFees: 1_000,
    annualInterestRate: 0.06,
    annualFees: 0,
    repaymentType: 'principalAndInterest',
    currentOffsetBalance: 0,
    minimumRingfencedOffsetBalance: 0,
    prioritiseOffsetDuringAccumulation: false,
    mortgageAtRetirement: treatment,
    debtRecycling: {
      enabled: true,
      currentDeductibleDebt: 20_000,
      currentDebtRecycledInvestmentsBalance: inputs.nonSuper.balance,
      ownershipShareByPerson: soleOwnership(drOwner),
    },
  }]
  return inputs
}

function expectMoney(actual: number, expected: number) {
  expect(Math.abs(actual - expected)).toBeLessThanOrEqual(1e-6)
}

function runPlan(inputs: FireInputs) {
  const build = vi.spyOn(accumulation, 'buildWorkingAccumulationPath')
  const result = calculateFirePlan(inputs)
  const path = build.mock.results[0]!.value as accumulation.WorkingAccumulationPath
  build.mockRestore()
  expect(result.fireDate).not.toBeNull()
  expect(result.validation.authoritativeRetirementSimulationValidated).toBe(true)

  // The public result omits debt character, pool sub-ledgers and pension assets.
  // Replay the authoritative validation at the reported FIRE date.
  const assess = vi.spyOn(pension, 'calculateAgePension')
  const validation = validateFireDate({
    inputs,
    accumulationPath: path,
    fireDate: result.fireDate!,
    projectionEndDate: result.projectionEndDate,
    // Same rules and reserve setting as calculateFirePlan's validation call.
    rules: createProjectedAustralianRuleRepository(inputs.assumptions.inflation),
    reserveAware: inputs.assumptions.retirementCashReserveMonths > 0,
    calculateCapitalRequirement: false,
  })
  const assessments = assess.mock.results.map(({ value }) => value as pension.AgePensionResult)
  assess.mockRestore()
  expect(validation.validation.authoritativeRetirementSimulationValidated).toBe(true)
  const retirement = validation.retirementSimulation!.months
  expect(assessments).toHaveLength(retirement.length)
  return { result, path, retirement, assessments }
}

function taxWithoutDeduction(inputs: FireInputs, month: RetirementSimulationMonth) {
  const rules = createProjectedAustralianRuleRepository(inputs.assumptions.inflation)
  const tax = rules.resolveTax(month.transactionDate)
  const medicare = rules.resolveMedicare(month.transactionDate)
  if (tax.status === 'missing' || medicare.status === 'missing') {
    throw new Error(`Missing investment tax rules for ${month.transactionDate}`)
  }
  return calculateProgressiveInvestmentTaxYtd({
    people: owners.map((personId) => ({
      ...month.progressiveInvestmentTax!.byPerson[personId]!,
      personId,
      deductibleInterestYtd: 0,
    })),
    relationshipStatus: inputs.household.relationshipStatus,
    taxRules: tax.value,
    medicareRules: medicare.value,
  }).byPerson
}

it('swaps FIRE ownership and tax attribution while preserving household accessible and pension-assessable balances', () => {
  const totals = owners.map((drOwner, index) => {
    const futureOwner = owners[1 - index]!
    const inputs = couple(drOwner, futureOwner, 'continue_repayments')
    const { result, path, retirement, assessments } = runPlan(inputs)
    const workingProjection = result.projection.filter(({ hasRetired }) => !hasRetired)
    const working = path.months.find((month) =>
      month.month < result.fireDate! && month.workingDirectAdditionNominal! > 0,
    )!
    const opening = working.openingFireNonSuperState!
    const closing = working.closingFireNonSuperState!
    expect(working.workingCashSurplusNominal).toBeGreaterThan(0)
    expect(working.workingRecycledNominal).toBeGreaterThan(0)
    expect(working.deductibleInterestNominal).toBeGreaterThan(0)
    expect(working.deductibleInterestTaxBenefitNominal).toBeGreaterThan(0)
    expect(opening.ordinary.balanceByPersonNominal).toEqual({ a: 0, b: 0 })
    expectMoney(closing.ordinary.balanceByPersonNominal[futureOwner]!, working.workingDirectAdditionNominal!)
    expect(closing.ordinary.balanceByPersonNominal[drOwner]).toBe(0)
    expectMoney(
      closing.debtRecycled.balanceByPersonNominal[drOwner]! -
        opening.debtRecycled.balanceByPersonNominal[drOwner]! - working.nonSuperInvestmentReturnNominal,
      working.workingRecycledNominal!,
    )
    expect(closing.debtRecycled.balanceByPersonNominal[futureOwner]).toBe(0)
    const workingDrOwner = working.people.find(({ id }) => id === drOwner)!
    const workingFutureOwner = working.people.find(({ id }) => id === futureOwner)!
    expectMoney(workingDrOwner.annualisedModelledDrDeductionNominal!, working.deductibleInterestNominal! * 12)
    expectMoney(workingDrOwner.monthlyDeductibleInterestTaxBenefitNominal!, working.deductibleInterestTaxBenefitNominal!)
    // The allocator's last-person remainder can leave floating-point residue for a zero-share owner.
    expect(Math.abs(workingFutureOwner.annualisedModelledDrDeductionNominal!)).toBeLessThanOrEqual(1e-9)
    expect(workingFutureOwner.monthlyDeductibleInterestTaxBenefitNominal).toBe(0)

    const atFire = result.balancesAtFire!.nonSuperRealByPerson
    expectMoney(result.accessibleNonSuperAtFireReal!, atFire.a! + atFire.b!)
    expect(result.accessibleNonSuperAtFireReal).toBeGreaterThan(Math.max(atFire.a!, atFire.b!))
    const firstRetired = retirement[0]!
    const firstInterest = firstRetired.debts[0]!.deductibleInterestNominal!
    expect(firstInterest).toBeGreaterThan(0)
    expectMoney(firstRetired.progressiveInvestmentTax!.byPerson[drOwner]!.deductibleInterestYtd, firstInterest)
    expect(Math.abs(firstRetired.progressiveInvestmentTax!.byPerson[futureOwner]!.deductibleInterestYtd)).toBeLessThanOrEqual(1e-9)

    const juneIndex = retirement.findIndex(({ month }) => month === '2027-06-01')
    expect(juneIndex).toBeGreaterThan(0)
    const june = retirement[juneIndex]!
    const may = retirement[juneIndex - 1]!
    const assessed = assessments[juneIndex]!
    expect(assessed.eligiblePersonIds).toEqual(owners)
    expect(assessed.residenceEligible).toBe(true)
    expect(june.progressiveTaxFundingWithdrawals).toHaveLength(0)
    const balancesAtAssessment = owners.map((owner) =>
      june.returnBearingOpeningNonSuperBalanceByPersonNominal[owner]! +
      june.nonSuperInvestmentReturnByPersonNominal[owner]! +
      june.progressiveTaxApplicationByPerson[owner]!.ownerNonSuperBalanceChangeNominal,
    )
    const [a, b] = balancesAtAssessment
    expect(a).toBeGreaterThan(0)
    expect(b).toBeGreaterThan(0)
    const assets = assessed.assessableAssets
    expectMoney(assets.nonSuperInvestmentsNominal, a! + b!)
    expectMoney(
      assets.totalAssessableAssetsNominal,
      a! + b! + assets.totalAssessableSuperNominal + june.ringfencedOffsetEmergencyCashNominal +
        june.mortgageExcessOffsetNominal + june.openingRetirementCashReserveNominal,
    )

    const juneWithout = taxWithoutDeduction(inputs, june)
    const mayWithout = taxWithoutDeduction(inputs, may)
    const retirementTaxBenefits = owners.map((owner) => {
      const actual = june.progressiveInvestmentTax!.byPerson[owner]!
      const beforeDeduction = juneWithout[owner]!.cumulativeNetInvestmentTaxNominal -
        mayWithout[owner]!.cumulativeNetInvestmentTaxNominal
      const benefit = beforeDeduction - actual.monthlyProgressiveTaxSettlementNominal
      if (owner === drOwner) {
        expect(actual.deductibleInterestYtd).toBeGreaterThan(0)
        expect(benefit).toBeGreaterThan(0)
      } else {
        expect(Math.abs(actual.deductibleInterestYtd)).toBeLessThanOrEqual(1e-9)
        expectMoney(benefit, 0)
      }
      return benefit
    })

    const accessible = [workingProjection.find(({ date }) => date === working.month)!, result.projection.find(({ date }) => date === june.month)!].map((month) => {
      const { a, b } = month.nonSuperBalanceRealByPerson
      const accessibleSuper = month.hasRetired ? month.people.reduce((total, person) =>
        total + (person.canAccessSuper ? person.superAccumulationBalanceReal + person.superRetirementBalanceReal : 0), 0) : 0
      const accessibleNonSuper = month.accessibleInvestableAssetsReal - accessibleSuper - month.retirementCashReserveReal
      expectMoney(accessibleNonSuper, a! + b!)
      expect(accessibleNonSuper).toBeGreaterThan(Math.max(a!, b!))
      return accessibleNonSuper
    })
    return {
      fireDate: result.fireDate,
      accessible: [result.accessibleNonSuperAtFireReal!, ...accessible],
      assessable: assets.nonSuperInvestmentsNominal,
      assessableTotal: assets.totalAssessableAssetsNominal,
      retirementBenefit: retirementTaxBenefits[index]!,
      workingBenefit: workingDrOwner.monthlyDeductibleInterestTaxBenefitNominal!,
    }
  })

  const [a, b] = totals
  expect(a!.fireDate).toBe(b!.fireDate)
  a!.accessible.forEach((amount, index) => expectMoney(amount, b!.accessible[index]!))
  expectMoney(a!.assessable, b!.assessable)
  expectMoney(a!.assessableTotal, b!.assessableTotal)
  expectMoney(a!.workingBenefit, b!.workingBenefit)
  expectMoney(a!.retirementBenefit, b!.retirementBenefit)
})

it('pays off both FIRE debt components and retains unleveraged recycled investments with their owner', () => {
  const { result, retirement } = runPlan(couple('a', 'b', 'pay_off'))
  const mortgage = result.mortgagesAtFire![0]!
  expect(mortgage.treatment).toBe('pay_off')
  // The public FIRE result reports the enabled strategy through this metric.
  expect(result.estimatedDebtRecyclingTaxBenefitToFireReal).toBeGreaterThan(0)
  expect(result.warnings.filter(({ code, message }) =>
    /debt[ _-]+recycl/i.test(`${code} ${message}`) &&
    /disabl|turn(?:ed)? off|ignor/i.test(`${code} ${message}`),
  )).toEqual([])

  const transition = retirement[0]!
  const debt = transition.debts[0]!
  expect(debt.strategy).toBe('pay_off')
  expect(debt.openingDebtCharacterState.privateDebtNominal).toBeGreaterThan(0)
  expect(debt.openingDebtCharacterState.deductibleDebtNominal).toBeGreaterThan(0)
  expect(transition.openingMortgagePayoffFundedNominal).toBeGreaterThan(0)
  expectMoney(transition.openingMortgagePayoffFundedNominal, mortgage.remainingPayoffFromAccessibleAssetsReal)
  expectMoney(transition.openingMortgagePayoffFundedNominal, transition.openingMortgagePayoffRequiredNominal)
  expect(transition.openingMortgagePayoffUnfundedNominal).toBe(0)
  const recycledBeforePayoff = transition.openingFireNonSuperState.debtRecycled.balanceByPersonNominal.a!
  const aAfterPayoff = transition.returnBearingOpeningNonSuperBalanceByPersonNominal.a!
  expect(aAfterPayoff).toBeGreaterThan(0)
  expect(aAfterPayoff).toBeLessThan(recycledBeforePayoff)

  expect(retirement.length).toBeGreaterThan(1)
  retirement.forEach((month, index) => {
    const debt = month.debts[0]!
    if (index > 0) {
      expect(debt.openingDebtCharacterState.privateDebtNominal).toBe(0)
      expect(debt.openingDebtCharacterState.deductibleDebtNominal).toBe(0)
    }
    expect(debt.closingDebtCharacterState.privateDebtNominal).toBe(0)
    expect(debt.closingDebtCharacterState.deductibleDebtNominal).toBe(0)
    expect(debt.deductibleInterestNominal ?? 0).toBe(0)
    expect(debt.interestNominal).toBe(0)
    const state = month.closingFireNonSuperState
    expect(state.debtRecycled.balanceByPersonNominal.a).toBeGreaterThan(0)
    expect(state.debtRecycled.balanceByPersonNominal.b).toBe(0)
    expect(state.linkedDeductiblePrincipalNominal).toBe(0)
    expect(state.linkedDeductiblePrincipalByPersonNominal.a).toBe(0)
    for (const owner of owners) {
      expect(month.progressiveInvestmentTax!.byPerson[owner]!.deductibleInterestYtd).toBe(0)
    }
  })
})
