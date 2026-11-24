import { describe, expect, it } from 'vitest'

import {
  solveAuthoritativeCapitalRequirement,
} from '../../src/model/authoritativeCapitalRequirement'
import { calculateFireCapitalRequirement } from '../../src/model/fireCapitalRequirement'
import { reconcileFireCapitalRequirement } from '../../src/model/fireCapitalRequirement'
import { toAsOfReal } from '../../src/model/money'
import { simulateRetirement, type RetirementStartingState } from '../../src/model/retirementSimulation'
import type { FireInputs, PersonInputs } from '../../src/types/inputs'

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

function inputs(args: {
  people?: PersonInputs[]
  expensesAnnual?: number
  returnRate?: number
  incomeShare?: number
  franking?: number
  targetEnding?: number
  ownership?: Record<string, number>
} = {}): FireInputs {
  const people = args.people ?? [person('owner')]
  return {
    asOfDate: '2026-07-01',
    household: {
      relationshipStatus: people.length === 1 ? 'single' : 'couple',
      homeownership: 'homeowner',
      assumeAgePensionResidenceEligible: false,
    },
    assumptions: {
      inflation: 0,
      nonSuperNominalReturnAfterFeesBeforeTax: args.returnRate ?? 0,
      superNominalReturnAfterFeesBeforeTax: 0,
      incomeReturnShare: args.incomeShare ?? 0,
      frankingCreditRate: args.franking ?? 0,
      targetAge: 100,
      targetEndingBalanceReal: args.targetEnding ?? 0,
      additionalWorkAfterFireMonths: 0,
      retirementCashReserveMonths: 0,
    },
    people,
    nonSuper: {
      balance: 0,
      ownershipShareByPerson:
        args.ownership ??
        Object.fromEntries(people.map(({ id }) => [id, 1 / people.length])),
      futureAdditionsOwnershipShareByPerson:
        Object.fromEntries(people.map(({ id }) => [id, 1 / people.length])),
    },
    expenses: args.expensesAnnual === undefined
      ? []
      : [{ id: 'living', name: 'Living', annualAmount: args.expensesAnnual }],
    debts: [],
  }
}

function state(
  balances: Record<string, number>,
  superByPerson: Record<string, number> = {},
): RetirementStartingState {
  const total = Object.values(balances).reduce((sum, value) => sum + value, 0)
  return {
    nonSuperInvestmentsBalanceNominal: total,
    nonSuperBalanceByPersonNominal: { ...balances },
    people: Object.keys(balances).map((personId) => ({
      personId,
      accumulationSuperBalanceNominal: superByPerson[personId] ?? 0,
      retirementPhaseSuperBalanceNominal: 0,
      retirementPhaseCommenced: false,
    })),
    debts: [],
  }
}

function simulateAt(
  modelInputs: FireInputs,
  startingState: RetirementStartingState,
  total: number,
  shares: Record<string, number>,
  end = '2026-07-01',
  start = '2026-07-01',
) {
  return simulateRetirement({
    inputs: modelInputs,
    retirementStartDate: start,
    projectionEndDate: end,
    startingState: {
      ...startingState,
      nonSuperInvestmentsBalanceNominal: total,
      nonSuperBalanceByPersonNominal: Object.fromEntries(
        Object.entries(shares).map(([id, share]) => [id, total * share]),
      ),
      people: startingState.people.map((value) => ({ ...value })),
      debts: startingState.debts.map((value) => ({ ...value })),
    },
    nonSuperTaxation: 'person_progressive_ytd',
  })
}

