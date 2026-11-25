import { describe, expect, it } from 'vitest'

import { buildWorkingAccumulationPath } from '../../src/model/accumulate'
import { calculateDebtMortgageMonth } from '../../src/model/debt'
import { resolveRetiredNonSuperMonthlyReturn } from '../../src/model/nonSuperReturnSchedule'
import {
  simulateRetirement,
  type RetirementSimulationOptions,
  type RetirementStartingPersonState,
} from '../../src/model/retirementSimulation'
import type { FireInputs, MortgageInput, PersonInputs } from '../../src/types/inputs'
import { createProjectedAustralianRuleRepository, createProjectedRuleRepository } from '../../src/rules/continuation'
import { medicareRules2026_27 } from '../../src/rules/medicare/2026-27'
import { australianRuleRepository } from '../../src/rules/repository'
import { residentIncomeTaxRules2026_27 } from '../../src/rules/tax/2026-27'
import {
  createFireMortgageDebtCharacterState,
  createFireNonSuperState,
} from '../../src/model/fireInfrastructureState'
import { ruleRepositoryForTest } from '../helpers/ruleRepositoryForTest'

function person(
  id = 'person-a',
  dateOfBirth = '1966-09-15',
): PersonInputs {
  return {
    id,
    dateOfBirth,
    superBalance: 0,
    annualSalaryExcludingSuper: 0,
    annualBonus: 0,
    annualSalarySacrifice: 0,
    annualTaxDeductions: 0,
    bonusQualifiesForSuper: false,
  }
}

function mortgage(
  overrides: Partial<MortgageInput> = {},
): MortgageInput {
  return {
    id: 'mortgage',
    name: 'Mortgage',
    type: 'mortgage',
    currentPrincipalBalance: 1_000,
    scheduledMonthlyRepaymentExcludingFees: 110,
    annualInterestRate: 0.12,
    annualFees: 120,
    repaymentType: 'principalAndInterest',
    minimumRingfencedOffsetBalance: 0,
    prioritiseOffsetDuringAccumulation: overrides.mortgageAtRetirement === 'pay_off',
    mortgageAtRetirement: 'continue_repayments',
    ...overrides,
    currentOffsetBalance: overrides.currentOffsetBalance ?? 0,
  }
}

function startingPerson(
  personId = 'person-a',
  accumulationSuperBalanceNominal = 0,
  overrides: Partial<RetirementStartingPersonState> = {},
): RetirementStartingPersonState {
  return {
    personId,
    accumulationSuperBalanceNominal,
    retirementPhaseSuperBalanceNominal: 0,
    retirementPhaseCommenced: false,
    ...overrides,
  }
}

function options(
  overrides: Partial<RetirementSimulationOptions> = {},
): RetirementSimulationOptions {
  const modelPerson = person()
  const inputs: FireInputs = {
    asOfDate: '2026-08-01',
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
      targetAge: 100,
      targetEndingBalanceReal: 0,
      retirementCashReserveMonths: 0,
      additionalWorkAfterFireMonths: 0,
    },
    people: [modelPerson],
    nonSuper: {
      balance: 0,
      ownershipShareByPerson: { [modelPerson.id]: 1 },
      futureAdditionsOwnershipShareByPerson: { [modelPerson.id]: 1 },
    },
    expenses: [],
    debts: [],
  }

  return {
    inputs,
    retirementStartDate: '2026-08-01',
    projectionEndDate: '2026-08-01',
    startingState: {
      nonSuperInvestmentsBalanceNominal: 0,
      people: [startingPerson()],
      debts: [],
    },
    ...overrides,
  }
}

describe('resolveRetiredNonSuperMonthlyReturn', () => {
  it.each(['tax', 'medicare'] as const)('reports a %s rule gap at the transaction date', (ruleKind) => {
    const rules = ruleRepositoryForTest({ [ruleKind]: [] })

    expect(() => resolveRetiredNonSuperMonthlyReturn(options().inputs, '2026-08-01', rules))
      .toThrow(expect.objectContaining({
        ruleKind,
        transactionDate: '2026-08-31',
        message: `No ${ruleKind} rule coverage for 2026-08-31`,
      }))
  })
})

