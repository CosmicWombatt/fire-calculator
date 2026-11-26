import { performance } from 'node:perf_hooks'

import { describe, expect, it, vi } from 'vitest'

import * as retirementSale from '../../src/model/fireRetirementSale'
import { buildRetirementProjectionLedger } from '../../src/model/retirementProjectionLedger'

import { addCalendarMonths } from '../../src/model/dates'
import { annualRateComponentToMonthly, resolveRetiredNonSuperMonthlyReturn } from '../../src/model/nonSuperReturnSchedule'
import {
  simulateRetirement,
  type RetirementSimulationOptions,
} from '../../src/model/retirementSimulation'
import { annualEffectiveRateToMonthly } from '../../src/model/returns'
import type { FireInputs, MortgageInput, PersonInputs } from '../../src/types/inputs'

function person(id: string, dateOfBirth = '1950-01-01'): PersonInputs {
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

function mortgage(overrides: Partial<MortgageInput> = {}): MortgageInput {
  return {
    id: 'mortgage',
    name: 'Mortgage',
    type: 'mortgage',
    currentPrincipalBalance: 10_000,
    currentOffsetBalance: 0,
    scheduledMonthlyRepaymentExcludingFees: 100,
    annualInterestRate: 0.06,
    annualFees: 0,
    repaymentType: 'principalAndInterest',
    minimumRingfencedOffsetBalance: 0,
    prioritiseOffsetDuringAccumulation: overrides.mortgageAtRetirement === 'pay_off',
    mortgageAtRetirement: 'continue_repayments',
    ...overrides,
  }
}

function options(args: {
  balances?: Readonly<Record<string, number>>
  start?: `${number}-${number}-${number}`
  months?: number
  annualReturn?: number
  incomeShare?: number
  franking?: number
  inflation?: number
  expensesAnnual?: number
  targetEndingBalance?: number
  pensionEligible?: boolean
  superByPerson?: Readonly<Record<string, number>>
  debts?: readonly MortgageInput[]
  reserveMonths?: number
  openingGain?: number
} = {}): RetirementSimulationOptions {
  const balances = args.balances ?? { owner: 100_000 }
  const people = Object.keys(balances).map((id) => person(id))
  const total = Object.values(balances).reduce((sum, value) => sum + value, 0)
  const start = args.start ?? '2026-08-01'
  const months = args.months ?? 1
  const debts = [...(args.debts ?? [])]
  const inputs: FireInputs = {
    asOfDate: start,
    household: {
      relationshipStatus: people.length === 1 ? 'single' : 'couple',
      homeownership: 'homeowner',
      assumeAgePensionResidenceEligible: args.pensionEligible ?? false,
    },
    assumptions: {
      inflation: args.inflation ?? 0.025,
      nonSuperNominalReturnAfterFeesBeforeTax: args.annualReturn ?? 0.08,
      superNominalReturnAfterFeesBeforeTax: 0,
      incomeReturnShare: args.incomeShare ?? 0.35,
      frankingCreditRate: args.franking ?? 0.3,
      targetAge: 100,
      targetEndingBalanceReal: args.targetEndingBalance ?? 0,
      additionalWorkAfterFireMonths: 0,
      retirementCashReserveMonths: args.reserveMonths ?? 0,
    },
    people,
    nonSuper: {
      balance: total,
      ...(args.openingGain === undefined
        ? {}
        : { currentUnrealisedCapitalGain: args.openingGain }),
      ownershipShareByPerson: Object.fromEntries(
        people.map(({ id }) => [id, 1 / people.length]),
      ),
      futureAdditionsOwnershipShareByPerson: Object.fromEntries(
        people.map(({ id }) => [id, 1 / people.length]),
      ),
    },
    expenses:
      args.expensesAnnual === undefined
        ? []
        : [{ id: 'living', name: 'Living', annualAmount: args.expensesAnnual }],
    debts,
  }
  return {
    inputs,
    retirementStartDate: start,
    projectionEndDate: addCalendarMonths(start, months - 1),
    startingState: {
      nonSuperInvestmentsBalanceNominal: total,
      nonSuperBalanceByPersonNominal: balances,
      people: people.map(({ id }) => ({
        personId: id,
        accumulationSuperBalanceNominal: args.superByPerson?.[id] ?? 0,
        retirementPhaseSuperBalanceNominal: 0,
        retirementPhaseCommenced: false,
      })),
      debts: debts.map((debt) => ({
        debtId: debt.id,
        principalBalanceNominal: debt.currentPrincipalBalance,
      })),
    },
  }
}

function progressive(args: Parameters<typeof options>[0] = {}) {
  return simulateRetirement({
    ...options(args),
    nonSuperTaxation: 'person_progressive_ytd',
  })
}

describe('active person-progressive retirement taxation', () => {
  it('leaves no-withdrawal paths unchanged until opening-cohort units are sold', () => {
    const zero = progressive({
      balances: { owner: 100_000 },
      annualReturn: 0,
      incomeShare: 0,
    })
    const gain = progressive({
      balances: { owner: 100_000 },
      openingGain: 50_000,
      annualReturn: 0,
      incomeShare: 0,
    })
    expect(gain.months[0]!.closingNonSuperBalanceNominal).toBe(
      zero.months[0]!.closingNonSuperBalanceNominal,
    )
    expect(gain.months[0]!.nonSuperInvestmentReturnNominal).toBe(
      zero.months[0]!.nonSuperInvestmentReturnNominal,
    )
  })

  it('grosses up a normal living-expense sale only when opening gain exists', () => {
    const zero = progressive({
      balances: { owner: 100_000 },
      expensesAnnual: 12_000,
      annualReturn: 0,
      incomeShare: 0,
    }).months[0]!
    const gain = progressive({
      balances: { owner: 100_000 },
      openingGain: 50_000,
      expensesAnnual: 12_000,
      annualReturn: 0,
      incomeShare: 0,
    }).months[0]!
    expect(zero.amountFundedByWithdrawalsNominal).toBe(1_000)
    expect(gain.amountFundedByWithdrawalsNominal).toBeCloseTo(1_000, 8)
    expect(gain.grossPortfolioWithdrawalsNominal).toBeGreaterThan(
      zero.grossPortfolioWithdrawalsNominal,
    )
    expect(gain.closingNonSuperBalanceNominal).toBeLessThan(
      zero.closingNonSuperBalanceNominal,
    )
  })

  it('uses after-CGT depletion before falling back to accessible super', () => {
    const month = progressive({
      balances: { owner: 1_000 },
      openingGain: 500,
      superByPerson: { owner: 5_000 },
      expensesAnnual: 24_000,
      annualReturn: 0,
      incomeShare: 0,
    }).months[0]!
    expect(month.closingNonSuperBalanceNominal).toBe(0)
    expect(month.amountFundedByWithdrawalsNominal).toBe(2_000)
    expect(month.withdrawals).toEqual([
      { accountType: 'non_super', amount: 1_000 },
      expect.objectContaining({
        accountType: 'retirement_phase_super',
        amount: 1_150,
      }),
    ])
  })

  it('grosses up the retirement reserve and opening mortgage payoff centrally', () => {
    const reserveOptions = options({
      balances: { owner: 100_000 },
      openingGain: 50_000,
      expensesAnnual: 12_000,
      reserveMonths: 12,
      annualReturn: 0,
      incomeShare: 0,
    })
    const reserveMonth = simulateRetirement({
      ...reserveOptions,
      nonSuperTaxation: 'person_progressive_ytd',
      requireFullRetirementCashReserve: true,
    }).months[0]!
    expect(reserveMonth.openingRetirementCashReserveNominal).toBeCloseTo(12_000, 8)
    expect(reserveMonth.openingNonSuperBalanceNominal - Object.values(
      reserveMonth.returnBearingOpeningNonSuperBalanceByPersonNominal,
    ).reduce((sum, value) => sum + value, 0))
      .toBeGreaterThan(12_000)

    const payoffDebt = mortgage({
      currentPrincipalBalance: 10_000,
      mortgageAtRetirement: 'pay_off',
    })
    const payoffMonth = progressive({
      balances: { owner: 100_000 },
      openingGain: 50_000,
      debts: [payoffDebt],
      annualReturn: 0,
      incomeShare: 0,
    }).months[0]!
    expect(payoffMonth.openingMortgagePayoffFundedNominal).toBeCloseTo(10_000, 8)
    expect(payoffMonth.openingNonSuperBalanceNominal - Object.values(
      payoffMonth.returnBearingOpeningNonSuperBalanceByPersonNominal,
    ).reduce((sum, value) => sum + value, 0))
      .toBeGreaterThan(10_000)
  })

  it('rejects a reserve that non-super can fund only before its opening-gain tax', () => {
    const result = simulateRetirement({
      ...options({
        balances: { owner: 1_000 },
        superByPerson: { owner: 5_000 },
        openingGain: 1_000,
        expensesAnnual: 11_400,
        reserveMonths: 1,
        annualReturn: 0,
        incomeShare: 0,
      }),
      nonSuperTaxation: 'person_progressive_ytd',
      requireFullRetirementCashReserve: true,
    })
    expect(result.months[0]!.people[0]!.superAccessibleAtOpening).toBe(true)
    expect(result.targetRetirementCashReserveAtFireNominal).toBe(950)
    expect(result.openingRetirementCashReserveAtFireNominal).toBeLessThan(950)
    expect(result.months[0]!.openingReserveUnfundedNominal).toBeGreaterThan(0)
    expect(result.retirementCashReserveFullyFunded).toBe(false)
    expect(result.feasible).toBe(false)
  })

  // Defect found in M5 T3b and fixed: the first progressive-tax loop now keeps a non-super fallback draw.
  it('reconciles non-super when the first progressive-tax loop takes a non-super fallback', () => {
    const plan = retirementSale.planFireRetirementNonSuperSale
    // Force the sale planner to leave the bill to the withdrawal fallback.
    // The original planner still creates the valid zero-sale plan and state.
    const sale = vi.spyOn(retirementSale, 'planFireRetirementNonSuperSale')
      .mockImplementation((state, requestedCash, owner, evaluateTax) => {
        const partial = plan(state, 0, owner, evaluateTax)
        return Object.assign(partial, {
          requestedNetCashNominal: requestedCash,
          unfundedNetCashNominal: requestedCash,
          totalExternalFundingNeedNominal: requestedCash,
        })
      })

    try {
      const month = simulateRetirement({
        ...options({
          balances: { owner: 10_000_000 },
          annualReturn: 0.1,
          incomeShare: 1,
          franking: 0,
        }),
        nonSuperTaxation: 'person_progressive_ytd',
        recordProjectionLedger: true,
      }).months[0]!
      const tax = month.progressiveTaxApplicationByPerson.owner!
      expect(tax.monthlySettlementNominal).toBeGreaterThan(0)
      expect(tax.fundedByOwnerNonSuperNominal).toBe(0)
      expect(month.progressiveTaxFundingWithdrawals).toEqual([
        { accountType: 'non_super', amount: tax.monthlySettlementNominal },
      ])

      const { openingNominal, flowsNominal, closingNominal } = buildRetirementProjectionLedger(month).nonSuperByPerson.owner!
      expect(flowsNominal.investmentTax).toBeCloseTo(-tax.monthlySettlementNominal, 6)
      const reconciled = openingNominal + Object.values(flowsNominal).reduce((sum, value) => sum + value, 0)
      expect(Math.abs(reconciled - closingNominal)).toBeLessThanOrEqual(1e-6 * Math.max(1, Math.abs(closingNominal)))
    } finally {
      sale.mockRestore()
    }
  })

  it('applies opening-gain sale CGT to Expected and stressed SOR sales', () => {
    const run = (openingGain: number, scenario: 'expected' | 'market_crash') => {
      const modelOptions = options({
        balances: { owner: 100_000 },
        openingGain,
        expensesAnnual: 12_000,
        annualReturn: 0,
        incomeShare: 0,
      })
      return simulateRetirement({
        ...modelOptions,
        ...(scenario === 'expected'
          ? { nonSuperTaxation: 'person_progressive_ytd' as const }
          : { sequenceOfReturnsScenario: scenario }),
      }).months[0]!
    }
    expect(run(50_000, 'expected').grossPortfolioWithdrawalsNominal)
      .toBeGreaterThan(run(0, 'expected').grossPortfolioWithdrawalsNominal)
    const stressedGain = run(50_000, 'market_crash')
    const stressedZero = run(0, 'market_crash')
    expect(stressedGain.progressiveInvestmentTax).toBeNull()
    expect(stressedGain.grossPortfolioWithdrawalsNominal)
      .toBeGreaterThan(stressedZero.grossPortfolioWithdrawalsNominal)
  })

  it('defaults to legacy and preserves the explicit legacy result exactly', () => {
    const omitted = simulateRetirement(options({ balances: { owner: 2_000_000 }, months: 12 }))
    const explicit = simulateRetirement({
      ...options({ balances: { owner: 2_000_000 }, months: 12 }),
      nonSuperTaxation: 'legacy_effective_return',
    })

    expect(omitted).toEqual(explicit)
    expect(omitted.months.every((month) => month.progressiveInvestmentTax === null)).toBe(true)
  })

  it('removes ordinary personal tax from market return but retains continuous CGT drag', () => {
    const modelOptions = options({ annualReturn: 0.08, incomeShare: 0.35, inflation: 0.025 })
    const detail = resolveRetiredNonSuperMonthlyReturn(
      modelOptions.inputs,
      modelOptions.retirementStartDate,
    )
    const expectedAnnualCgtDrag = (0.08 * 0.65 - 0.025) * 0.3
    const expectedAnnualMarketReturn = 0.08 - expectedAnnualCgtDrag

    expect(detail.monthlyProgressiveMarketReturnByPerson.owner).toBeCloseTo(
      annualEffectiveRateToMonthly(expectedAnnualMarketReturn),
      14,
    )
    expect(detail.monthlyProgressiveCgtDragRateByPerson.owner).toBeCloseTo(
      annualRateComponentToMonthly(
        expectedAnnualCgtDrag,
        expectedAnnualMarketReturn,
        annualEffectiveRateToMonthly(expectedAnnualMarketReturn),
      ),
      14,
    )
    expect(progressive({ annualReturn: 0.08 }).months[0]!.nonSuperInvestmentTaxDragNominal).toBe(0)
    expect(progressive({ annualReturn: 0.08 }).months[0]!.estimatedFutureCgtDragNominal).toBeGreaterThan(0)
  })

  it('does not manufacture distributions, franking, or CGT credits in a negative month', () => {
    const month = progressive({ annualReturn: -0.1, incomeShare: 0.35, franking: 0.8 }).months[0]!
    const tax = month.progressiveInvestmentTax!

    expect(tax.monthlyOrdinaryIncomeRate).toBe(0)
    expect(tax.monthlyCapitalReturnRate).toBeCloseTo(annualEffectiveRateToMonthly(-0.1), 14)
    expect(tax.cashOrdinaryInvestmentIncomeNominal).toBe(0)
    expect(tax.frankingCreditsNominal).toBe(0)
    expect(month.estimatedFutureCgtDragNominal).toBe(0)
    expect(month.nonSuperInvestmentReturnNominal).toBeLessThan(0)
  })

  it('applies each owner settlement and reconciles an asymmetric couple month', () => {
    const month = progressive({
      balances: { high: 2_000_000, low: 100_000 },
      incomeShare: 1,
      franking: 0.3,
    }).months[0]!

    for (const personId of ['high', 'low']) {
      const opening = month.returnBearingOpeningNonSuperBalanceByPersonNominal[personId]!
      const marketReturn = month.nonSuperInvestmentReturnByPersonNominal[personId]!
      const directTaxChange = month.progressiveTaxApplicationByPerson[personId]!
        .ownerNonSuperBalanceChangeNominal
      expect(month.closingNonSuperBalanceByPersonNominal[personId]).toBeCloseTo(
        opening + marketReturn + directTaxChange,
        8,
      )
    }
    expect(month.progressiveInvestmentTax!.byPerson.high!.cashOrdinaryInvestmentIncomeNominal)
      .toBeGreaterThan(month.progressiveInvestmentTax!.byPerson.low!.cashOrdinaryInvestmentIncomeNominal)
    expect(month.closingNonSuperBalanceNominal).toBeCloseTo(
      Object.values(month.closingNonSuperBalanceByPersonNominal).reduce((sum, value) => sum + value, 0),
      10,
    )
  })

  it('reconciles every monthly household balance and applied settlement', () => {
    const result = progressive({
      balances: { high: 900_000, low: 100_000 },
      months: 24,
      expensesAnnual: 36_000,
    })

    for (const month of result.months) {
      const settlement = month.progressiveInvestmentTax!
        .monthlyProgressiveTaxSettlementNominal
      const applied = Object.values(month.progressiveTaxApplicationByPerson)
      expect(applied.every(({ unfundedNominal }) => unfundedNominal === 0)).toBe(true)
      expect(applied.reduce(
        (sum, item) =>
          sum + item.fundedByOwnerNonSuperNominal +
          item.fundedByHouseholdWithdrawalNominal -
          Math.max(0, -item.monthlySettlementNominal),
        0,
      )).toBeCloseTo(settlement, 8)

      const returnBearingOpening = Object.values(
        month.returnBearingOpeningNonSuperBalanceByPersonNominal,
      ).reduce((sum, value) => sum + value, 0)
      const addition = Math.max(0, month.endOfMonthCashSurplusBeforeWithdrawalsNominal)
      const ordinaryNonSuperWithdrawal = month.withdrawals
        .filter(({ accountType }) => accountType === 'non_super')
        .reduce((sum, withdrawal) => sum + withdrawal.amount, 0)
      expect(month.closingNonSuperBalanceNominal).toBeCloseTo(
        returnBearingOpening +
          month.nonSuperInvestmentReturnNominal -
          settlement +
          addition -
          ordinaryNonSuperWithdrawal,
        7,
      )
    }
  })

  it('uses evolved post-tax owner proportions for the subsequent pro-rata withdrawal', () => {
    const result = progressive({
      balances: { high: 2_000_000, low: 100_000 },
      months: 12,
      incomeShare: 1,
      franking: 0,
      expensesAnnual: 120_000,
    })
    const month = result.months.at(-1)!
    const postTaxHigh =
      month.returnBearingOpeningNonSuperBalanceByPersonNominal.high! +
      month.nonSuperInvestmentReturnByPersonNominal.high! +
      month.progressiveTaxApplicationByPerson.high!.ownerNonSuperBalanceChangeNominal
    const postTaxLow =
      month.returnBearingOpeningNonSuperBalanceByPersonNominal.low! +
      month.nonSuperInvestmentReturnByPersonNominal.low! +
      month.progressiveTaxApplicationByPerson.low!.ownerNonSuperBalanceChangeNominal
    const beforeRatio = postTaxHigh / (postTaxHigh + postTaxLow)
    const afterRatio = month.closingNonSuperBalanceByPersonNominal.high! /
      month.closingNonSuperBalanceNominal

    expect(afterRatio).toBeCloseTo(beforeRatio, 12)
    expect(beforeRatio).not.toBeCloseTo(2_000_000 / 2_100_000, 8)
  })

  it('attributes a refund to its owner and compounds it in the next month', () => {
    const result = progressive({ balances: { owner: 50_000 }, months: 2, incomeShare: 1, franking: 0.8 })
    const august = result.months[0]!
    const september = result.months[1]!

    expect(august.progressiveInvestmentTax!.monthlyProgressiveTaxSettlementNominal).toBeLessThan(0)
    expect(august.progressiveTaxApplicationByPerson.owner!.ownerNonSuperBalanceChangeNominal).toBeGreaterThan(0)
    expect(september.returnBearingOpeningNonSuperBalanceByPersonNominal.owner).toBe(
      august.closingNonSuperBalanceByPersonNominal.owner,
    )
    expect(september.progressiveInvestmentTax!.byPerson.owner!.openingNonSuperBalanceNominal).toBe(
      august.closingNonSuperBalanceByPersonNominal.owner,
    )
  })

  it('funds tax beyond the liable owner balance through normal accessible assets', () => {
    const modelOptions = options({
      balances: { owner: 1_000 },
      annualReturn: 1e24,
      incomeShare: 1,
      franking: 0,
      superByPerson: { owner: 50_000 },
    })
    modelOptions.nonSuperTaxation = 'person_progressive_ytd'
    modelOptions.resolveNormalMonthlyReturn = (environment, _month, derived) =>
      environment === 'non_super' ? -0.99 : derived
    const month = simulateRetirement(modelOptions).months[0]!
    const application = month.progressiveTaxApplicationByPerson.owner!

    expect(application.monthlySettlementNominal).toBeGreaterThan(1)
    expect(application.fundedByOwnerNonSuperNominal).toBeCloseTo(10, 10)
    expect(application.fundedByHouseholdWithdrawalNominal).toBeGreaterThan(0)
    expect(application.unfundedNominal).toBe(0)
    expect(month.closingNonSuperBalanceByPersonNominal.owner).toBe(0)
    expect(month.progressiveTaxFundingWithdrawals).toEqual([
      expect.objectContaining({ accountType: 'retirement_phase_super', personId: 'owner' }),
    ])
  })

  it('starts a partial first FY at zero and applies a fresh July settlement', () => {
    const partial = progressive({ start: '2026-08-01', months: 12, balances: { owner: 500_000 } })
    const first = partial.months[0]!
    const june = partial.months[10]!
    const july = partial.months[11]!

    expect(first.progressiveInvestmentTax!.byPerson.owner!.grossedUpInvestmentIncomeYtd).toBeCloseTo(
      first.progressiveInvestmentTax!.grossedUpInvestmentIncomeNominal,
      10,
    )
    expect(june.progressiveInvestmentTax!.financialYearEnding).toBe(2027)
    expect(july.progressiveInvestmentTax!.financialYearEnding).toBe(2028)
    expect(july.progressiveInvestmentTax!.byPerson.owner!.grossedUpInvestmentIncomeYtd).toBeCloseTo(
      july.progressiveInvestmentTax!.grossedUpInvestmentIncomeNominal,
      10,
    )
    expect(july.progressiveTaxApplicationByPerson.owner!.monthlySettlementNominal).toBeCloseTo(
      july.progressiveInvestmentTax!.cumulativeNetInvestmentTaxNominal,
      10,
    )
    expect(july.openingNonSuperBalanceNominal).toBe(june.closingNonSuperBalanceNominal)
  })

  it('uses only balances remaining after retirement payoff and reserve transitions', () => {
    const debt = mortgage({
      currentPrincipalBalance: 10_000,
      mortgageAtRetirement: 'pay_off',
    })
    const result = progressive({
      balances: { owner: 100_000 },
      debts: [debt],
      expensesAnnual: 12_000,
      reserveMonths: 2,
    })
    const rerun = simulateRetirement({
      ...options({
        balances: { owner: 100_000 },
        debts: [debt],
        expensesAnnual: 12_000,
        reserveMonths: 2,
      }),
      nonSuperTaxation: 'person_progressive_ytd',
      requireFullRetirementCashReserve: true,
    })
    const noRequiredReserve = result.months[0]!
    const reserved = rerun.months[0]!

    expect(noRequiredReserve.progressiveInvestmentTax!.byPerson.owner!.openingNonSuperBalanceNominal).toBe(90_000)
    expect(reserved.openingRetirementCashReserveNominal).toBe(2_000)
    expect(reserved.progressiveInvestmentTax!.byPerson.owner!.openingNonSuperBalanceNominal).toBe(88_000)
  })

  it('lets applied tax/refunds alter Age Pension assets before assessment', () => {
    const base = {
      balances: { owner: 500_000 },
      annualReturn: 0.08,
      incomeShare: 1,
      franking: 0.8,
      pensionEligible: true,
    } as const
    const legacy = simulateRetirement(options(base)).months[0]!
    const active = progressive(base).months[0]!

    expect(active.progressiveTaxApplicationByPerson.owner!.ownerNonSuperBalanceChangeNominal).toBeGreaterThan(0)
    expect(active.agePensionIncomeNominal).not.toBe(legacy.agePensionIncomeNominal)
    expect(active.agePensionIncomeNominal).toBeLessThan(legacy.agePensionIncomeNominal)
  })

  it('can change feasibility and target-ending-balance outcomes without changing default authority', () => {
    const scenario = { balances: { owner: 5_000_000 }, months: 12, incomeShare: 1, franking: 0, inflation: 0 }
    const legacyUntargeted = simulateRetirement(options(scenario))
    const progressiveUntargeted = progressive(scenario)
    expect(progressiveUntargeted.endingInvestableAssetsNominal).toBeLessThan(
      legacyUntargeted.endingInvestableAssetsNominal,
    )
    const target = (
      legacyUntargeted.endingInvestableAssetsNominal +
      progressiveUntargeted.endingInvestableAssetsNominal
    ) / 2
    const legacy = simulateRetirement(options({ ...scenario, targetEndingBalance: target }))
    const active = progressive({ ...scenario, targetEndingBalance: target })

    expect(legacy.feasible).toBe(true)
    expect(active.feasible).toBe(false)
    expect(active.targetEndingBalanceMet).toBe(false)
  })

  it('is deterministic, state-isolated, and rejects progressive SOR double taxation', () => {
    const modelOptions = options({ balances: { a: 900_000, b: 100_000 }, months: 24 })
    modelOptions.nonSuperTaxation = 'person_progressive_ytd'
    const first = simulateRetirement(modelOptions)
    const second = simulateRetirement(modelOptions)
    expect(second).toEqual(first)

    const sor = options()
    sor.nonSuperTaxation = 'person_progressive_ytd'
    sor.sequenceOfReturnsScenario = 'market_crash'
    expect(() => simulateRetirement(sor)).toThrow(/not supported for effective-return SOR/)

    const resumed = options({ months: 2 })
    resumed.nonSuperTaxation = 'person_progressive_ytd'
    resumed.simulationStartDate = addCalendarMonths(
      resumed.retirementStartDate,
      1,
    )
    expect(() => simulateRetirement(resumed)).toThrow(/fresh retirement-start FY state/)
  })

  it('audits controlled legacy-versus-progressive financial outcomes', () => {
    const continuingMortgage = mortgage()
    const payoffMortgage = mortgage({ mortgageAtRetirement: 'pay_off' })
    const cases: Array<{
      name: string
      args: NonNullable<Parameters<typeof options>[0]>
    }> = [
      { name: 'small single', args: { balances: { owner: 50_000 }, months: 12 } },
      { name: 'large single', args: { balances: { owner: 5_000_000 }, months: 12 } },
      { name: 'asymmetric couple', args: { balances: { high: 900_000, low: 100_000 }, months: 12 } },
      { name: 'high franking', args: { balances: { owner: 100_000 }, months: 12, franking: 0.8 } },
      { name: 'partial first FY', args: { balances: { owner: 500_000 }, start: '2027-01-01' as const, months: 7 } },
      { name: 'multi-year', args: { balances: { owner: 500_000 }, months: 36, expensesAnnual: 24_000 } },
      { name: 'Age Pension', args: { balances: { owner: 500_000 }, months: 12, pensionEligible: true } },
      { name: 'mortgage continuation', args: { balances: { owner: 500_000 }, months: 12, debts: [continuingMortgage], expensesAnnual: 24_000 } },
      { name: 'mortgage payoff', args: { balances: { owner: 500_000 }, months: 12, debts: [payoffMortgage], expensesAnnual: 24_000 } },
      { name: 'reserve', args: { balances: { owner: 500_000 }, months: 12, expensesAnnual: 24_000, reserveMonths: 2 } },
    ]
    const rows = cases.map(({ name, args }) => {
      const legacyOptions = options(args)
      const activeOptions = options(args)
      activeOptions.nonSuperTaxation = 'person_progressive_ytd'
      if (name === 'reserve') {
        legacyOptions.requireFullRetirementCashReserve = true
        activeOptions.requireFullRetirementCashReserve = true
      }
      const legacy = simulateRetirement(legacyOptions)
      const active = simulateRetirement(activeOptions)
      return {
        scenario: name,
        legacyEnding: Number(legacy.endingInvestableAssetsNominal.toFixed(2)),
        progressiveEnding: Number(active.endingInvestableAssetsNominal.toFixed(2)),
        difference: Number((active.endingInvestableAssetsNominal - legacy.endingInvestableAssetsNominal).toFixed(2)),
        legacyFeasible: legacy.feasible,
        progressiveFeasible: active.feasible,
        cumulativeProgressiveSettlement: Number(active.months.reduce(
          (sum, month) => sum + (month.progressiveInvestmentTax?.monthlyProgressiveTaxSettlementNominal ?? 0),
          0,
        ).toFixed(2)),
      }
    })

    expect(rows.every((row) => Number.isFinite(row.difference))).toBe(true)
    expect(rows.some((row) => row.difference !== 0)).toBe(true)
    console.log('MILESTONE_3_MODE_AUDIT', JSON.stringify(rows))

    const asymmetric = progressive({
      balances: { high: 2_000_000, low: 100_000 },
      start: '2026-07-01',
      months: 12,
      incomeShare: 1,
      franking: 0.3,
    }).months.at(-1)!
    const reset = progressive({
      balances: { owner: 500_000 },
      start: '2027-06-01',
      months: 2,
    }).months
    const insufficientOptions = options({
      balances: { owner: 1_000 },
      annualReturn: 1e24,
      incomeShare: 1,
      franking: 0,
      superByPerson: { owner: 50_000 },
    })
    insufficientOptions.nonSuperTaxation = 'person_progressive_ytd'
    insufficientOptions.resolveNormalMonthlyReturn = (environment, _month, derived) =>
      environment === 'non_super' ? -0.99 : derived
    const insufficient = simulateRetirement(insufficientOptions).months[0]!
    const pensionArgs = {
      balances: { owner: 500_000 },
      annualReturn: 0.08,
      incomeShare: 1,
      franking: 0.8,
      pensionEligible: true,
    }
    const legacyPension = simulateRetirement(options(pensionArgs)).months[0]!
    const activePension = progressive(pensionArgs).months[0]!
    console.log('MILESTONE_3_APPLICATION_AUDIT', JSON.stringify({
      asymmetricJune: Object.fromEntries(['high', 'low'].map((personId) => {
        const tax = asymmetric.progressiveInvestmentTax!.byPerson[personId]!
        const application = asymmetric.progressiveTaxApplicationByPerson[personId]!
        return [personId, {
          ordinaryIncome: Number(tax.cashOrdinaryInvestmentIncomeNominal.toFixed(2)),
          franking: Number(tax.frankingCreditsNominal.toFixed(2)),
          grossedUpIncomeYtd: Number(tax.grossedUpInvestmentIncomeYtd.toFixed(2)),
          cumulativeTax: Number(tax.cumulativeNetInvestmentTaxNominal.toFixed(2)),
          monthlySettlement: Number(application.monthlySettlementNominal.toFixed(2)),
          ownerBalanceChange: Number(application.ownerNonSuperBalanceChangeNominal.toFixed(2)),
          closingBalance: Number(asymmetric.closingNonSuperBalanceByPersonNominal[personId]!.toFixed(2)),
        }]
      })),
      juneJuly: reset.map((month) => ({
        month: month.month,
        financialYearEnding: month.progressiveInvestmentTax!.financialYearEnding,
        grossedUpIncomeYtd: Number(month.progressiveInvestmentTax!.byPerson.owner!.grossedUpInvestmentIncomeYtd.toFixed(2)),
        monthlySettlement: Number(month.progressiveInvestmentTax!.monthlyProgressiveTaxSettlementNominal.toFixed(2)),
        openingBalance: Number(month.openingNonSuperBalanceNominal.toFixed(2)),
        closingBalance: Number(month.closingNonSuperBalanceNominal.toFixed(2)),
      })),
      insufficientOwner: insufficient.progressiveTaxApplicationByPerson.owner,
      agePension: {
        legacy: Number(legacyPension.agePensionIncomeNominal.toFixed(2)),
        progressive: Number(activePension.agePensionIncomeNominal.toFixed(2)),
        appliedRefund: Number(activePension.progressiveTaxApplicationByPerson.owner!.ownerNonSuperBalanceChangeNominal.toFixed(2)),
      },
    }))
  })

  it('benchmarks legacy and active modes on the same retirement workload', () => {
    const base = options({
      balances: { high: 900_000, low: 300_000 },
      months: 360,
      expensesAnnual: 48_000,
      debts: [mortgage()],
      pensionEligible: true,
    })
    const iterationsPerSample = 10
    const run = (mode: 'legacy_effective_return' | 'person_progressive_ytd') => {
      const started = performance.now()
      for (let index = 0; index < iterationsPerSample; index += 1) {
        simulateRetirement({ ...base, nonSuperTaxation: mode })
      }
      return performance.now() - started
    }
    run('legacy_effective_return')
    run('person_progressive_ytd')
    const legacySamples: number[] = []
    const progressiveSamples: number[] = []
    for (let sample = 0; sample < 9; sample += 1) {
      if (sample % 2 === 0) {
        legacySamples.push(run('legacy_effective_return'))
        progressiveSamples.push(run('person_progressive_ytd'))
      } else {
        progressiveSamples.push(run('person_progressive_ytd'))
        legacySamples.push(run('legacy_effective_return'))
      }
    }
    const median = (values: readonly number[]) =>
      [...values].sort((left, right) => left - right)[Math.floor(values.length / 2)]!
    const legacyMs = median(legacySamples)
    const progressiveMs = median(progressiveSamples)
    const pairedPercentageDifferences = legacySamples.map(
      (legacy, index) =>
        ((progressiveSamples[index]! / legacy) - 1) * 100,
    )
    const audit = {
      samples: 9,
      iterationsPerSample,
      monthsPerIteration: 360,
      legacyMedianMs: Number(legacyMs.toFixed(3)),
      progressiveMedianMs: Number(progressiveMs.toFixed(3)),
      medianPairedPercentageDifference: Number(
        median(pairedPercentageDifferences).toFixed(1),
      ),
    }

    expect(legacyMs).toBeGreaterThan(0)
    expect(progressiveMs).toBeGreaterThan(0)
    console.log('MILESTONE_3_MODE_PERFORMANCE', JSON.stringify(audit))
  }, 15_000)
})
