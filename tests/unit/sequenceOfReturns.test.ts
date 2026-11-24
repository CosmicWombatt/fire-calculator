import { afterEach, describe, expect, it, vi } from 'vitest'

import { calculateFirePlan } from '../../src/model/calculateFirePlan'
import { buildWorkingAccumulationPath } from '../../src/model/accumulate'
import { addCalendarMonths, calendarMonthsBetween, getMonthTargetAgeReached, getProjectionStartMonth } from '../../src/model/dates'
import { createProjectedAustralianRuleRepository } from '../../src/rules/continuation'
import { resolveRetiredNonSuperMonthlyReturn } from '../../src/model/nonSuperReturnSchedule'
import {
  createFireMortgageDebtCharacterState,
  createFireNonSuperState,
} from '../../src/model/fireInfrastructureState'
import { runSequenceOfReturns } from '../../src/model/runSequenceOfReturns'
import { searchReserveAwareRetirementDate } from '../../src/model/reserveAwareRetirementSearch'
import { exampleInputs } from '../../src/features/calculator/exampleInputs'
import * as retirementSimulation from '../../src/model/retirementSimulation'
import {
  simulateRetirement,
  type RetirementSimulationOptions,
} from '../../src/model/retirementSimulation'
import {
  advanceReferenceMarketState,
  calculateRecoveryAnnualReturn,
  getScenarioMonthlyReturnFromSchedule,
  createReferenceMarketState,
  getScenarioAnnualReturn,
  getScenarioMonthlyReturn,
  SEQUENCE_OF_RETURNS_SCENARIOS,
} from '../../src/model/sequenceOfReturns'
import type { FireInputs, MortgageInput } from '../../src/types/inputs'

function inputs(overrides: Partial<FireInputs['assumptions']> = {}): FireInputs {
  return {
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
      additionalWorkAfterFireMonths: 0,
      retirementCashReserveMonths: 0,
      ...overrides,
    },
    people: [{
      id: 'person',
      dateOfBirth: '1966-01-01',
      superBalance: 0,
      annualSalaryExcludingSuper: 0,
      annualBonus: 0,
      annualSalarySacrifice: 0,
      annualTaxDeductions: 0,
      bonusQualifiesForSuper: false,
    }],
    nonSuper: {
      balance: 0,
      ownershipShareByPerson: { person: 1 },
      futureAdditionsOwnershipShareByPerson: { person: 1 },
    },
    expenses: [],
    debts: [],
  }
}

function simulation(modelInputs: FireInputs): RetirementSimulationOptions {
  return {
    inputs: modelInputs,
    retirementStartDate: '2026-08-01',
    projectionEndDate: '2028-07-01',
    startingState: {
      nonSuperInvestmentsBalanceNominal: 1_000,
      people: [{
        personId: 'person',
        accumulationSuperBalanceNominal: 0,
        retirementPhaseSuperBalanceNominal: 0,
        retirementPhaseCommenced: false,
      }],
      debts: [],
    },
    sequenceOfReturnsScenario: 'early_downturn',
  }
}

describe('sequence-of-returns result diagnostics', () => {
  const simulateNormally = simulateRetirement

  afterEach(() => vi.restoreAllMocks())

  it.each(['unfunded_month', 'target_ending_balance'] as const)(
    'raises a consistency warning when Expected fails with %s',
    (failureReason) => {
      const modelInputs = inputs({ targetAge: 68 })
      modelInputs.people[0]!.dateOfBirth = '1960-01-01'
      modelInputs.nonSuper.balance = 100
      vi.spyOn(retirementSimulation, 'simulateRetirement').mockImplementation((options) => {
        const result = simulateNormally(options)
        // With a zero reserve, only Expected requests both progressive tax and full reserve funding.
        if (options.nonSuperTaxation !== 'person_progressive_ytd' ||
            options.requireFullRetirementCashReserve !== true) return result
        return {
          ...result,
          feasible: false,
          ...(failureReason === 'unfunded_month'
            ? { firstUnfundedMonth: options.retirementStartDate, allRequiredCashFlowsFunded: false }
            : { targetEndingBalanceMet: false }),
        }
      })

      const result = calculateFirePlan(modelInputs)

      expect(result.validation.authoritativeRetirementSimulationValidated).toBe(true)
      expect(result.sequenceOfReturns?.scenarios.find(({ id }) => id === 'expected')).toMatchObject({
        passed: false,
        failureReason,
      })
      expect(result.warnings.filter(({ code }) => code === 'AUTHORITATIVE_SIMULATION_INCONSISTENCY')).toEqual([
        { code: 'AUTHORITATIVE_SIMULATION_INCONSISTENCY', message: expect.stringMatching(/expected sequence-of-returns scenario failed/i) },
      ])
    },
  )

  it('keeps failures in the three stressed scenarios out of the warnings', () => {
    const modelInputs = inputs({ targetAge: 68, targetEndingBalanceReal: 100 })
    modelInputs.people[0]!.dateOfBirth = '1960-01-01'
    modelInputs.nonSuper.balance = 100

    const result = calculateFirePlan(modelInputs)

    expect(result.sequenceOfReturns?.scenarios.map(({ id, failureReason }) => [id, failureReason])).toEqual([
      ['expected', null],
      ['early_downturn', 'target_ending_balance'],
      ['market_crash', 'target_ending_balance'],
      ['extended_downturn', 'target_ending_balance'],
    ])
    expect(result.warnings.map(({ code }) => code)).not.toContain('AUTHORITATIVE_SIMULATION_INCONSISTENCY')
  })

  it.each([
    { opening: 10_000.000000001, expectedShortfallReal: 0 },
    { opening: 9_000, expectedShortfallReal: 1_000 / 1.1 },
  ])('reports the real reserve shortfall when the nominal opening reserve is $opening', ({ opening, expectedShortfallReal }) => {
    const modelInputs = inputs({ inflation: 0.1, retirementCashReserveMonths: 12 })
    const { startingState, projectionEndDate } = simulation(modelInputs)
    vi.spyOn(retirementSimulation, 'simulateRetirement').mockImplementation((options) => ({
      ...simulateNormally(options),
      targetRetirementCashReserveAtFireNominal: 10_000,
      openingRetirementCashReserveAtFireNominal: opening,
    }))

    const result = runSequenceOfReturns({ inputs: modelInputs, fireDate: '2027-08-01', projectionEndDate, startingState })

    expect(result.retirementCashReserveShortfallAtFireReal).toBe(expectedShortfallReal)
  })
})