describe('simulateRetirement cash flow and access', () => {
  it('reports projected and unsupported continuation for both tax and Medicare in working and retirement months', () => {
    const tax = residentIncomeTaxRules2026_27
    const medicare = medicareRules2026_27
    const rules = createProjectedRuleRepository(ruleRepositoryForTest({
      tax: [{
        value: {
          ...tax,
          lowIncomeTaxOffset: {
            ...tax.lowIncomeTaxOffset,
            metadata: { ...tax.lowIncomeTaxOffset.metadata, effectiveTo: '2026-07-31' },
            futurePolicy: 'statutory_indexation',
          },
        },
        metadata: tax.residentRates.metadata,
        futurePolicy: 'hold_nominal',
      }],
      medicare: [{
        value: {
          ...medicare,
          individualThreshold: {
            ...medicare.individualThreshold,
            metadata: { ...medicare.individualThreshold.metadata, effectiveTo: '2026-07-31' },
            futurePolicy: 'statutory_indexation',
          },
        },
        metadata: medicare.levyRate.metadata,
        futurePolicy: 'hold_nominal',
      }],
    }), 0.03)

    const retirementOptions = options({
      retirementStartDate: '2026-07-01', projectionEndDate: '2026-08-01', rules,
    })
    retirementOptions.inputs.asOfDate = '2026-07-01'
    const working = buildWorkingAccumulationPath({
      inputs: retirementOptions.inputs,
      projectionStartDate: retirementOptions.retirementStartDate,
      projectionEndDate: retirementOptions.projectionEndDate,
      rules,
    })
    const retirement = simulateRetirement(retirementOptions)
    for (const { months } of [working, retirement]) {
      const [july, august] = months
      for (const code of ['RULES_PROJECTED_BEYOND_KNOWN_HORIZON', 'UNSUPPORTED_RULE_INDEXATION']) {
        expect(july!.warnings.map((warning) => warning.code)).not.toContain(code)
        const messages = august!.warnings
          .filter((warning) => warning.code === code)
          .map(({ message }) => message)
        expect(messages).toHaveLength(2)
        expect(messages).toEqual(expect.arrayContaining([expect.stringMatching(/^tax /), expect.stringMatching(/^medicare /)]))
      }
    }
    for (const code of ['RULES_PROJECTED_BEYOND_KNOWN_HORIZON', 'UNSUPPORTED_RULE_INDEXATION']) {
      expect(retirement.warnings.filter((warning) => warning.code === code)).toHaveLength(2)
    }
  })

  it('carries DR state through retirement without initiating new recycling', () => {
    const modelOptions = options()
    const debt = mortgage({
      currentPrincipalBalance: 1_000,
      currentOffsetBalance: 100,
      minimumRingfencedOffsetBalance: 100,
      debtRecycling: {
        enabled: true,
        currentDeductibleDebt: 400,
        currentDebtRecycledInvestmentsBalance: 400,
        ownershipShareByPerson: { 'person-a': 1 },
      },
    })
    modelOptions.inputs.nonSuper = {
      balance: 2_000,
      ownershipShareByPerson: { 'person-a': 1 },
      futureAdditionsOwnershipShareByPerson: { 'person-a': 1 },
    }
    modelOptions.inputs.debts = [debt]
    const fireState = createFireNonSuperState(modelOptions.inputs)
    const debtState = createFireMortgageDebtCharacterState(debt)
    modelOptions.startingState = {
      nonSuperInvestmentsBalanceNominal: 2_000,
      nonSuperBalanceByPersonNominal: { 'person-a': 2_000 },
      fireNonSuperState: fireState,
      people: [startingPerson()],
      debts: [{
        debtId: 'mortgage',
        principalBalanceNominal: 1_000,
        debtCharacterState: debtState,
      }],
    }

    const month = simulateRetirement(modelOptions).months[0]!
    expect(month.closingFireNonSuperState.debtRecycled.balanceByPersonNominal['person-a']).toBeLessThanOrEqual(400)
    expect(month.debts[0]!.closingDebtCharacterState.deductibleDebtNominal).toBeLessThan(400)
    expect(month.debts[0]!.closingDebtCharacterState.privateDebtNominal).toBeLessThan(600)
    expect(month.debts[0]!.closingDebtCharacterState.privateDebtNominal +
      month.debts[0]!.closingDebtCharacterState.deductibleDebtNominal).toBe(
      month.debts[0]!.closingPrincipalBalanceNominal,
    )
  })

  it.each([300_000, 375_000])('reclassifies opening debt at the tax sale before amortising and funding spending (configured principal: %s)', (configuredPrincipal) => {
    const modelOptions = options({ nonSuperTaxation: 'person_progressive_ytd' })
    const owner = 'person-a'
    const debt = mortgage({
      currentPrincipalBalance: configuredPrincipal,
      currentOffsetBalance: 150_000,
      minimumRingfencedOffsetBalance: 150_000,
      scheduledMonthlyRepaymentExcludingFees: 2_000,
      annualInterestRate: 0.06,
      annualFees: 0,
      debtRecycling: {
        enabled: true,
        currentDeductibleDebt: configuredPrincipal * 2 / 3,
        currentDebtRecycledInvestmentsBalance: 1_500_000,
        ownershipShareByPerson: { [owner]: 1 },
      },
    })
    modelOptions.inputs.assumptions.nonSuperNominalReturnAfterFeesBeforeTax = 0.12
    modelOptions.inputs.assumptions.incomeReturnShare = 1
    modelOptions.inputs.debts = [debt]
    modelOptions.inputs.nonSuper.balance = 3_000_000
    modelOptions.startingState.nonSuperInvestmentsBalanceNominal = 3_000_000
    modelOptions.startingState.debts = [{ debtId: debt.id, principalBalanceNominal: 300_000 }]

    const month = simulateRetirement(modelOptions).months[0]!
    const row = month.debts[0]!
    const opening = row.openingDebtCharacterState
    const ownerOpeningAssets = month.returnBearingOpeningNonSuperBalanceByPersonNominal[owner]!
    const ownerAssetsAtTaxSale = ownerOpeningAssets + month.nonSuperInvestmentReturnByPersonNominal[owner]!
    const recycledShare = month.openingFireNonSuperState.debtRecycled.balanceByPersonNominal[owner]! /
      ownerOpeningAssets
    const recycledAssetsAtTaxSale = ownerAssetsAtTaxSale * recycledShare
    const taxSale = -month.progressiveTaxApplicationByPerson[owner]!.ownerNonSuperBalanceChangeNominal
    const recycledTaxSale = taxSale * recycledShare
    expect(recycledTaxSale).toBeGreaterThan(0)
    const expectedTaxReclassification = opening.linkedDeductiblePrincipalByPersonNominal[owner]! *
      (recycledTaxSale / recycledAssetsAtTaxSale)

    const spendingSale = month.grossPortfolioWithdrawalsNominal
    expect(spendingSale).toBe(2_000)
    const spendingSaleFraction = spendingSale * recycledShare /
      (recycledAssetsAtTaxSale - recycledTaxSale)
    const closing = row.closingDebtCharacterState
    const deductibleAfterRepayment = closing.deductibleDebtNominal / (1 - spendingSaleFraction)
    // Reverse the baseline reduction and the $250 deductible offset saving to
    // measure the actual reclassification at settlement separately from spending.
    const baselinePrincipal = row.repaymentExcludingFeesNominal - row.openingPrincipalBalanceNominal * 0.005
    const actualTaxReclassification = opening.deductibleDebtNominal -
      (deductibleAfterRepayment + 250) / (1 - baselinePrincipal / row.openingPrincipalBalanceNominal)
    expect(actualTaxReclassification).toBeCloseTo(expectedTaxReclassification, 9)

    const repayment = calculateDebtMortgageMonth(debt, {
      privateDebt: opening.privateDebtNominal,
      deductibleDebt: opening.deductibleDebtNominal,
      offset: month.ringfencedOffsetEmergencyCashNominal,
    }, {
      offsetAllocation: 'private_then_deductible',
      offsetPrincipalAcceleration: 'matched_character',
      debtStateBeforeRepayment: {
        privateDebt: opening.privateDebtNominal + expectedTaxReclassification,
        deductibleDebt: opening.deductibleDebtNominal - expectedTaxReclassification,
      },
    })
    const spendingReclassification = repayment.closingDebtState.deductibleDebt * spendingSaleFraction
    expect(row.deductibleInterestNominal).toBe(750)
    expect(month.progressiveInvestmentTax!.byPerson[owner]!.deductibleInterestYtd).toBe(750)
    expect(closing.privateDebtNominal).toBeCloseTo(repayment.closingDebtState.privateDebt + spendingReclassification, 9)
    expect(closing.deductibleDebtNominal).toBeCloseTo(repayment.closingDebtState.deductibleDebt - spendingReclassification, 9)
    expect(closing.linkedDeductiblePrincipalByPersonNominal[owner]).toBeCloseTo(closing.deductibleDebtNominal, 9)
  })

  it.each([4_000, 10_000])('uses continuing mortgage linkage for the opening reserve carve (portfolio linkage: %s)', (portfolioLinkedPrincipal) => {
    const modelOptions = options({
      nonSuperTaxation: 'person_progressive_ytd',
      requireFullRetirementCashReserve: true,
    })
    const owner = 'person-a'
    const debt = mortgage({
      currentPrincipalBalance: 20_000,
      scheduledMonthlyRepaymentExcludingFees: 100,
      annualInterestRate: 0,
      annualFees: 0,
      debtRecycling: {
        enabled: true,
        currentDeductibleDebt: 10_000,
        currentDebtRecycledInvestmentsBalance: 40_000,
        ownershipShareByPerson: { [owner]: 1 },
      },
    })
    modelOptions.inputs.debts = [debt]
    modelOptions.inputs.nonSuper.balance = 40_000
    modelOptions.inputs.expenses = [{ id: 'living', name: 'Living', annualAmount: 60_000 }]
    modelOptions.inputs.assumptions.retirementCashReserveMonths = 2
    const fireState = createFireNonSuperState(modelOptions.inputs)
    fireState.linkedDeductiblePrincipalNominal = portfolioLinkedPrincipal
    fireState.linkedDeductiblePrincipalByPersonNominal[owner] = portfolioLinkedPrincipal
    modelOptions.startingState.nonSuperInvestmentsBalanceNominal = 40_000
    modelOptions.startingState.fireNonSuperState = fireState
    modelOptions.startingState.debts = [{
      debtId: debt.id,
      principalBalanceNominal: debt.currentPrincipalBalance,
      debtCharacterState: createFireMortgageDebtCharacterState(debt),
    }]

    const month = simulateRetirement(modelOptions).months[0]!
    const opening = month.debts[0]!.openingDebtCharacterState
    expect(month.openingRetirementCashReserveNominal).toBe(10_000)
    expect(month.returnBearingOpeningNonSuperBalanceByPersonNominal[owner]).toBe(30_000)
    // The reserve sells $10,000 of the $40,000 recycled pool, moving
    // $10,000 × ($10,000 / $40,000) = $2,500 of deductible principal to private.
    expect(opening.privateDebtNominal - 10_000).toBe(2_500)
    expect(10_000 - opening.deductibleDebtNominal).toBe(2_500)
  })

  it.each([false, true])('clears the paid-off mortgage before payoff and reserve sales (continuing mortgage: %s)', (hasContinuingMortgage) => {
    const modelOptions = options({
      nonSuperTaxation: 'person_progressive_ytd',
      requireFullRetirementCashReserve: true,
    })
    const owner = 'person-a'
    const paidOff = mortgage({
      id: 'paid-off',
      currentPrincipalBalance: 100_000,
      mortgageAtRetirement: 'pay_off',
      prioritiseOffsetDuringAccumulation: false,
      debtRecycling: {
        enabled: true,
        currentDeductibleDebt: 40_000,
        currentDebtRecycledInvestmentsBalance: 120_000,
        ownershipShareByPerson: { [owner]: 1 },
      },
    })
    const continuing = mortgage({
      id: 'continuing',
      currentPrincipalBalance: 200_000,
      scheduledMonthlyRepaymentExcludingFees: 1_500,
      annualInterestRate: 0.06,
      annualFees: 0,
      debtRecycling: {
        enabled: true,
        currentDeductibleDebt: 80_000,
        currentDebtRecycledInvestmentsBalance: 80_000,
        ownershipShareByPerson: { [owner]: 1 },
      },
    })
    modelOptions.inputs.debts = hasContinuingMortgage ? [paidOff, continuing] : [paidOff]
    modelOptions.inputs.nonSuper.balance = 300_000
    modelOptions.inputs.expenses = [{ id: 'living', name: 'Living', annualAmount: 120_000 }]
    modelOptions.inputs.assumptions.retirementCashReserveMonths = 2
    modelOptions.startingState.nonSuperInvestmentsBalanceNominal = 300_000
    modelOptions.startingState.debts = modelOptions.inputs.debts.map((debt) => ({
      debtId: debt.id,
      principalBalanceNominal: debt.currentPrincipalBalance,
    }))

    const month = simulateRetirement(modelOptions).months[0]!
    const paidOffRow = month.debts[0]!
    const openingAssets = month.openingNonSuperBalanceNominal
    const payoffSale = month.openingMortgagePayoffFundedNominal
    const reserveSale = month.openingRetirementCashReserveNominal
    expect(payoffSale).toBe(100_000)
    expect(reserveSale).toBe(20_000)
    const openingRecycled = month.openingFireNonSuperState.debtRecycled.balanceByPersonNominal[owner]!
    const recycledPayoffSale = openingRecycled * payoffSale / openingAssets
    const recycledAfterPayoff = openingRecycled - recycledPayoffSale
    const recycledReserveSale = recycledAfterPayoff * reserveSale / (openingAssets - payoffSale)
    expect(recycledPayoffSale).toBeGreaterThan(0)
    expect(recycledReserveSale).toBeGreaterThan(0)

    expect(paidOffRow.openingDebtCharacterState).toEqual({
      privateDebtNominal: 60_000,
      deductibleDebtNominal: 40_000,
      linkedDeductiblePrincipalNominal: 40_000,
      linkedDeductiblePrincipalByPersonNominal: { [owner]: 40_000 },
    })
    expect(paidOffRow.closingDebtCharacterState).toEqual({
      privateDebtNominal: 0,
      deductibleDebtNominal: 0,
      linkedDeductiblePrincipalNominal: 0,
      linkedDeductiblePrincipalByPersonNominal: { [owner]: 0 },
    })
    const continuingRow = month.debts[1]
    if (continuingRow) {
      const payoffReclassification = 80_000 * recycledPayoffSale / openingRecycled
      const reserveReclassification = (80_000 - payoffReclassification) * recycledReserveSale / recycledAfterPayoff
      const reclassified = payoffReclassification + reserveReclassification
      const opening = continuingRow.openingDebtCharacterState
      expect(opening.privateDebtNominal - 120_000).toBeCloseTo(reclassified, 9)
      expect(80_000 - opening.deductibleDebtNominal).toBeCloseTo(reclassified, 9)
      expect(opening.linkedDeductiblePrincipalByPersonNominal[owner]).toBeCloseTo(80_000 - reclassified, 9)
    }
    expect(month.closingFireNonSuperState.linkedDeductiblePrincipalByPersonNominal[owner])
      .toBe(continuingRow?.closingDebtCharacterState.linkedDeductiblePrincipalNominal ?? 0)
  })

  it('resolves the dated non-super tax context in each production retirement month', () => {
    const modelOptions = options()
    modelOptions.projectionEndDate = '2026-09-01'
    modelOptions.inputs.assumptions.nonSuperNominalReturnAfterFeesBeforeTax = 0.08
    modelOptions.inputs.assumptions.incomeReturnShare = 1
    modelOptions.startingState.nonSuperInvestmentsBalanceNominal = 1_000
    modelOptions.rules = {
      ...australianRuleRepository,
      resolveTax(date) {
        const resolved = australianRuleRepository.resolveTax(date)
        if (resolved.status === 'missing') return resolved
        return {
          ...resolved,
          value: {
            ...resolved.value,
            residentRates: {
              ...resolved.value.residentRates,
              value: resolved.value.residentRates.value.map((bracket, index) =>
                index === 0 ? { ...bracket, marginalRate: date < '2026-09-01' ? 0 : 0.5 } : bracket,
              ),
            },
          },
        }
      },
    }
    const result = simulateRetirement(modelOptions)
    const firstRate = 1.08 ** (1 / 12) - 1
    const secondRate = 1.04 ** (1 / 12) - 1
    expect(result.months[0]!.closingNonSuperBalanceNominal).toBeCloseTo(1_000 * (1 + firstRate), 12)
    expect(result.months[1]!.closingNonSuperBalanceNominal).toBeCloseTo(1_000 * (1 + firstRate) * (1 + secondRate), 12)
  })

  it('matches a hand-calculated three-month non-super-funded scenario', () => {
    const modelOptions = options()
    modelOptions.projectionEndDate = '2026-10-01'
    modelOptions.inputs.expenses = [
      { id: 'living', name: 'Living', annualAmount: 1_200 },
    ]
    modelOptions.startingState.nonSuperInvestmentsBalanceNominal = 500

    const result = simulateRetirement(modelOptions)

    // With zero returns and no income, each end-of-month expense withdraws $100.
    expect(result.months.map((month) => month.closingNonSuperBalanceNominal)).toEqual([
      400, 300, 200,
    ])
    expect(result.months.map((month) => month.livingExpensesNominal)).toEqual([
      100, 100, 100,
    ])
    expect(result.allRequiredCashFlowsFunded).toBe(true)
    expect(result.endingInvestableAssetsNominal).toBe(200)
  })

  it('uses excess offset before accessible assets and preserves emergency cash', () => {
    const modelOptions = options()
    modelOptions.inputs.debts = [mortgage({ mortgageAtRetirement: 'pay_off', minimumRingfencedOffsetBalance: 100 })]
    modelOptions.startingState.debts = [{ debtId: 'mortgage', principalBalanceNominal: 1_000, mortgageExcessOffsetNominal: 600 }]
    modelOptions.startingState.nonSuperInvestmentsBalanceNominal = 400
    const month = simulateRetirement(modelOptions).months[0]!
    expect(month.openingMortgagePayoffRequiredNominal).toBe(400)
    expect(month.openingMortgagePayoffFundedNominal).toBe(400)
    expect(month.closingNonSuperBalanceNominal).toBe(0)
    expect(month.ringfencedOffsetEmergencyCashNominal).toBe(100)
    expect(month.mortgageExcessOffsetNominal).toBe(0)
    expect(month.debts[0]!.closingPrincipalBalanceNominal).toBe(0)
  })

  it('keeps super inaccessible before its person-specific access date', () => {
    const modelOptions = options()
    modelOptions.inputs.expenses = [
      { id: 'living', name: 'Living', annualAmount: 1_200 },
    ]
    modelOptions.startingState.nonSuperInvestmentsBalanceNominal = 50
    modelOptions.startingState.people = [startingPerson('person-a', 1_000)]

    const result = simulateRetirement(modelOptions)
    const month = result.months[0]!

    expect(month.people[0]!.superAccessibleForEndOfMonth).toBe(false)
    expect(month.amountFundedByWithdrawalsNominal).toBe(50)
    expect(month.unfundedCashFlowNominal).toBe(50)
    expect(month.people[0]!.closingAccumulationSuperBalanceNominal).toBe(1_000)
  })

  it('uses super for end-of-month costs when access begins in a later month', () => {
    const modelOptions = options()
    modelOptions.projectionEndDate = '2026-09-01'
    modelOptions.inputs.expenses = [
      { id: 'living', name: 'Living', annualAmount: 1_200 },
    ]
    modelOptions.startingState.nonSuperInvestmentsBalanceNominal = 100
    modelOptions.startingState.people = [startingPerson('person-a', 1_000)]

    const result = simulateRetirement(modelOptions)

    expect(result.months[0]!.people[0]!.superAccessibleForEndOfMonth).toBe(false)
    expect(result.months[1]!.people[0]!.retirementPhaseCommencedThisMonth).toBe(true)
    expect(result.months[1]!.withdrawals).toEqual([
      {
        accountType: 'retirement_phase_super',
        personId: 'person-a',
        amount: 100,
      },
    ])
  })

  it('handles staggered access and lets only the accessible partner fund household costs', () => {
    const modelOptions = options()
    modelOptions.inputs.household.relationshipStatus = 'couple'
    modelOptions.inputs.people = [
      person('older', '1965-01-01'),
      person('younger', '1966-11-15'),
    ]
    modelOptions.inputs.nonSuper.ownershipShareByPerson = { older: 0.5, younger: 0.5 }
    modelOptions.inputs.nonSuper.futureAdditionsOwnershipShareByPerson = { older: 0.5, younger: 0.5 }
    modelOptions.inputs.expenses = [
      { id: 'living', name: 'Living', annualAmount: 1_200 },
    ]
    modelOptions.startingState.people = [
      startingPerson('older', 250),
      startingPerson('younger', 10_000),
    ]

    const result = simulateRetirement(modelOptions)
    const month = result.months[0]!

    expect(month.people.map((state) => state.superAccessibleForEndOfMonth)).toEqual([
      true, false,
    ])
    expect(month.withdrawals).toEqual([
      {
        accountType: 'retirement_phase_super',
        personId: 'older',
        amount: 100,
      },
    ])
    expect(month.people[1]!.closingAccumulationSuperBalanceNominal).toBe(10_000)
  })

  it('carries owner balances through retirement and withdraws non-super pro-rata', () => {
    const modelOptions = options()
    modelOptions.inputs.household.relationshipStatus = 'couple'
    modelOptions.inputs.people = [person('older'), person('younger')]
    modelOptions.inputs.nonSuper.ownershipShareByPerson = { older: 0.5, younger: 0.5 }
    modelOptions.inputs.nonSuper.futureAdditionsOwnershipShareByPerson = { older: 0.5, younger: 0.5 }
    modelOptions.inputs.expenses = [{ id: 'living', name: 'Living', annualAmount: 1_200 }]
    modelOptions.startingState = {
      nonSuperInvestmentsBalanceNominal: 1_000,
      nonSuperBalanceByPersonNominal: { older: 600, younger: 400 },
      people: [startingPerson('older'), startingPerson('younger')],
      debts: [],
    }

    const month = simulateRetirement(modelOptions).months[0]!

    expect(month.openingNonSuperBalanceByPersonNominal).toEqual({ older: 600, younger: 400 })
    expect(month.closingNonSuperBalanceByPersonNominal).toEqual({ older: 540, younger: 360 })
    expect(Object.values(month.closingNonSuperBalanceByPersonNominal).reduce((sum, value) => sum + value, 0)).toBe(
      month.closingNonSuperBalanceNominal,
    )
  })

  it('keeps transfer-balance-cap excess in accessible accumulation phase', () => {
    const modelOptions = options()
    modelOptions.inputs.people = [person('person-a', '1965-01-01')]
    modelOptions.startingState.people = [startingPerson('person-a', 2_500_000)]

    const month = simulateRetirement(modelOptions).months[0]!

    expect(month.people[0]).toMatchObject({
      retirementPhaseCommencedThisMonth: true,
      closingRetirementPhaseSuperBalanceNominal: 2_100_000,
      closingAccumulationSuperBalanceNominal: 400_000,
    })
  })

  it('applies investment return before an end-of-month withdrawal', () => {
    const modelOptions = options()
    modelOptions.inputs.assumptions.nonSuperNominalReturnAfterFeesBeforeTax = 0.12
    modelOptions.inputs.assumptions.incomeReturnShare = 1
    modelOptions.inputs.expenses = [
      { id: 'living', name: 'Living', annualAmount: 1_200 },
    ]
    modelOptions.startingState.nonSuperInvestmentsBalanceNominal = 100

    const month = simulateRetirement(modelOptions).months[0]!

    // $100 earns the independently calculated effective monthly return of
    // $0.9488792934583046 before the $100 month-end expense is withdrawn.
    expect(month.nonSuperInvestmentReturnNominal).toBeCloseTo(
      0.9488792934583046,
      14,
    )
    expect(month.closingNonSuperBalanceNominal).toBeCloseTo(
      0.9488792934583046,
      14,
    )
  })

  it('does not give a mid-month newly accessible balance a retrospective retirement-phase return', () => {
    const modelOptions = options()
    modelOptions.inputs.assumptions.superNominalReturnAfterFeesBeforeTax =
      0.24
    modelOptions.inputs.assumptions.incomeReturnShare = 1
    modelOptions.inputs.people = [person('person-a', '1966-08-17')]
    modelOptions.startingState.people = [startingPerson('person-a', 1_200)]

    const month = simulateRetirement(modelOptions).months[0]!

    expect(month.people[0]).toMatchObject({
      superAccessibleAtOpening: false,
      superAccessibleForEndOfMonth: true,
      retirementPhaseCommencedThisMonth: true,
      retirementPhaseReturnNominal: 0,
      closingAccumulationSuperBalanceNominal: 0,
    })
    // The full month uses the 20.4% effective accumulation return after the
    // fund's 15% tax on the 24% all-income return.
    expect(
      month.people[0]!.closingRetirementPhaseSuperBalanceNominal,
    ).toBeCloseTo(1_200 * 1.204 ** (1 / 12), 10)
  })
})