describe('authoritative candidate-start capital requirement', () => {
  it('reuses an already-known feasible actual candidate without changing the solved boundary', () => {
    const modelInputs = inputs({ expensesAnnual: 1_200 })
    const startingState = state({ owner: 1_000 })
    const request = {
      inputs: modelInputs,
      retirementStartDate: '2026-07-01' as const,
      projectionEndDate: '2026-07-01' as const,
      retirementStartingState: startingState,
    }
    const baseline = solveAuthoritativeCapitalRequirement(request)
    const knownFeasible = simulateAt(
      modelInputs,
      startingState,
      1_000,
      { owner: 1 },
    )
    const seeded = solveAuthoritativeCapitalRequirement({
      ...request,
      knownFeasibleActualCandidate: {
        inputs: modelInputs,
        retirementStartDate: '2026-07-01',
        projectionEndDate: '2026-07-01',
        retirementStartingState: startingState,
        simulation: knownFeasible,
      },
    })

    expect(seeded).toEqual({
      ...baseline,
      simulationsExecuted: baseline.simulationsExecuted - 1,
    })
    const mismatchedState = solveAuthoritativeCapitalRequirement({
      ...request,
      knownFeasibleActualCandidate: {
        inputs: modelInputs,
        retirementStartDate: '2026-07-01',
        projectionEndDate: '2026-07-01',
        retirementStartingState: { ...startingState },
        simulation: knownFeasible,
      },
    })
    expect(mismatchedState).toEqual(baseline)
  })

  it('finds a deterministic feasible boundary with an infeasible lower bracket', () => {
    const modelInputs = inputs({ expensesAnnual: 1_200 })
    const startingState = state({ owner: 1_000 })
    const result = solveAuthoritativeCapitalRequirement({
      inputs: modelInputs,
      retirementStartDate: '2026-07-01',
      projectionEndDate: '2026-07-01',
      retirementStartingState: startingState,
    })

    expect(Math.abs(
      result.requiredAccessibleCapitalAtRetirementNominal - 100,
    )).toBeLessThanOrEqual(result.toleranceNominal)
    expect(result.simulationAtRequiredCapital.feasible).toBe(true)
    expect(result.lowerInfeasibleBoundNominal).not.toBeNull()
    expect(
      simulateAt(
        modelInputs,
        startingState,
        result.lowerInfeasibleBoundNominal!,
        { owner: 1 },
      ).feasible,
    ).toBe(false)
    expect(
      result.upperFeasibleBoundNominal - result.lowerInfeasibleBoundNominal!,
    ).toBeLessThanOrEqual(result.toleranceNominal)
    const analytical = calculateFireCapitalRequirement({
      inputs: modelInputs,
      candidateRetirementMonth: '2026-07-01',
      projectionEndDate: '2026-07-01',
      retirementStartingState: startingState,
    })
    expect(Math.abs(
      result.requiredAccessibleCapitalAtRetirementNominal -
        analytical.analyticalTotalRequiredAccessibleCapitalAtFireNominal,
    )).toBeLessThanOrEqual(result.toleranceNominal)
  })

  it('preserves evolved couple ownership and uses the future owner for a zero candidate', () => {
    const couple = [person('you'), person('partner')]
    const evolvedInputs = inputs({
      people: couple,
      expensesAnnual: 1_200,
      ownership: { you: 0.5, partner: 0.5 },
    })
    const evolvedState = state({ you: 700, partner: 300 })
    const evolvedInput = {
      inputs: evolvedInputs,
      retirementStartDate: '2026-07-01',
      projectionEndDate: '2026-07-01',
      retirementStartingState: evolvedState,
    } as const
    const stateBefore = structuredClone(evolvedState)
    const evolved = solveAuthoritativeCapitalRequirement(evolvedInput)
    expect(solveAuthoritativeCapitalRequirement(evolvedInput)).toEqual(evolved)
    expect(evolvedState).toEqual(stateBefore)
    expect(evolved.requiredOwnerBalancesNominal.you /
      evolved.requiredAccessibleCapitalAtRetirementNominal).toBeCloseTo(0.7, 12)
    expect(evolved.requiredOwnerBalancesNominal.partner /
      evolved.requiredAccessibleCapitalAtRetirementNominal).toBeCloseTo(0.3, 12)
    expect(Object.values(evolved.requiredOwnerBalancesNominal).reduce(
      (sum, value) => sum + value,
      0,
    )).toBeCloseTo(evolved.requiredAccessibleCapitalAtRetirementNominal, 12)

    const fallbackInputs = inputs({
      people: couple,
      expensesAnnual: 1_200,
      ownership: { you: 0.25, partner: 0.75 },
    })
    const fallback = solveAuthoritativeCapitalRequirement({
      inputs: fallbackInputs,
      retirementStartDate: '2026-07-01',
      projectionEndDate: '2026-07-01',
      retirementStartingState: state({ you: 0, partner: 0 }),
    })
    expect(fallback.requiredOwnerBalancesNominal.you /
      fallback.requiredAccessibleCapitalAtRetirementNominal).toBeCloseTo(0.5, 12)
    expect(fallback.requiredOwnerBalancesNominal.partner /
      fallback.requiredAccessibleCapitalAtRetirementNominal).toBeCloseTo(0.5, 12)
  })

  it('agrees with an independent fine scan around a simple boundary', () => {
    const modelInputs = inputs({ expensesAnnual: 1_200, targetEnding: 50 })
    const startingState = state({ owner: 1_000 })
    const solved = solveAuthoritativeCapitalRequirement({
      inputs: modelInputs,
      retirementStartDate: '2026-07-01',
      projectionEndDate: '2026-07-01',
      retirementStartingState: startingState,
    })
    let firstPassing = Number.NaN
    for (let capital = 145; capital <= 155; capital += 0.25) {
      if (simulateAt(modelInputs, startingState, capital, { owner: 1 }).feasible) {
        firstPassing = capital
        break
      }
    }
    expect(firstPassing).toBe(150)
    expect(Math.abs(solved.requiredAccessibleCapitalAtRetirementNominal - firstPassing))
      .toBeLessThanOrEqual(solved.toleranceNominal)
  })

  it('converts a future nominal boundary with the existing month convention', () => {
    const modelInputs = inputs({ expensesAnnual: 1_200 })
    modelInputs.assumptions.inflation = 0.1
    const startingState = state({ owner: 1_000 })
    const authoritative = solveAuthoritativeCapitalRequirement({
      inputs: modelInputs,
      retirementStartDate: '2027-01-01',
      projectionEndDate: '2027-01-01',
      retirementStartingState: startingState,
    })
    const analytical = calculateFireCapitalRequirement({
      inputs: modelInputs,
      candidateRetirementMonth: '2027-01-01',
      projectionEndDate: '2027-01-01',
      retirementStartingState: startingState,
    })
    const expectedReal = toAsOfReal(
      authoritative.requiredAccessibleCapitalAtRetirementNominal,
      0.5,
      0.1,
    )
    const reconciled = reconcileFireCapitalRequirement(
      analytical,
      authoritative.requiredAccessibleCapitalAtRetirementNominal,
      expectedReal,
    )
    expect(reconciled.totalRequiredAccessibleCapitalAtFireReal).toBe(expectedReal)
    expect(
      reconciled.analyticalTotalRequiredAccessibleCapitalAtFireReal +
        reconciled.simulationAdjustmentReal,
    ).toBe(expectedReal)
  })

  it('keeps the analytical estimate independent from the authoritative solve', () => {
    const modelInputs = inputs({
      expensesAnnual: 24_000,
      returnRate: 0.08,
      incomeShare: 1,
      franking: 0.8,
    })
    const startingState = state({ owner: 500_000 })
    const analytical = calculateFireCapitalRequirement({
      inputs: modelInputs,
      candidateRetirementMonth: '2026-07-01',
      projectionEndDate: '2027-06-01',
      retirementStartingState: startingState,
    })
    const authoritative = solveAuthoritativeCapitalRequirement({
      inputs: modelInputs,
      retirementStartDate: '2026-07-01',
      projectionEndDate: '2027-06-01',
      retirementStartingState: startingState,
    })
    expect(authoritative.requiredAccessibleCapitalAtRetirementNominal).not.toBe(
      analytical.analyticalTotalRequiredAccessibleCapitalAtFireNominal,
    )
    expect(
      authoritative.requiredAccessibleCapitalAtRetirementNominal -
        analytical.analyticalTotalRequiredAccessibleCapitalAtFireNominal,
    ).toBeLessThan(0)
    expect(authoritative.simulationAtRequiredCapital.feasible).toBe(true)
    expect(simulateAt(
      modelInputs,
      startingState,
      authoritative.lowerInfeasibleBoundNominal!,
      { owner: 1 },
      '2027-06-01',
    ).feasible).toBe(false)
  })

  it('produces a positive adjustment for a tax-paying large portfolio', () => {
    const modelInputs = inputs({
      expensesAnnual: 120_000,
      returnRate: 0.08,
      incomeShare: 1,
      franking: 0,
      targetEnding: 1_000_000,
    })
    const startingState = state({ owner: 5_000_000 })
    const analytical = calculateFireCapitalRequirement({
      inputs: modelInputs,
      candidateRetirementMonth: '2026-07-01',
      projectionEndDate: '2028-06-01',
      retirementStartingState: startingState,
    })
    const authoritative = solveAuthoritativeCapitalRequirement({
      inputs: modelInputs,
      retirementStartDate: '2026-07-01',
      projectionEndDate: '2028-06-01',
      retirementStartingState: startingState,
    })
    expect(
      authoritative.requiredAccessibleCapitalAtRetirementNominal -
        analytical.analyticalTotalRequiredAccessibleCapitalAtFireNominal,
    ).toBeGreaterThan(0)
    expect(authoritative.simulationAtRequiredCapital.feasible).toBe(true)
    expect(simulateAt(
      modelInputs,
      startingState,
      authoritative.lowerInfeasibleBoundNominal!,
      { owner: 1 },
      '2028-06-01',
    ).feasible).toBe(false)
  })

  it('includes both continue-repayment and retirement-payoff transitions', () => {
    const continueInputs = inputs({ expensesAnnual: 1_200 })
    continueInputs.debts = [{
      id: 'home', name: 'Home', type: 'mortgage',
      currentPrincipalBalance: 1_000,
      scheduledMonthlyRepaymentExcludingFees: 110,
      annualInterestRate: 0.12,
      annualFees: 120,
      repaymentType: 'principalAndInterest',
      currentOffsetBalance: 0,
      minimumRingfencedOffsetBalance: 0,
      prioritiseOffsetDuringAccumulation: false,
      mortgageAtRetirement: 'continue_repayments',
    }]
    const continueState = state({ owner: 2_000 })
    continueState.debts = [{
      debtId: 'home',
      principalBalanceNominal: 1_000,
      mortgageExcessOffsetNominal: 0,
    }]
    const continued = solveAuthoritativeCapitalRequirement({
      inputs: continueInputs,
      retirementStartDate: '2026-07-01',
      projectionEndDate: '2026-07-01',
      retirementStartingState: continueState,
    })
    expect(Math.abs(
      continued.requiredAccessibleCapitalAtRetirementNominal - 220,
    )).toBeLessThanOrEqual(continued.toleranceNominal)

    const payoffInputs = structuredClone(continueInputs)
    payoffInputs.debts[0]!.mortgageAtRetirement = 'pay_off'
    payoffInputs.debts[0]!.prioritiseOffsetDuringAccumulation = true
    payoffInputs.debts[0]!.currentOffsetBalance = 300
    const payoffState = structuredClone(continueState)
    payoffState.debts[0]!.mortgageExcessOffsetNominal = 300
    const paidOff = solveAuthoritativeCapitalRequirement({
      inputs: payoffInputs,
      retirementStartDate: '2026-07-01',
      projectionEndDate: '2026-07-01',
      retirementStartingState: payoffState,
    })
    expect(Math.abs(
      paidOff.requiredAccessibleCapitalAtRetirementNominal - 800,
    )).toBeLessThanOrEqual(paidOff.toleranceNominal)
  })

  it('keeps couple tax outcomes sensitive to the evolved ownership ray', () => {
    const couple = [person('you'), person('partner')]
    const modelInputs = inputs({
      people: couple,
      expensesAnnual: 120_000,
      returnRate: 0.08,
      incomeShare: 1,
      ownership: { you: 0.5, partner: 0.5 },
      targetEnding: 1_000_000,
    })
    const asymmetric = solveAuthoritativeCapitalRequirement({
      inputs: modelInputs,
      retirementStartDate: '2026-07-01',
      projectionEndDate: '2028-06-01',
      retirementStartingState: state({ you: 4_500_000, partner: 500_000 }),
    })
    const evenlyOwned = solveAuthoritativeCapitalRequirement({
      inputs: modelInputs,
      retirementStartDate: '2026-07-01',
      projectionEndDate: '2028-06-01',
      retirementStartingState: state({ you: 2_500_000, partner: 2_500_000 }),
    })
    expect(asymmetric.requiredAccessibleCapitalAtRetirementNominal).toBeGreaterThan(
      evenlyOwned.requiredAccessibleCapitalAtRetirementNominal,
    )
    expect(asymmetric.simulationAtRequiredCapital.feasible).toBe(true)
    expect(simulateAt(
      modelInputs,
      state({ you: 4_500_000, partner: 500_000 }),
      asymmetric.lowerInfeasibleBoundNominal!,
      { you: 0.9, partner: 0.1 },
      '2028-06-01',
    ).feasible).toBe(false)
  })

  it('reruns Age Pension assets and deeming outcomes for each trial capital', () => {
    const modelInputs = inputs({ expensesAnnual: 36_000, returnRate: 0.05, incomeShare: 0.5 })
    modelInputs.household.assumeAgePensionResidenceEligible = true
    const startingState = state({ owner: 2_000_000 })
    const lowerCapital = simulateAt(
      modelInputs,
      startingState,
      100_000,
      { owner: 1 },
    )
    const higherCapital = simulateAt(
      modelInputs,
      startingState,
      1_000_000,
      { owner: 1 },
    )
    expect(lowerCapital.months[0]!.agePensionIncomeNominal).toBeGreaterThan(
      higherCapital.months[0]!.agePensionIncomeNominal,
    )
  })

  it('finds no feasible-to-infeasible reversal across supported threshold sweeps', () => {
    const scenarios: Array<{
      name: string
      inputs: FireInputs
      state: RetirementStartingState
      start?: string
      end?: string
    }> = []
    const single = inputs({ expensesAnnual: 24_000, returnRate: 0.08, incomeShare: 1 })
    scenarios.push({ name: 'single tax and Medicare thresholds', inputs: single, state: state({ owner: 3_000_000 }), end: '2027-06-01' })

    const couplePeople = [person('high'), person('low')]
    const asymmetric = inputs({ people: couplePeople, expensesAnnual: 36_000, returnRate: 0.08, incomeShare: 1, ownership: { high: 0.9, low: 0.1 } })
    scenarios.push({ name: 'couple asymmetric ownership', inputs: asymmetric, state: state({ high: 2_700_000, low: 300_000 }), end: '2027-06-01' })

    const highFranking = inputs({ expensesAnnual: 24_000, returnRate: 0.08, incomeShare: 1, franking: 0.8 })
    scenarios.push({ name: 'high franking', inputs: highFranking, state: state({ owner: 3_000_000 }), end: '2027-06-01' })
    scenarios.push({ name: 'partial first FY', inputs: single, state: state({ owner: 3_000_000 }), start: '2026-10-01', end: '2027-09-01' })

    const negativeReturn = inputs({ expensesAnnual: 24_000, returnRate: -0.1, incomeShare: 0.35, franking: 0.8 })
    scenarios.push({ name: 'negative return', inputs: negativeReturn, state: state({ owner: 3_000_000 }), end: '2027-06-01' })

    const pension = inputs({ expensesAnnual: 36_000, returnRate: 0.05, incomeShare: 0.5 })
    pension.household.assumeAgePensionResidenceEligible = true
    scenarios.push({ name: 'Age Pension assets and deeming thresholds', inputs: pension, state: state({ owner: 3_000_000 }), end: '2027-06-01' })

    const superTransitionPeople = [person('older', '1960-01-01'), person('younger', '1967-01-15')]
    const superTransition = inputs({ people: superTransitionPeople, expensesAnnual: 36_000, returnRate: 0.05 })
    scenarios.push({ name: 'first and later super access', inputs: superTransition, state: state({ older: 1_500_000, younger: 1_500_000 }, { older: 200_000, younger: 500_000 }), end: '2028-02-01' })

    const target = inputs({ expensesAnnual: 24_000, returnRate: 0.05, targetEnding: 500_000 })
    scenarios.push({ name: 'target ending balance', inputs: target, state: state({ owner: 3_000_000 }), end: '2027-06-01' })

    const continuedMortgage = inputs({ expensesAnnual: 24_000, returnRate: 0.05 })
    continuedMortgage.debts = [{
      id: 'home', name: 'Home', type: 'mortgage',
      currentPrincipalBalance: 300_000,
      scheduledMonthlyRepaymentExcludingFees: 2_000,
      annualInterestRate: 0.06,
      annualFees: 120,
      repaymentType: 'principalAndInterest',
      currentOffsetBalance: 20_000,
      minimumRingfencedOffsetBalance: 10_000,
      prioritiseOffsetDuringAccumulation: false,
      mortgageAtRetirement: 'continue_repayments',
    }]
    const mortgageState = state({ owner: 3_000_000 })
    mortgageState.debts = [{ debtId: 'home', principalBalanceNominal: 300_000, mortgageExcessOffsetNominal: 10_000 }]
    scenarios.push({ name: 'mortgage continue', inputs: continuedMortgage, state: mortgageState, end: '2027-06-01' })
    const payoffMortgage = structuredClone(continuedMortgage)
    payoffMortgage.debts[0]!.mortgageAtRetirement = 'pay_off'
    payoffMortgage.debts[0]!.prioritiseOffsetDuringAccumulation = true
    scenarios.push({ name: 'mortgage payoff', inputs: payoffMortgage, state: mortgageState, end: '2027-06-01' })

    for (const scenario of scenarios) {
      let hasPassed = false
      for (const capital of [0, 50_000, 100_000, 200_000, 400_000, 600_000, 800_000, 1_000_000, 1_500_000, 2_000_000, 3_000_000, 5_000_000]) {
        const candidate = simulateAt(
          scenario.inputs,
          scenario.state,
          capital,
          Object.fromEntries(
            Object.entries(scenario.state.nonSuperBalanceByPersonNominal!).map(
              ([id, balance]) => [
                id,
                balance /
                  Math.max(1, scenario.state.nonSuperInvestmentsBalanceNominal),
              ],
            ),
          ),
          scenario.end,
          scenario.start,
        )
        if (hasPassed) {
          expect(candidate.feasible, `${scenario.name} reversed at ${capital}`).toBe(true)
        }
        hasPassed ||= candidate.feasible
      }
    }
  })
})