describe('deterministic sequence return paths', () => {
  it('starts the household reference market index at exactly 1.0', () => {
    expect(createReferenceMarketState()).toEqual({
      index: 1,
      recoveryNotYetReached: true,
      reserveProtectionActive: false,
    })
  })

  it('latches recovery and never reactivates after a later fall', () => {
    const underwater = advanceReferenceMarketState(
      createReferenceMarketState(),
      -0.1,
    )
    expect(underwater).toMatchObject({
      index: 0.9,
      recoveryNotYetReached: true,
      reserveProtectionActive: true,
    })
    const recovered = advanceReferenceMarketState(underwater, 1 / 0.9 - 1)
    expect(recovered.index).toBeCloseTo(1, 15)
    expect(recovered.recoveryNotYetReached).toBe(false)
    expect(recovered.reserveProtectionActive).toBe(false)
    const laterFall = advanceReferenceMarketState(recovered, -0.2)
    expect(laterFall.index).toBeCloseTo(0.8, 15)
    expect(laterFall.recoveryNotYetReached).toBe(false)
    expect(laterFall.reserveProtectionActive).toBe(false)
  })

  it('publishes the four fixed scenarios in contract order', () => {
    expect(SEQUENCE_OF_RETURNS_SCENARIOS).toEqual([
      { id: 'expected', fixedAnnualReturns: [] },
      { id: 'early_downturn', fixedAnnualReturns: [-0.1, 0] },
      { id: 'market_crash', fixedAnnualReturns: [-0.4] },
      { id: 'extended_downturn', fixedAnnualReturns: [-0.13, -0.17, -0.2] },
    ])
  })

  it('runs Expected as the normal progressive retirement path while keeping stress paths effective-return taxed', () => {
    const modelInputs = inputs({
      nonSuperNominalReturnAfterFeesBeforeTax: 0.08,
      incomeReturnShare: 1,
      frankingCreditRate: 0,
      retirementCashReserveMonths: 0,
    })
    modelInputs.people[0]!.dateOfBirth = '1960-01-01'
    modelInputs.expenses = [{ id: 'living', name: 'Living', annualAmount: 12_000 }]
    const startingState = {
      nonSuperInvestmentsBalanceNominal: 400_000,
      nonSuperBalanceByPersonNominal: { person: 400_000 },
      people: [{
        personId: 'person',
        accumulationSuperBalanceNominal: 50_000,
        retirementPhaseSuperBalanceNominal: 25_000,
        retirementPhaseCommenced: true,
      }],
      debts: [],
    }
    const normal = simulateRetirement({
      inputs: modelInputs,
      retirementStartDate: '2026-08-01',
      projectionEndDate: '2028-07-01',
      startingState,
      nonSuperTaxation: 'person_progressive_ytd',
      requireFullRetirementCashReserve: true,
    })
    const legacyExpected = simulateRetirement({
      inputs: modelInputs,
      retirementStartDate: '2026-08-01',
      projectionEndDate: '2028-07-01',
      startingState,
      sequenceOfReturnsScenario: 'expected',
      requireFullRetirementCashReserve: true,
    })
    const scenarios = runSequenceOfReturns({
      inputs: modelInputs,
      fireDate: '2026-08-01',
      projectionEndDate: '2028-07-01',
      startingState,
    })
    const expected = scenarios.scenarios.find(({ id }) => id === 'expected')!

    expect(expected.projectedEndingAssetsReal).toBeCloseTo(
      normal.endingInvestableAssetsNominal +
        normal.endingRetirementCashReserveNominal,
      8,
    )
    expect(expected.passed).toBe(normal.feasible)
    expect(expected.failureDate).toBeNull()
    expect(expected.projectedEndingAssetsReal).not.toBeCloseTo(
      legacyExpected.endingInvestableAssetsNominal +
        legacyExpected.endingRetirementCashReserveNominal,
      4,
    )
    expect(normal.months.some(({ progressiveInvestmentTax }) =>
      progressiveInvestmentTax !== null,
    )).toBe(true)

    for (const scenario of ['early_downturn', 'market_crash', 'extended_downturn'] as const) {
      const stressed = simulateRetirement({
        inputs: modelInputs,
        retirementStartDate: '2026-08-01',
        projectionEndDate: '2028-07-01',
        startingState,
        sequenceOfReturnsScenario: scenario,
        requireFullRetirementCashReserve: true,
      })
      expect(stressed.months.every(({ progressiveInvestmentTax }) =>
        progressiveInvestmentTax === null,
      )).toBe(true)
    }
  })

  it('charges opening CGT on stressed sales without changing stress taxation mode', () => {
    const modelInputs = inputs()
    modelInputs.nonSuper = {
      balance: 100_000,
      currentUnrealisedCapitalGain: 50_000,
      ownershipShareByPerson: { person: 1 },
      futureAdditionsOwnershipShareByPerson: { person: 1 },
    }
    modelInputs.expenses = [{
      id: 'living',
      name: 'Living',
      annualAmount: 12_000,
    }]
    modelInputs.debts = [{
      id: 'mortgage',
      name: 'Mortgage',
      type: 'mortgage',
      currentPrincipalBalance: 100_000,
      scheduledMonthlyRepaymentExcludingFees: 1,
      annualInterestRate: 0,
      annualFees: 0,
      repaymentType: 'principalAndInterest',
      currentOffsetBalance: 0,
      minimumRingfencedOffsetBalance: 0,
      prioritiseOffsetDuringAccumulation: false,
      mortgageAtRetirement: 'continue_repayments',
      debtRecycling: {
        enabled: true,
        currentDeductibleDebt: 100_000,
        currentDebtRecycledInvestmentsBalance: 100_000,
        ownershipShareByPerson: { person: 1 },
      },
    }]
    const fireState = createFireNonSuperState(modelInputs)
    const debtState = createFireMortgageDebtCharacterState(
      modelInputs.debts[0]!,
    )
    const result = simulateRetirement({
      inputs: modelInputs,
      retirementStartDate: '2026-08-01',
      projectionEndDate: '2026-08-01',
      sequenceOfReturnsScenario: 'market_crash',
      startingState: {
        nonSuperInvestmentsBalanceNominal: 100_000,
        nonSuperBalanceByPersonNominal: { person: 100_000 },
        fireNonSuperState: fireState,
        people: [{
          personId: 'person',
          accumulationSuperBalanceNominal: 0,
          retirementPhaseSuperBalanceNominal: 0,
          retirementPhaseCommenced: false,
        }],
        debts: [{
          debtId: 'mortgage',
          principalBalanceNominal: 100_000,
          debtCharacterState: debtState,
        }],
      },
    })
    const month = result.months[0]!
    const grossSale = month.grossPortfolioWithdrawalsNominal
    const preSaleDrMarket =
      month.closingFireNonSuperState.debtRecycled
        .balanceByPersonNominal.person + grossSale
    const realisedGain =
      month.openingFireNonSuperState.debtRecycled
        .openingEmbeddedGainRemainingByPersonNominal.person -
      month.closingFireNonSuperState.debtRecycled
        .openingEmbeddedGainRemainingByPersonNominal.person
    const linkedPrincipalBeforeSale =
      month.debts[0]!.openingDebtCharacterState
        .linkedDeductiblePrincipalNominal - 1
    const principalReleased =
      linkedPrincipalBeforeSale -
      month.debts[0]!.closingDebtCharacterState
        .linkedDeductiblePrincipalNominal

    expect(month.progressiveInvestmentTax).toBeNull()
    expect(month.amountFundedByWithdrawalsNominal).toBeCloseTo(1_001, 8)
    expect(grossSale).toBeGreaterThan(1_001)
    expect(grossSale - month.amountFundedByWithdrawalsNominal).toBeGreaterThan(0)
    expect(realisedGain / 50_000).toBeCloseTo(grossSale / preSaleDrMarket, 10)
    expect(principalReleased / linkedPrincipalBeforeSale).toBeCloseTo(
      grossSale / preSaleDrMarket,
      10,
    )
    expect(
      month.debts[0]!.closingDebtCharacterState
        .linkedDeductiblePrincipalNominal,
    ).toBeLessThanOrEqual(
      month.debts[0]!.closingDebtCharacterState.deductibleDebtNominal,
    )
  })

  it.each([0.04, 0.055, 0.07])('matches the normal 10-year CAGR at %p', (normal) => {
    for (const { id } of SEQUENCE_OF_RETURNS_SCENARIOS) {
      const growth = Array.from({ length: 10 }, (_, year) =>
        1 + getScenarioAnnualReturn(id, year + 1, normal),
      ).reduce((product, value) => product * value, 1)
      expect(growth).toBeCloseTo((1 + normal) ** 10, 12)
    }
  })

  it('calculates the documented recovery formula and reverts in year 11', () => {
    const recovery = calculateRecoveryAnnualReturn(0.07, [-0.4])
    expect(recovery).toBeCloseTo(0.141, 3)
    expect(getScenarioAnnualReturn('market_crash', 10, 0.07)).toBe(recovery)
    expect(getScenarioAnnualReturn('market_crash', 11, 0.07)).toBe(0.07)
  })

  it('uses retirement-year boundaries and effective annual-to-monthly conversion', () => {
    expect(getScenarioMonthlyReturn('early_downturn', 0, 0.07)).toBeCloseTo(0.9 ** (1 / 12) - 1, 15)
    expect(getScenarioMonthlyReturn('early_downturn', 11, 0.07)).toBeCloseTo(0.9 ** (1 / 12) - 1, 15)
    expect(getScenarioMonthlyReturn('early_downturn', 12, 0.07)).toBe(0)
    expect(getScenarioMonthlyReturn('early_downturn', 119, 0.07)).toBeCloseTo(
      (1 + calculateRecoveryAnnualReturn(0.07, [-0.1, 0])) ** (1 / 12) - 1,
      15,
    )
    expect(getScenarioMonthlyReturn('early_downturn', 120, 0.07)).toBeCloseTo(1.07 ** (1 / 12) - 1, 15)
  })

  it.each([0.045, 0.055, 0.065])(
    'has identical normal and stressed year-10 balances for account return %p',
    (normal) => {
      const opening = 123_456.78
      const expected = opening * (1 + normal) ** 10
      for (const { id } of SEQUENCE_OF_RETURNS_SCENARIOS) {
        const stressed = Array.from({ length: 120 }, (_, month) =>
          1 + getScenarioMonthlyReturn(id, month, normal),
        ).reduce((balance, growth) => balance * growth, opening)
        expect(stressed).toBeCloseTo(expected, 6)
      }
    },
  )

  it('uses a date-varying normal schedule for Expected and month 121 onward', () => {
    const normal = Array.from({ length: 140 }, (_, index) =>
      index < 12 ? 0.002 : index < 120 ? 0.004 : 0.006)
    for (const index of [0, 11, 12, 119, 120, 132]) {
      expect(getScenarioMonthlyReturnFromSchedule('expected', index, normal[index]!, normal.slice(0, 120))).toBe(normal[index])
    }
    expect(getScenarioMonthlyReturnFromSchedule('early_downturn', 120, normal[120]!, normal.slice(0, 120))).toBe(0.006)
    expect(getScenarioMonthlyReturnFromSchedule('early_downturn', 132, normal[132]!, normal.slice(0, 120))).toBe(0.006)
  })

  it('matches each date-varying environment 120-month factor under every stress', () => {
    const schedules = [
      Array.from({ length: 120 }, (_, index) => index < 48 ? 0.002 : 0.004),
      Array.from({ length: 120 }, (_, index) => index < 72 ? 0.003 : 0.005),
      Array.from({ length: 120 }, (_, index) => index < 24 ? 0.004 : 0.006),
    ]
    for (const normal of schedules) {
      const normalFactor = normal.reduce((factor, rate) => factor * (1 + rate), 1)
      for (const scenario of ['early_downturn', 'market_crash', 'extended_downturn'] as const) {
        const stressedFactor = normal.reduce((factor, rate, index) =>
          factor * (1 + getScenarioMonthlyReturnFromSchedule(scenario, index, rate, normal)), 1)
        expect(stressedFactor).toBeCloseTo(normalFactor, 12)
      }
    }
  })
})