describe('simulateRetirement mortgages', () => {
  it('continues normal mortgage amortisation and funds its cash outflow', () => {
    const modelOptions = options()
    modelOptions.inputs.debts = [mortgage()]
    modelOptions.startingState.debts = [
      { debtId: 'mortgage', principalBalanceNominal: 1_000 },
    ]
    modelOptions.startingState.nonSuperInvestmentsBalanceNominal = 500

    const month = simulateRetirement(modelOptions).months[0]!

    expect(month.debts[0]).toMatchObject({
      interestNominal: 10,
      repaymentExcludingFeesNominal: 110,
      feesNominal: 10,
      closingPrincipalBalanceNominal: 900,
    })
    expect(month.closingNonSuperBalanceNominal).toBe(380)
  })

  it('releases excess offset to the future owner before each withdrawal', () => {
    const modelOptions = options({ projectionEndDate: '2027-07-01' })
    modelOptions.inputs.household.relationshipStatus = 'couple'
    modelOptions.inputs.people = [person('a'), person('b')]
    modelOptions.inputs.nonSuper = {
      balance: 10_000,
      ownershipShareByPerson: { a: 1, b: 0 },
      futureAdditionsOwnershipShareByPerson: { a: 0, b: 1 },
    }
    modelOptions.inputs.debts = [mortgage({
      currentPrincipalBalance: 10_000,
      scheduledMonthlyRepaymentExcludingFees: 1_000,
      annualInterestRate: 0.06,
      annualFees: 0,
      currentOffsetBalance: 10_000,
      minimumRingfencedOffsetBalance: 5_000,
      prioritiseOffsetDuringAccumulation: true,
    })]
    modelOptions.startingState = {
      nonSuperInvestmentsBalanceNominal: 10_000,
      people: [startingPerson('a'), startingPerson('b')],
      debts: [{ debtId: 'mortgage', principalBalanceNominal: 10_000, mortgageExcessOffsetNominal: 5_000 }],
    }

    const { months } = simulateRetirement(modelOptions)

    expect(months.map((month) => month.releasedExcessOffsetNominal)).toEqual([
      1_000, 1_000, 1_000, 1_000, 1_000, 0, 0, 0, 0, 0, 0, 0,
    ])
    expect(months.map((month) => month.mortgageExcessOffsetNominal)).toEqual([
      4_000, 3_000, 2_000, 1_000, 0, 0, 0, 0, 0, 0, 0, 0,
    ])
    expect(months.map((month) => month.debts[0]!.openingMortgageExcessOffsetNominal)).toEqual([
      5_000, 4_000, 3_000, 2_000, 1_000, 0, 0, 0, 0, 0, 0, 0,
    ])
    expect(months.map((month) => month.debts[0]!.closingPrincipalBalanceNominal)).toEqual([
      9_000, 8_000, 7_000, 6_000, 5_000, 4_000, 3_000, 2_000, 1_000, 0, 0, 0,
    ])
    expect(months.reduce((sum, month) => sum + month.releasedExcessOffsetNominal, 0)).toBe(5_000)
    expect(months.reduce((sum, month) => sum + month.mortgageCashOutflowNominal, 0)).toBe(10_000)
    for (const month of months) {
      expect(month.debts[0]!.interestNominal).toBe(0)
      expect(month.ringfencedOffsetEmergencyCashNominal).toBe(5_000)
    }

    for (const month of months.slice(0, 5)) {
      const opening = month.openingFireNonSuperState.ordinary.balanceByPersonNominal
      const closing = month.closingFireNonSuperState.ordinary.balanceByPersonNominal
      // The $1,000 mortgage withdrawal is pro rata after b alone receives $1,000.
      const aBeforeWithdrawal = opening.a!
      const bBeforeWithdrawal = opening.b! + 1_000
      const fractionRemaining = 1 - 1_000 / (aBeforeWithdrawal + bBeforeWithdrawal)
      expect(month.amountFundedByWithdrawalsNominal).toBe(1_000)
      expect(closing.a).toBeCloseTo(aBeforeWithdrawal * fractionRemaining, 9)
      expect(closing.b).toBeCloseTo(bBeforeWithdrawal * fractionRemaining, 9)
    }
  })

  it('reports an unfunded full-principal payoff before super access', () => {
    const modelOptions = options()
    modelOptions.inputs.debts = [
      mortgage({
        mortgageAtRetirement: 'pay_off',
        minimumRingfencedOffsetBalance: 100,
      }),
    ]
    modelOptions.startingState.debts = [
      { debtId: 'mortgage', principalBalanceNominal: 1_000 },
    ]
    modelOptions.startingState.nonSuperInvestmentsBalanceNominal = 600
    modelOptions.startingState.people = [startingPerson('person-a', 2_000)]

    const result = simulateRetirement(modelOptions)
    const month = result.months[0]!

    expect(month.openingMortgagePayoffRequiredNominal).toBe(1_000)
    expect(month.openingMortgagePayoffFundedNominal).toBe(600)
    expect(month.openingMortgagePayoffUnfundedNominal).toBe(400)
    expect(month.ringfencedOffsetEmergencyCashNominal).toBe(100)
    expect(result.firstUnfundedMonth).toBe('2026-08-01')
  })

  it('applies an opening payoff before that month investment return', () => {
    const modelOptions = options()
    modelOptions.inputs.assumptions.nonSuperNominalReturnAfterFeesBeforeTax = 0.12
    modelOptions.inputs.assumptions.incomeReturnShare = 1
    modelOptions.inputs.debts = [mortgage({ mortgageAtRetirement: 'pay_off' })]
    modelOptions.startingState.debts = [
      { debtId: 'mortgage', principalBalanceNominal: 1_000 },
    ]
    modelOptions.startingState.nonSuperInvestmentsBalanceNominal = 1_100

    const month = simulateRetirement(modelOptions).months[0]!

    expect(month.openingMortgagePayoffFundedNominal).toBe(1_000)
    // Only the $100 remaining after payoff earns the monthly return.
    expect(month.nonSuperInvestmentReturnNominal).toBeCloseTo(
      0.9488792934583046,
      14,
    )
    expect(month.closingNonSuperBalanceNominal).toBeCloseTo(
      100.9488792934583,
      12,
    )
  })

  it('reports non-super tax drag on the post-payoff return-bearing balance', () => {
    const modelOptions = options()
    modelOptions.inputs.assumptions.inflation = 0.025
    modelOptions.inputs.assumptions.nonSuperNominalReturnAfterFeesBeforeTax = 0.08
    modelOptions.inputs.assumptions.incomeReturnShare = 0.25
    modelOptions.inputs.assumptions.frankingCreditRate = 0.2
    modelOptions.inputs.debts = [mortgage({
      currentPrincipalBalance: 500,
      mortgageAtRetirement: 'pay_off',
    })]
    modelOptions.startingState.debts = [
      { debtId: 'mortgage', principalBalanceNominal: 500 },
    ]
    modelOptions.startingState.nonSuperInvestmentsBalanceNominal = 1_000

    const month = simulateRetirement(modelOptions).months[0]!
    const returnBearingBalance = 500
    const annualIncomeTaxDragRate = -0.004
    const annualCgtDragRate = (0.06 - 0.025) * 0.3
    const annualEffectiveReturn = 0.08 - annualIncomeTaxDragRate - annualCgtDragRate
    const monthlyEffectiveReturn = (1 + annualEffectiveReturn) ** (1 / 12) - 1
    const monthlyComponentScale = monthlyEffectiveReturn / annualEffectiveReturn

    expect(month.openingNonSuperBalanceNominal).toBe(1_000)
    expect(month.openingMortgagePayoffFundedNominal).toBe(500)
    expect(month.nonSuperInvestmentReturnNominal).toBeCloseTo(
      returnBearingBalance * monthlyEffectiveReturn,
      12,
    )
    expect(month.nonSuperInvestmentTaxDragNominal).toBeCloseTo(
      returnBearingBalance * annualIncomeTaxDragRate * monthlyComponentScale,
      12,
    )
    expect(month.estimatedFutureCgtDragNominal).toBeCloseTo(
      returnBearingBalance * annualCgtDragRate * monthlyComponentScale,
      12,
    )
  })

  it('allows super accessible at retirement opening to fund payoff', () => {
    const modelOptions = options()
    modelOptions.inputs.people = [person('person-a', '1965-01-01')]
    modelOptions.inputs.debts = [mortgage({ mortgageAtRetirement: 'pay_off' })]
    modelOptions.startingState.people = [startingPerson('person-a', 1_200)]
    modelOptions.startingState.debts = [
      { debtId: 'mortgage', principalBalanceNominal: 1_000 },
    ]

    const month = simulateRetirement(modelOptions).months[0]!

    expect(month.openingMortgagePayoffFundedNominal).toBe(1_000)
    expect(month.openingMortgagePayoffUnfundedNominal).toBe(0)
    expect(month.people[0]!.closingRetirementPhaseSuperBalanceNominal).toBe(200)
    expect(month.debts[0]).toMatchObject({
      interestNominal: 0,
      repaymentExcludingFeesNominal: 0,
      feesNominal: 0,
      closingPrincipalBalanceNominal: 0,
    })
  })

  it('does not use super that becomes accessible later in retirement month for opening payoff', () => {
    const modelOptions = options()
    modelOptions.inputs.people = [person('person-a', '1966-08-17')]
    modelOptions.inputs.debts = [mortgage({ mortgageAtRetirement: 'pay_off' })]
    modelOptions.startingState.people = [startingPerson('person-a', 1_200)]
    modelOptions.startingState.debts = [
      { debtId: 'mortgage', principalBalanceNominal: 1_000 },
    ]

    const month = simulateRetirement(modelOptions).months[0]!

    expect(month.people[0]!.superAccessibleAtOpening).toBe(false)
    expect(month.people[0]!.superAccessibleForEndOfMonth).toBe(true)
    expect(month.openingMortgagePayoffFundedNominal).toBe(0)
    expect(month.openingMortgagePayoffUnfundedNominal).toBe(1_000)
  })

  it('allows same-month newly accessible super to fund end-of-month expenses but not opening payoff', () => {
    const modelOptions = options()
    modelOptions.inputs.people = [person('person-a', '1966-08-17')]
    modelOptions.inputs.debts = [mortgage({ mortgageAtRetirement: 'pay_off' })]
    modelOptions.inputs.expenses = [
      { id: 'living', name: 'Living', annualAmount: 1_200 },
    ]
    modelOptions.startingState.people = [startingPerson('person-a', 1_200)]
    modelOptions.startingState.debts = [
      { debtId: 'mortgage', principalBalanceNominal: 1_000 },
    ]

    const month = simulateRetirement(modelOptions).months[0]!

    expect(month.openingMortgagePayoffFundedNominal).toBe(0)
    expect(month.openingMortgagePayoffUnfundedNominal).toBe(1_000)
    expect(month.withdrawals).toEqual([
      {
        accountType: 'retirement_phase_super',
        personId: 'person-a',
        amount: 100,
      },
    ])
  })

  it('generates no payments or fees after a continued mortgage is repaid', () => {
    const modelOptions = options()
    modelOptions.projectionEndDate = '2026-09-01'
    modelOptions.inputs.debts = [
      mortgage({
        currentPrincipalBalance: 50,
        scheduledMonthlyRepaymentExcludingFees: 110,
      }),
    ]
    modelOptions.startingState.debts = [
      { debtId: 'mortgage', principalBalanceNominal: 50 },
    ]
    modelOptions.startingState.nonSuperInvestmentsBalanceNominal = 100

    const result = simulateRetirement(modelOptions)

    expect(result.months[0]!.mortgageCashOutflowNominal).toBe(60.5)
    expect(result.months[1]!.debts[0]).toMatchObject({
      interestNominal: 0,
      repaymentExcludingFeesNominal: 0,
      feesNominal: 0,
    })
  })

  it('accrues mortgage interest on opening principal before scheduled repayment', () => {
    const modelOptions = options()
    modelOptions.projectionEndDate = '2026-09-01'
    modelOptions.inputs.debts = [mortgage({ annualFees: 0 })]
    modelOptions.startingState.debts = [
      { debtId: 'mortgage', principalBalanceNominal: 1_000 },
    ]
    modelOptions.startingState.nonSuperInvestmentsBalanceNominal = 500

    const result = simulateRetirement(modelOptions)

    expect(result.months[0]!.debts[0]).toMatchObject({
      openingPrincipalBalanceNominal: 1_000,
      interestNominal: 10,
      closingPrincipalBalanceNominal: 900,
    })
    expect(result.months[1]!.debts[0]).toMatchObject({
      openingPrincipalBalanceNominal: 900,
      interestNominal: 9,
      closingPrincipalBalanceNominal: 799,
    })
  })
})

describe('simulateRetirement pension and feasibility', () => {
  it('invests retirement cash surplus in the future owner’s ordinary pool', () => {
    const modelOptions = options()
    modelOptions.inputs.household.relationshipStatus = 'couple'
    modelOptions.inputs.household.assumeAgePensionResidenceEligible = true
    modelOptions.inputs.people = [person('a', '1950-01-01'), person('b', '1950-01-01')]
    modelOptions.inputs.nonSuper = {
      balance: 100_000,
      ownershipShareByPerson: { a: 1, b: 0 },
      futureAdditionsOwnershipShareByPerson: { a: 0, b: 1 },
    }
    modelOptions.startingState = {
      nonSuperInvestmentsBalanceNominal: 100_000,
      people: [startingPerson('a'), startingPerson('b')],
      debts: [],
    }

    const month = simulateRetirement(modelOptions).months[0]!
    const surplus = month.endOfMonthCashSurplusBeforeWithdrawalsNominal

    expect(surplus).toBeGreaterThan(0)
    expect(month.openingNonSuperBalanceByPersonNominal).toEqual({ a: 100_000, b: 0 })
    expect(month.closingNonSuperBalanceByPersonNominal).toEqual({ a: 100_000, b: surplus })
    expect(month.closingFireNonSuperState.ordinary.balanceByPersonNominal).toEqual({ a: 100_000, b: surplus })
  })

  it('warns about pension rate indexation starting with the first projected payment', () => {
    const modelOptions = options({
      retirementStartDate: '2026-10-01',
      projectionEndDate: '2027-03-01',
      rules: createProjectedAustralianRuleRepository(0.03),
    })
    modelOptions.inputs.household.assumeAgePensionResidenceEligible = true
    modelOptions.inputs.assumptions.inflation = 0.03
    modelOptions.inputs.people = [person('person-a', '1950-01-01')]

    const { months } = simulateRetirement(modelOptions)
    expect(months.map(({ transactionDate }) => transactionDate)).toEqual([
      '2026-10-31', '2026-11-30', '2026-12-31', '2027-01-31', '2027-02-28', '2027-03-31',
    ])
    for (const month of months) {
      const projectedRate = month.transactionDate === '2027-03-31'
      const codes = month.warnings.map(({ code }) => code)
      expect(month.agePensionIncomeNominal).toBeGreaterThan(0)
      expect(codes).toContain('AGE_PENSION_TAX_APPROXIMATED')
      expect(codes.includes('AGE_PENSION_RATE_INDEXATION_APPROXIMATED')).toBe(projectedRate)
      expect(codes.includes('RULES_PROJECTED_BEYOND_KNOWN_HORIZON')).toBe(projectedRate)
    }
  })

  it('omits the rate warning when the projected maximum rate yields no pension', () => {
    const modelOptions = options({
      retirementStartDate: '2027-03-01',
      projectionEndDate: '2027-03-01',
      rules: createProjectedAustralianRuleRepository(0.03),
      assessableIncomePerFortnightExcludingDeemingNominal: 3_000,
    })
    modelOptions.inputs.household.assumeAgePensionResidenceEligible = true
    modelOptions.inputs.assumptions.inflation = 0.03
    modelOptions.inputs.people = [person('person-a', '1950-01-01')]

    const { months } = simulateRetirement(modelOptions)
    const month = months[0]!
    const codes = month.warnings.map(({ code }) => code)
    expect(month.agePensionIncomeNominal).toBe(0)
    expect(codes).toContain('RULES_PROJECTED_BEYOND_KNOWN_HORIZON')
    expect(codes).not.toContain('AGE_PENSION_RATE_INDEXATION_APPROXIMATED')
  })

  it('starts Age Pension in the month age eligibility is reached', () => {
    const modelOptions = options()
    modelOptions.projectionEndDate = '2026-09-01'
    modelOptions.inputs.household.assumeAgePensionResidenceEligible = true
    modelOptions.inputs.people = [person('person-a', '1959-09-15')]
    modelOptions.startingState.people = [
      startingPerson('person-a', 0, { retirementPhaseCommenced: true }),
    ]

    const result = simulateRetirement(modelOptions)

    expect(result.months[0]!.agePensionIncomeNominal).toBe(0)
    expect(result.months[1]!.agePensionIncomeNominal).toBeCloseTo(1_237.70 * 26 / 12, 10)
    expect(result.warnings.map(({ code }) => code)).toContain(
      'AGE_PENSION_TAX_APPROXIMATED',
    )
  })

  it('warns about the unmodelled minimum-CGT-rate pension exemption without changing the return', () => {
    const modelOptions = options()
    modelOptions.inputs.people = [person('person-a', '1950-01-01')]
    modelOptions.inputs.household.assumeAgePensionResidenceEligible = true
    modelOptions.inputs.assumptions.nonSuperNominalReturnAfterFeesBeforeTax = 0.08
    modelOptions.inputs.assumptions.incomeReturnShare = 0
    modelOptions.inputs.assumptions.inflation = 0.02
    modelOptions.startingState.nonSuperInvestmentsBalanceNominal = 100
    const result = simulateRetirement(modelOptions)
    expect(result.months[0]!.agePensionIncomeNominal).toBeGreaterThan(0)
    expect(result.warnings.map(({ code }) => code)).toContain('CGT_MINIMUM_RATE_EXEMPTION_NOT_MODELLED')
    expect(result.months[0]!.nonSuperInvestmentReturnNominal).toBeGreaterThan(0)
  })

  it('is infeasible when an intermediate month is unfunded despite inaccessible assets', () => {
    const modelOptions = options()
    modelOptions.projectionEndDate = '2026-11-01'
    modelOptions.inputs.people = [person('person-a', '1966-11-15')]
    modelOptions.inputs.expenses = [
      { id: 'living', name: 'Living', annualAmount: 1_200 },
    ]
    modelOptions.startingState.nonSuperInvestmentsBalanceNominal = 50
    modelOptions.startingState.people = [startingPerson('person-a', 1_000_000)]

    const result = simulateRetirement(modelOptions)

    expect(result.firstUnfundedMonth).toBe('2026-08-01')
    expect(result.endingInvestableAssetsNominal).toBeGreaterThan(999_000)
    expect(result.feasible).toBe(false)
  })

  it('meets a zero target ending balance when all cash flows are funded', () => {
    const result = simulateRetirement(options())

    expect(result.targetEndingBalanceNominal).toBe(0)
    expect(result.targetEndingBalanceMet).toBe(true)
    expect(result.feasible).toBe(true)
  })

  it('reports failure to meet a positive target ending balance', () => {
    const modelOptions = options()
    modelOptions.inputs.assumptions.targetEndingBalanceReal = 200
    modelOptions.startingState.nonSuperInvestmentsBalanceNominal = 100

    const result = simulateRetirement(modelOptions)

    expect(result.allRequiredCashFlowsFunded).toBe(true)
    expect(result.endingInvestableAssetsNominal).toBe(100)
    expect(result.targetEndingBalanceMet).toBe(false)
    expect(result.feasible).toBe(false)
  })

  it('keeps ring-fenced offset untouched throughout the simulation', () => {
    const modelOptions = options()
    modelOptions.projectionEndDate = '2026-10-01'
    modelOptions.inputs.debts = [
      mortgage({ minimumRingfencedOffsetBalance: 400 }),
    ]
    modelOptions.inputs.expenses = [
      { id: 'living', name: 'Living', annualAmount: 1_200 },
    ]
    modelOptions.startingState.nonSuperInvestmentsBalanceNominal = 1_000
    modelOptions.startingState.debts = [
      { debtId: 'mortgage', principalBalanceNominal: 1_000 },
    ]

    const result = simulateRetirement(modelOptions)

    expect(
      result.months.map(
        ({ ringfencedOffsetEmergencyCashNominal }) =>
          ringfencedOffsetEmergencyCashNominal,
      ),
    ).toEqual([400, 400, 400])
    expect(result.months[0]!.withdrawals[0]).toMatchObject({
      accountType: 'non_super',
    })
  })

  it('never offers ring-fenced offset cash to withdrawal allocation', () => {
    const modelOptions = options()
    modelOptions.inputs.debts = [
      mortgage({
        currentPrincipalBalance: 1,
        scheduledMonthlyRepaymentExcludingFees: 1,
        annualInterestRate: 0,
        annualFees: 0,
        minimumRingfencedOffsetBalance: 400,
      }),
    ]
    modelOptions.inputs.expenses = [
      { id: 'living', name: 'Living', annualAmount: 1_200 },
    ]
    modelOptions.startingState.nonSuperInvestmentsBalanceNominal = 50
    modelOptions.startingState.debts = [
      { debtId: 'mortgage', principalBalanceNominal: 0 },
    ]

    const month = simulateRetirement(modelOptions).months[0]!

    expect(month.ringfencedOffsetEmergencyCashNominal).toBe(400)
    expect(month.amountFundedByWithdrawalsNominal).toBe(50)
    expect(month.unfundedCashFlowNominal).toBe(50)
    expect(month.closingNonSuperBalanceNominal).toBe(0)
  })
})