describe('SOR retirement cash reserve', () => {
  it('creates the reserve after mortgage payoff and only from remaining non-super', () => {
    const modelInputs = inputs({ retirementCashReserveMonths: 6 })
    modelInputs.expenses = [{ id: 'living', name: 'Living', annualAmount: 1_200 }]
    const debt: MortgageInput = {
      id: 'mortgage', name: 'Mortgage', type: 'mortgage',
      currentPrincipalBalance: 500, scheduledMonthlyRepaymentExcludingFees: 10,
      annualInterestRate: 0, annualFees: 0, repaymentType: 'principalAndInterest',
      currentOffsetBalance: 100, minimumRingfencedOffsetBalance: 100,
      prioritiseOffsetDuringAccumulation: true,
      mortgageAtRetirement: 'pay_off',
    }
    modelInputs.debts = [debt]
    const options = simulation(modelInputs)
    options.requireFullRetirementCashReserve = true
    options.projectionEndDate = '2026-08-01'
    options.startingState.nonSuperInvestmentsBalanceNominal = 700
    options.startingState.debts = [{ debtId: 'mortgage', principalBalanceNominal: 500 }]
    const result = simulateRetirement(options)
    expect(result.targetRetirementCashReserveAtFireNominal).toBe(600)
    expect(result.openingRetirementCashReserveAtFireNominal).toBe(200)
    expect(result.retirementCashReserveFullyFunded).toBe(false)
    expect(result.feasible).toBe(false)
    expect(result.months[0]!.openingMortgagePayoffFundedNominal).toBe(500)
    expect(result.months[0]!.ringfencedOffsetEmergencyCashNominal).toBe(100)
  })

  it('never funds the reserve from accessible super or Emergency cash', () => {
    const modelInputs = inputs({ retirementCashReserveMonths: 12 })
    modelInputs.expenses = [{ id: 'living', name: 'Living', annualAmount: 1_200 }]
    modelInputs.debts = [{
      id: 'mortgage', name: 'Mortgage', type: 'mortgage', currentPrincipalBalance: 1,
      scheduledMonthlyRepaymentExcludingFees: 1, annualInterestRate: 0, annualFees: 0,
      repaymentType: 'principalAndInterest', currentOffsetBalance: 500,
      minimumRingfencedOffsetBalance: 500, prioritiseOffsetDuringAccumulation: false, mortgageAtRetirement: 'continue_repayments',
    }]
    const options = simulation(modelInputs)
    options.requireFullRetirementCashReserve = true
    options.projectionEndDate = '2026-08-01'
    options.startingState.nonSuperInvestmentsBalanceNominal = 75
    options.startingState.people[0]!.accumulationSuperBalanceNominal = 10_000
    options.startingState.debts = [{ debtId: 'mortgage', principalBalanceNominal: 1 }]
    const result = simulateRetirement(options)
    expect(result.openingRetirementCashReserveAtFireNominal).toBe(75)
    expect(result.retirementCashReserveFullyFunded).toBe(false)
    expect(result.months[0]!.ringfencedOffsetEmergencyCashNominal).toBe(500)
  })

  it('recalculates the reserve target for each candidate retirement month', () => {
    const modelInputs = inputs({
      inflation: 0.12,
      retirementCashReserveMonths: 12,
    })
    modelInputs.expenses = [{ id: 'living', name: 'Living', annualAmount: 1_200 }]
    const first = simulation(modelInputs)
    first.sequenceOfReturnsScenario = undefined
    first.requireFullRetirementCashReserve = true
    first.projectionEndDate = first.retirementStartDate
    first.startingState.nonSuperInvestmentsBalanceNominal = 100_000
    const later = structuredClone(first)
    later.retirementStartDate = '2027-08-01'
    later.projectionEndDate = '2027-08-01'

    const firstResult = simulateRetirement(first)
    const laterResult = simulateRetirement(later)
    expect(firstResult.targetRetirementCashReserveAtFireNominal).toBe(1_200)
    expect(laterResult.targetRetirementCashReserveAtFireNominal).toBeCloseTo(1_344, 8)
  })

  it('uses reserve throughout the underwater period, including zero and positive recovery returns', () => {
    const modelInputs = inputs({
      retirementCashReserveMonths: 96,
      nonSuperNominalReturnAfterFeesBeforeTax: 0.07,
    })
    modelInputs.expenses = [{ id: 'living', name: 'Living', annualAmount: 120 }]
    const options = simulation(modelInputs)
    options.projectionEndDate = '2036-07-01'
    options.startingState.nonSuperInvestmentsBalanceNominal = 100_000
    const result = simulateRetirement(options)

    expect(result.months[0]!.referenceMarketIndex).toBeCloseTo(
      0.9 ** (1 / 12),
      15,
    )
    expect(result.months[0]!.retirementCashWithdrawalNominal).toBe(10)
    expect(result.months[11]!.referenceMarketIndex).toBeCloseTo(0.9, 15)
    expect(result.months[12]!.referenceMarketIndex).toBeCloseTo(0.9, 15)
    expect(result.months[12]!.retirementCashWithdrawalNominal).toBe(10)
    expect(result.months[24]!.referenceMarketIndex).toBeGreaterThan(0.9)
    expect(result.months[24]!.referenceMarketIndex).toBeLessThan(1)
    expect(result.months[24]!.retirementCashWithdrawalNominal).toBe(10)

    const recoveryIndex = result.months.findIndex(
      (month, index) => index > 0 &&
        result.months[index - 1]!.referenceMarketIndex! < 1 &&
        month.referenceMarketIndex! >= 1,
    )
    expect(recoveryIndex).toBeGreaterThan(24)
    expect(result.months[recoveryIndex]!.reserveProtectionActive).toBe(false)
    expect(result.months[recoveryIndex]!.retirementCashWithdrawalNominal).toBe(0)
    expect(result.months[recoveryIndex - 1]!.retirementCashWithdrawalNominal).toBe(10)
    expect(result.months.slice(recoveryIndex).every(
      (month) => month.retirementCashWithdrawalNominal === 0,
    )).toBe(true)
    expect(result.months.at(-1)!.closingRetirementCashReserveNominal).toBe(
      result.months[recoveryIndex]!.closingRetirementCashReserveNominal,
    )
  })

  it('uses the non-super monthly scenario path for the reference index before withdrawals', () => {
    const modelInputs = inputs({
      retirementCashReserveMonths: 12,
      nonSuperNominalReturnAfterFeesBeforeTax: 0.07,
      superNominalReturnAfterFeesBeforeTax: 0.2,
    })
    modelInputs.expenses = [{ id: 'living', name: 'Living', annualAmount: 120 }]
    const result = simulateRetirement(simulation(modelInputs))
    const firstMonth = result.months[0]!
    const referenceReturn = getScenarioMonthlyReturn('early_downturn', 0, 0.07)
    expect(firstMonth.referenceMarketIndex).toBeCloseTo(1 + referenceReturn, 15)
    expect(firstMonth.reserveProtectionActive).toBe(true)
    expect(firstMonth.retirementCashWithdrawalNominal).toBe(10)
  })

  it('wires dated normal schedules through Expected, stress benchmarks, and month 121', () => {
    const modelInputs = inputs({ retirementCashReserveMonths: 0 })
    modelInputs.people[0]!.dateOfBirth = '1960-01-01'
    const datedReturn = (
      environment: 'non_super' | 'super_accumulation' | 'super_retirement',
      month: string,
    ) => {
      const basis = environment === 'non_super' ? 0.001 : environment === 'super_accumulation' ? 0.002 : 0.003
      return month < '2027-08-01' ? basis : month < '2036-08-01' ? basis + 0.001 : basis + 0.002
    }
    const makeOptions = (scenario: 'expected' | 'early_downturn' | 'market_crash' | 'extended_downturn') => {
      const options = simulation(modelInputs)
      options.sequenceOfReturnsScenario = scenario
      options.projectionEndDate = '2037-08-01'
      options.startingState.nonSuperInvestmentsBalanceNominal = 10_000
      options.startingState.people = [{
        personId: 'person', accumulationSuperBalanceNominal: 10_000,
        retirementPhaseSuperBalanceNominal: 10_000, retirementPhaseCommenced: true,
      }]
      options.resolveNormalMonthlyReturn = (environment, month) => datedReturn(environment, month)
      return options
    }
    const expected = simulateRetirement(makeOptions('expected'))
    for (const index of [0, 11, 12, 119, 120, 132]) {
      const month = expected.months[index]!
      expect(month.nonSuperInvestmentReturnNominal / month.openingNonSuperBalanceNominal)
        .toBeCloseTo(datedReturn('non_super', month.month), 14)
      expect(month.people[0]!.accumulationReturnNominal / month.people[0]!.openingAccumulationSuperBalanceNominal)
        .toBeCloseTo(datedReturn('super_accumulation', month.month), 14)
      expect(month.people[0]!.retirementPhaseReturnNominal / month.people[0]!.openingRetirementPhaseSuperBalanceNominal)
        .toBeCloseTo(datedReturn('super_retirement', month.month), 14)
    }
    expect(datedReturn('non_super', '2026-08-01')).not.toBe(datedReturn('non_super', '2027-08-01'))
    expect(datedReturn('non_super', '2027-08-01')).not.toBe(datedReturn('non_super', '2036-08-01'))
    for (const scenario of ['early_downturn', 'market_crash', 'extended_downturn'] as const) {
      const stressed = simulateRetirement(makeOptions(scenario))
      expect(stressed.months[119]!.closingNonSuperBalanceNominal).toBeCloseTo(expected.months[119]!.closingNonSuperBalanceNominal, 7)
      expect(stressed.months[119]!.people[0]!.closingAccumulationSuperBalanceNominal).toBeCloseTo(expected.months[119]!.people[0]!.closingAccumulationSuperBalanceNominal, 7)
      expect(stressed.months[119]!.people[0]!.closingRetirementPhaseSuperBalanceNominal).toBeCloseTo(expected.months[119]!.people[0]!.closingRetirementPhaseSuperBalanceNominal, 7)
      expect(stressed.months[120]!.nonSuperInvestmentReturnNominal / stressed.months[120]!.openingNonSuperBalanceNominal).toBeCloseTo(0.003, 14)
    }
  })

  it('falls back to investments after reserve exhaustion while still underwater without replenishing', () => {
    const modelInputs = inputs({
      retirementCashReserveMonths: 2,
      nonSuperNominalReturnAfterFeesBeforeTax: 0.07,
    })
    modelInputs.expenses = [{ id: 'living', name: 'Living', annualAmount: 120 }]
    modelInputs.debts = [{
      id: 'mortgage', name: 'Mortgage', type: 'mortgage',
      currentPrincipalBalance: 1, scheduledMonthlyRepaymentExcludingFees: 1,
      annualInterestRate: 0, annualFees: 0,
      repaymentType: 'principalAndInterest', currentOffsetBalance: 500,
      minimumRingfencedOffsetBalance: 500,
      prioritiseOffsetDuringAccumulation: false,
      mortgageAtRetirement: 'continue_repayments',
    }]
    const options = simulation(modelInputs)
    options.startingState.debts = [{ debtId: 'mortgage', principalBalanceNominal: 1 }]
    const exhausted = simulateRetirement(options)

    expect(exhausted.months[1]!.closingRetirementCashReserveNominal).toBe(0)
    expect(exhausted.months[2]!.reserveProtectionActive).toBe(true)
    expect(exhausted.months[2]!.withdrawals.some(({ accountType }) => accountType === 'non_super')).toBe(true)
    expect(exhausted.endingRetirementCashReserveNominal).toBe(0)
    expect(exhausted.months.every(
      (month) => month.ringfencedOffsetEmergencyCashNominal === 500,
    )).toBe(true)
  })

  it('does not draw reserve during expected positive returns and gives it no return', () => {
    const modelInputs = inputs({
      retirementCashReserveMonths: 12,
      nonSuperNominalReturnAfterFeesBeforeTax: 0.12,
    })
    modelInputs.expenses = [{ id: 'living', name: 'Living', annualAmount: 120 }]
    const options = simulation(modelInputs)
    options.sequenceOfReturnsScenario = 'expected'
    const result = simulateRetirement(options)
    expect(result.retirementCashUsedNominal).toBe(0)
    expect(result.months[0]!.referenceMarketIndex).toBeGreaterThan(1)
    expect(result.months[0]!.reserveProtectionActive).toBe(false)
    expect(result.openingRetirementCashReserveAtFireNominal).toBe(120)
    expect(result.endingRetirementCashReserveNominal).toBe(120)
  })

  it('respects staggered couple super access while stress protection continues', () => {
    const modelInputs = inputs({ retirementCashReserveMonths: 6, nonSuperNominalReturnAfterFeesBeforeTax: 0.07 })
    modelInputs.household.relationshipStatus = 'couple'
    modelInputs.people = [
      { ...modelInputs.people[0]!, id: 'older', dateOfBirth: '1967-01-01' },
      { ...modelInputs.people[0]!, id: 'younger', dateOfBirth: '1970-01-01' },
    ]
    modelInputs.nonSuper.ownershipShareByPerson = { older: 0.5, younger: 0.5 }
    modelInputs.nonSuper.futureAdditionsOwnershipShareByPerson = { older: 0.5, younger: 0.5 }
    modelInputs.expenses = [{ id: 'living', name: 'Living', annualAmount: 12_000 }]
    modelInputs.debts = [{ id: 'mortgage', name: 'Mortgage', type: 'mortgage', currentPrincipalBalance: 1, scheduledMonthlyRepaymentExcludingFees: 1, annualInterestRate: 0, annualFees: 0, repaymentType: 'principalAndInterest', currentOffsetBalance: 2_000, minimumRingfencedOffsetBalance: 2_000, prioritiseOffsetDuringAccumulation: false, mortgageAtRetirement: 'continue_repayments' }]
    const options = simulation(modelInputs)
    options.projectionEndDate = '2031-12-01'
    options.startingState.nonSuperInvestmentsBalanceNominal = 7_000
    options.startingState.people = [
      { personId: 'older', accumulationSuperBalanceNominal: 20_000, retirementPhaseSuperBalanceNominal: 0, retirementPhaseCommenced: false },
      { personId: 'younger', accumulationSuperBalanceNominal: 80_000, retirementPhaseSuperBalanceNominal: 0, retirementPhaseCommenced: false },
    ]
    options.startingState.debts = [{ debtId: 'mortgage', principalBalanceNominal: 1 }]
    const result = simulateRetirement(options)
    const beforeOlderAccess = result.months.filter(({ month }) => month < '2027-01-01')
    expect(beforeOlderAccess.flatMap(({ withdrawals }) => withdrawals).some(({ personId }) => personId !== undefined)).toBe(false)
    expect(result.months.flatMap(({ withdrawals }) => withdrawals).some(({ personId }) => personId === 'older')).toBe(true)
    expect(result.months.filter(({ month }) => month < '2030-01-01').flatMap(({ withdrawals }) => withdrawals).some(({ personId }) => personId === 'younger')).toBe(false)
    expect(result.months.filter(({ month }) => month >= '2030-01-01').flatMap(({ withdrawals }) => withdrawals).some(({ personId }) => personId === 'younger')).toBe(true)
    for (const accessMonth of ['2027-01-01', '2030-01-01']) {
      const index = result.months.findIndex(({ month }) => month === accessMonth)
      expect(result.months[index]!.referenceMarketIndex).not.toBe(1)
      expect(result.months[index]!.referenceMarketIndex).not.toBe(result.months[index - 1]!.referenceMarketIndex)
    }
    expect(result.months.some(({ reserveProtectionActive }) => reserveProtectionActive)).toBe(true)
    expect(result.months.every(({ ringfencedOffsetEmergencyCashNominal }) => ringfencedOffsetEmergencyCashNominal === 2_000)).toBe(true)
  })

  it('uses already-accessible super after reserve and non-super under stress', () => {
    const modelInputs = inputs({ retirementCashReserveMonths: 2, nonSuperNominalReturnAfterFeesBeforeTax: 0.07 })
    modelInputs.people[0]!.dateOfBirth = '1965-01-01'
    modelInputs.expenses = [{ id: 'living', name: 'Living', annualAmount: 12_000 }]
    const options = simulation(modelInputs)
    options.startingState.nonSuperInvestmentsBalanceNominal = 2_500
    options.startingState.people[0]!.accumulationSuperBalanceNominal = 50_000
    const result = simulateRetirement(options)
    expect(result.months[0]!.people[0]!.superAccessibleAtOpening).toBe(true)
    expect(result.months[0]!.retirementCashWithdrawalNominal).toBe(1_000)
    expect(result.months.flatMap(({ withdrawals }) => withdrawals).some(({ personId }) => personId === 'person')).toBe(true)
    expect(result.firstUnfundedMonth).toBeUndefined()
  })

  it('continues the synthetic reference path after actual non-super reaches zero', () => {
    const modelInputs = inputs({ retirementCashReserveMonths: 1, nonSuperNominalReturnAfterFeesBeforeTax: 0.07 })
    modelInputs.people[0]!.dateOfBirth = '1965-01-01'
    modelInputs.expenses = [{ id: 'living', name: 'Living', annualAmount: 1_200 }]
    const options = simulation(modelInputs)
    options.startingState.nonSuperInvestmentsBalanceNominal = 100
    options.startingState.people[0]!.accumulationSuperBalanceNominal = 10_000
    const result = simulateRetirement(options)
    expect(result.months[0]!.closingNonSuperBalanceNominal).toBe(0)
    expect(result.months[1]!.referenceMarketIndex).not.toBe(result.months[0]!.referenceMarketIndex)
    expect(result.months[1]!.reserveProtectionActive).toBe(true)
    expect(result.months[1]!.withdrawals.some(({ personId }) => personId === 'person')).toBe(true)
  })

  it('ends reserve protection on an exact integrated recovery boundary before withdrawal', () => {
    const targetEffectiveReturn = (1 / 0.9) ** 0.7 - 1
    const modelInputs = inputs({ retirementCashReserveMonths: 36 })
    let low = targetEffectiveReturn
    let high = 0.5
    for (let iteration = 0; iteration < 80; iteration += 1) {
      modelInputs.assumptions.nonSuperNominalReturnAfterFeesBeforeTax = (low + high) / 2
      const monthly = resolveRetiredNonSuperMonthlyReturn(modelInputs, '2026-08-01').monthlyEffectiveReturn
      const effective = (1 + monthly) ** 12 - 1
      if (effective < targetEffectiveReturn) low = modelInputs.assumptions.nonSuperNominalReturnAfterFeesBeforeTax
      else high = modelInputs.assumptions.nonSuperNominalReturnAfterFeesBeforeTax
    }
    modelInputs.assumptions.nonSuperNominalReturnAfterFeesBeforeTax = (low + high) / 2
    modelInputs.expenses = [{ id: 'living', name: 'Living', annualAmount: 120 }]
    const options = simulation(modelInputs)
    options.projectionEndDate = '2030-07-01'
    options.startingState.nonSuperInvestmentsBalanceNominal = 100_000
    const result = simulateRetirement(options)
    const recovery = result.months.findIndex((month, index) => index > 0 && result.months[index - 1]!.referenceMarketIndex! < 1 && month.referenceMarketIndex! >= 1)
    expect(recovery).toBe(35)
    expect(result.months[recovery]!.referenceMarketIndex).toBeCloseTo(1, 12)
    expect(result.months[recovery]!.reserveProtectionActive).toBe(false)
    expect(result.months[recovery]!.retirementCashWithdrawalNominal).toBe(0)
    expect(result.months.slice(recovery).every(({ reserveProtectionActive }) => !reserveProtectionActive)).toBe(true)
  })

  it('keeps continuing mortgage cash flows and reports an ending-target-only stress failure', () => {
    const modelInputs = inputs({ retirementCashReserveMonths: 12, nonSuperNominalReturnAfterFeesBeforeTax: 0.07, targetEndingBalanceReal: 50_000 })
    modelInputs.expenses = [{ id: 'living', name: 'Living', annualAmount: 1_200 }]
    modelInputs.debts = [{ id: 'mortgage', name: 'Mortgage', type: 'mortgage', currentPrincipalBalance: 2_400, scheduledMonthlyRepaymentExcludingFees: 100, annualInterestRate: 0, annualFees: 0, repaymentType: 'principalAndInterest', currentOffsetBalance: 500, minimumRingfencedOffsetBalance: 500, prioritiseOffsetDuringAccumulation: false, mortgageAtRetirement: 'continue_repayments' }]
    const startingState = {
      nonSuperInvestmentsBalanceNominal: 30_000,
      people: [{ personId: 'person', accumulationSuperBalanceNominal: 0, retirementPhaseSuperBalanceNominal: 0, retirementPhaseCommenced: false }],
      debts: [{ debtId: 'mortgage', principalBalanceNominal: 2_400 }],
    }
    const scenarios = runSequenceOfReturns({
      inputs: modelInputs,
      fireDate: '2026-08-01',
      projectionEndDate: '2028-07-01',
      startingState,
    })
    const simulationResult = simulateRetirement({ inputs: modelInputs, retirementStartDate: '2026-08-01', projectionEndDate: '2028-07-01', startingState, sequenceOfReturnsScenario: 'early_downturn', requireFullRetirementCashReserve: true })
    expect(simulationResult.months[0]!.mortgageCashOutflowNominal).toBe(100)
    expect(simulationResult.months[0]!.debts[0]!.closingPrincipalBalanceNominal).toBe(2_300)
    expect(simulationResult.months[22]!.mortgageCashOutflowNominal).toBe(100)
    expect(simulationResult.months[23]!.mortgageCashOutflowNominal).toBe(100)
    expect(simulationResult.months[23]!.debts[0]!.closingPrincipalBalanceNominal).toBe(0)
    expect(simulationResult.months.every((month, index) => index < 24 || month.mortgageCashOutflowNominal === 0)).toBe(true)
    expect(simulationResult.months[0]!.retirementCashWithdrawalNominal).toBe(200)
    expect(simulationResult.months.every(({ ringfencedOffsetEmergencyCashNominal }) => ringfencedOffsetEmergencyCashNominal === 500)).toBe(true)
    const early = scenarios.scenarios.find(({ id }) => id === 'early_downturn')!
    expect(early.failureReason).toBe('target_ending_balance')
    expect(early.failureDate).toBe('2028-07-01')
    expect(early.retirementCashUsedReal).toBeGreaterThan(0)
    expect(early.projectedEndingAssetsReal).toBeGreaterThan(0)
  })

  it('keeps core FI unchanged while allowing reserve readiness and FIRE to move', () => {
    const modelInputs = inputs({ targetAge: 70 })
    modelInputs.people[0]!.dateOfBirth = '1980-01-01'
    modelInputs.people[0]!.annualSalaryExcludingSuper = 100_000
    modelInputs.nonSuper.balance = 900_000
    modelInputs.expenses = [{ id: 'living', name: 'Living', annualAmount: 30_000 }]
    const withoutReserve = calculateFirePlan(modelInputs)
    const withReserve = calculateFirePlan({
      ...modelInputs,
      assumptions: { ...modelInputs.assumptions, retirementCashReserveMonths: 24 },
    })
    expect(withReserve.financialIndependenceDate).toBe(withoutReserve.financialIndependenceDate)
    expect(withoutReserve.strategyReadyDate).toBe(withoutReserve.financialIndependenceDate)
    expect(withReserve.strategyReadyDate).not.toBeNull()
    expect(withReserve.fireDate).not.toBeNull()
    expect(withReserve.fireNumberTodayReal).toBe(withoutReserve.fireNumberTodayReal)
    expect(withoutReserve.sequenceOfReturns?.retirementCashReserveMonths).toBe(0)
    expect(withReserve.sequenceOfReturns?.openingRetirementCashReserveAtFireReal).toBe(
      withReserve.sequenceOfReturns?.targetRetirementCashReserveAtFireReal,
    )
    expect(withReserve.sequenceOfReturns?.retirementCashReserveShortfallAtFireReal).toBe(0)
    expect(withReserve.sequenceOfReturns?.scenarios.map(({ id }) => id)).toEqual([
      'expected',
      'early_downturn',
      'market_crash',
      'extended_downturn',
    ])
  })

  it('regresses the 48-month expected-scenario failure with a later reserve-ready date', () => {
    const zeroInputs = structuredClone(exampleInputs)
    zeroInputs.assumptions.retirementCashReserveMonths = 0
    const reserveInputs = structuredClone(exampleInputs)
    reserveInputs.assumptions.retirementCashReserveMonths = 48
    const zero = calculateFirePlan(zeroInputs)
    const reserve = calculateFirePlan(reserveInputs)

    expect(reserve.financialIndependenceDate).toBe(zero.financialIndependenceDate)
    expect(zero.strategyReadyDate).toBe(zero.financialIndependenceDate)
    expect(zero.fireDate).toBe(zero.financialIndependenceDate)
    expect(reserve.strategyReadyDate).not.toBeNull()
    expect(reserve.strategyReadyDate! > reserve.financialIndependenceDate!).toBe(true)
    expect(reserve.fireDate).toBe(reserve.strategyReadyDate)
    expect(reserve.fireNumberTodayReal).toBe(zero.fireNumberTodayReal)
    expect(reserve.sequenceOfReturns?.openingRetirementCashReserveAtFireReal).toBe(
      reserve.sequenceOfReturns?.targetRetirementCashReserveAtFireReal,
    )
    expect(reserve.sequenceOfReturns?.retirementCashReserveShortfallAtFireReal).toBe(0)
    expect(zero.sequenceOfReturns?.scenarios.find(({ id }) => id === 'expected')?.passed).toBe(true)
    expect(reserve.sequenceOfReturns?.scenarios.find(({ id }) => id === 'expected')?.passed).toBe(true)

    const delay = calendarMonthsBetween(
      reserve.financialIndependenceDate!,
      reserve.fireDate!,
    )
    const sameDateWithoutReserveInputs = structuredClone(exampleInputs)
    sameDateWithoutReserveInputs.assumptions.retirementCashReserveMonths = 0
    sameDateWithoutReserveInputs.assumptions.additionalWorkAfterFireMonths = delay
    const sameDateWithoutReserve = calculateFirePlan(sameDateWithoutReserveInputs)
    expect(sameDateWithoutReserve.fireDate).toBe(reserve.fireDate)
    expect(reserve.capitalRequirementAtFire).toEqual(
      sameDateWithoutReserve.capitalRequirementAtFire,
    )
  }, 30_000)

  it('keeps a public 96-month reserve active beyond the initial early-downturn year', () => {
    const zeroInputs = structuredClone(exampleInputs)
    zeroInputs.assumptions.retirementCashReserveMonths = 0
    const largeInputs = structuredClone(exampleInputs)
    largeInputs.assumptions.retirementCashReserveMonths = 96
    const zero = calculateFirePlan(zeroInputs)
    const large = calculateFirePlan(largeInputs)
    expect(large.financialIndependenceDate).toBe(zero.financialIndependenceDate)
    expect(large.strategyReadyDate).not.toBeNull()
    expect(large.fireDate).not.toBeNull()
    expect(large.sequenceOfReturns?.openingRetirementCashReserveAtFireReal).toBe(
      large.sequenceOfReturns?.targetRetirementCashReserveAtFireReal,
    )
    const early = large.sequenceOfReturns!.scenarios.find(({ id }) => id === 'early_downturn')!
    const twelveMonthsOfTarget = large.sequenceOfReturns!.targetRetirementCashReserveAtFireReal * 12 / 96
    expect(early.retirementCashUsedReal).toBeGreaterThan(twelveMonthsOfTarget)
  }, 30_000)

  it('measures extra work from core FI instead of adding it after reserve readiness', () => {
    const baselineInputs = structuredClone(exampleInputs)
    baselineInputs.assumptions.retirementCashReserveMonths = 48
    const baseline = calculateFirePlan(baselineInputs)
    const withExtraInputs = structuredClone(baselineInputs)
    withExtraInputs.assumptions.additionalWorkAfterFireMonths = 12
    const withExtra = calculateFirePlan(withExtraInputs)

    expect(withExtra.financialIndependenceDate).toBe(baseline.financialIndependenceDate)
    expect(withExtra.strategyReadyDate).toBe(baseline.strategyReadyDate)
    expect(withExtra.fireDate).toBe(baseline.strategyReadyDate)
  }, 30_000)

  it('re-tests a non-monotonic minimum candidate and finds the next feasible month', () => {
    const modelInputs = inputs({ retirementCashReserveMonths: 12, additionalWorkAfterFireMonths: 1, targetAge: 70 })
    modelInputs.people[0]!.dateOfBirth = '1980-01-01'
    modelInputs.expenses = [{ id: 'living', name: 'Living', annualAmount: 1_200 }]
    const rules = createProjectedAustralianRuleRepository(0)
    const built = buildWorkingAccumulationPath({ inputs: modelInputs, projectionStartDate: '2026-08-01', projectionEndDate: '2026-10-01', rules })
    const accumulationPath = {
      ...built,
      months: built.months.map((month, index) => ({
        ...month,
        openingNonSuperBalanceNominal: index === 1 ? 0 : 100_000,
        openingNonSuperBalanceByPersonNominal: {
          person: index === 1 ? 0 : 100_000,
        },
      })),
    }
    const strategy = searchReserveAwareRetirementDate({ inputs: modelInputs, accumulationPath, projectionEndDate: '2030-01-01', startDate: '2026-08-01', rules })
    expect(strategy.retirementDate).toBe('2026-08-01')
    const identical = searchReserveAwareRetirementDate({
      inputs: modelInputs,
      accumulationPath,
      projectionEndDate: '2030-01-01',
      startDate: '2026-08-01',
      rules,
      knownCandidateSimulation: strategy.winningCandidate!.knownSimulation,
    })
    expect(identical.simulationsExecuted).toBe(0)
    expect(identical.winningCandidate?.simulation).toBe(
      strategy.winningCandidate?.simulation,
    )
    const differentReserveContract = searchReserveAwareRetirementDate({
      inputs: modelInputs,
      accumulationPath,
      projectionEndDate: '2030-01-01',
      startDate: '2026-08-01',
      rules,
      requireFullRetirementCashReserve: false,
      knownCandidateSimulation: strategy.winningCandidate!.knownSimulation,
    })
    expect(differentReserveContract.simulationsExecuted).toBe(1)
    expect(differentReserveContract.winningCandidate?.simulation).not.toBe(
      strategy.winningCandidate?.simulation,
    )
    const minimumFromCore = addCalendarMonths('2026-08-01', modelInputs.assumptions.additionalWorkAfterFireMonths)
    expect(minimumFromCore).toBe('2026-09-01')
    const final = searchReserveAwareRetirementDate({ inputs: modelInputs, accumulationPath, projectionEndDate: '2030-01-01', startDate: minimumFromCore, rules })
    expect(final.candidateMonthsExamined).toEqual(['2026-09-01', '2026-10-01'])
    expect(final.retirementDate).toBe('2026-10-01')
    expect(final.winningCandidate?.simulation.retirementCashReserveFullyFunded).toBe(true)
    const publicResult = calculateFirePlan(modelInputs, { rules, accumulationPathOverride: accumulationPath })
    expect(publicResult.financialIndependenceDate).toBe('2026-08-01')
    expect(publicResult.strategyReadyDate).toBe('2026-08-01')
    expect(publicResult.fireDate).toBe('2026-10-01')
    expect(publicResult.fireDate).not.toBe(minimumFromCore)
    expect((publicResult.assumptionsSummary as { performanceDiagnostics: { reserveAwareCandidateMonthsExamined: string[] } }).performanceDiagnostics.reserveAwareCandidateMonthsExamined)
      .toEqual(['2026-08-01', '2026-09-01', '2026-10-01'])
  }, 30_000)

  it('does not alter normal working accumulation while waiting for reserve readiness', () => {
    const zeroInputs = structuredClone(exampleInputs)
    zeroInputs.assumptions.retirementCashReserveMonths = 0
    const reserveInputs = structuredClone(exampleInputs)
    reserveInputs.assumptions.retirementCashReserveMonths = 48
    const projectionStartDate = getProjectionStartMonth(zeroInputs.asOfDate)
    const projectionEndDate = getMonthTargetAgeReached(
      zeroInputs.people[1]!.dateOfBirth,
      zeroInputs.assumptions.targetAge,
    )
    const zeroPath = buildWorkingAccumulationPath({
      inputs: zeroInputs,
      projectionStartDate,
      projectionEndDate,
      rules: createProjectedAustralianRuleRepository(zeroInputs.assumptions.inflation),
    })
    const reservePath = buildWorkingAccumulationPath({
      inputs: reserveInputs,
      projectionStartDate,
      projectionEndDate,
      rules: createProjectedAustralianRuleRepository(reserveInputs.assumptions.inflation),
    })
    expect(reservePath).toEqual(zeroPath)
  })

  it('exposes the reserve separately in the base projection and includes it in combined cash', () => {
    const modelInputs = structuredClone(exampleInputs)
    modelInputs.assumptions.retirementCashReserveMonths = 48
    const result = calculateFirePlan(modelInputs)
    const workingMonths = result.projection.filter(({ hasRetired }) => !hasRetired)
    const firstRetiredMonth = result.projection.find(({ hasRetired }) => hasRetired)!

    expect(workingMonths.every(({ retirementCashReserveReal }) => retirementCashReserveReal === 0)).toBe(true)
    expect(firstRetiredMonth.retirementCashReserveReal).toBeGreaterThan(0)
    expect(firstRetiredMonth.cashReservesReal).toBeCloseTo(
      firstRetiredMonth.ringfencedOffsetEmergencyCashReal +
        firstRetiredMonth.mortgageExcessOffsetReal +
        firstRetiredMonth.retirementCashReserveReal,
      8,
    )
    expect(result.projectedEndingBalanceAtFireReal).toBeCloseTo(
      result.projection.at(-1)!.totalInvestableAssetsReal,
      8,
    )
  }, 10_000)
})
