import { describe, expect, it } from 'vitest'
import { exampleInputs } from '../../src/features/calculator/exampleInputs'
import { buildAuthoritativeCapitalTrialState } from '../../src/model/authoritativeCapitalTrialState'
import { solveAuthoritativeCapitalRequirement } from '../../src/model/authoritativeCapitalRequirement'
import type { FireNonSuperState } from '../../src/model/fireInfrastructureState'
import { simulateRetirement, type RetirementStartingState } from '../../src/model/retirementSimulation'

const inputs = () => {
  const result = structuredClone(exampleInputs)
  const [you, partner] = result.people.map(({ id }) => id)
  result.nonSuper.ownershipShareByPerson = { [you!]: 0.6, [partner!]: 0.4 }
  return result
}

function candidate(): RetirementStartingState {
  const modelInputs = inputs()
  const [you, partner] = modelInputs.people.map(({ id }) => id)
  const fireNonSuperState: FireNonSuperState = {
    ordinary: {
      balanceByPersonNominal: { [you!]: 420_000, [partner!]: 280_000 },
      openingGainLinkedMarketValueByPersonNominal: { [you!]: 420_000, [partner!]: 280_000 },
      openingEmbeddedGainRemainingByPersonNominal: { [you!]: 168_000, [partner!]: 112_000 },
    },
    debtRecycled: {
      balanceByPersonNominal: { [you!]: 180_000, [partner!]: 120_000 },
      openingGainLinkedMarketValueByPersonNominal: { [you!]: 180_000, [partner!]: 120_000 },
      openingEmbeddedGainRemainingByPersonNominal: { [you!]: 72_000, [partner!]: 48_000 },
    },
    linkedDebtRecycledMarketValueNominal: 300_000,
    linkedDeductiblePrincipalNominal: 250_000,
    linkedDeductiblePrincipalByPersonNominal: { [you!]: 150_000, [partner!]: 100_000 },
  }
  return {
    nonSuperInvestmentsBalanceNominal: 1_000_000,
    nonSuperBalanceByPersonNominal: { [you!]: 600_000, [partner!]: 400_000 },
    fireNonSuperState,
    people: modelInputs.people.map(({ id }) => ({
      personId: id,
      accumulationSuperBalanceNominal: 0,
      retirementPhaseSuperBalanceNominal: 0,
      retirementPhaseCommenced: false,
    })),
    debts: [{
      debtId: 'mortgage',
      principalBalanceNominal: 600_000,
      debtCharacterState: {
        privateDebtNominal: 350_000,
        deductibleDebtNominal: 250_000,
        linkedDeductiblePrincipalNominal: 250_000,
        linkedDeductiblePrincipalByPersonNominal: {
          [you!]: 150_000,
          [partner!]: 100_000,
        },
      },
    }],
  }
}

describe('authoritative capital trial-state scaling', () => {
  it('allocates trial capital on a zero candidate to the future owner with DR off', () => {
    const modelInputs = inputs()
    modelInputs.debts = []
    modelInputs.nonSuper = {
      balance: 0,
      ownershipShareByPerson: { you: 1, partner: 0 },
      futureAdditionsOwnershipShareByPerson: { you: 0.5, partner: 0.5 },
    }
    const actual: RetirementStartingState = {
      nonSuperInvestmentsBalanceNominal: 0,
      nonSuperBalanceByPersonNominal: { you: 0, partner: 0 },
      people: candidate().people,
      debts: [],
    }

    const trial = buildAuthoritativeCapitalTrialState({
      inputs: modelInputs, candidateState: actual, trialNonSuperNominal: 100_000,
    })

    expect(trial.nonSuperBalanceByPersonNominal).toEqual({ you: 50_000, partner: 50_000 })
    expect(trial.fireNonSuperState!.ordinary.balanceByPersonNominal).toEqual({ you: 50_000, partner: 50_000 })
  })

  it('assigns only the extra trial capital to the future owner with DR on', () => {
    const modelInputs = controlledSolverInputs('continue_repayments')
    modelInputs.nonSuper.ownershipShareByPerson = { you: 1, partner: 0 }
    modelInputs.nonSuper.futureAdditionsOwnershipShareByPerson = { you: 0, partner: 1 }
    const actual = candidate()
    actual.nonSuperInvestmentsBalanceNominal = 200_000
    actual.nonSuperBalanceByPersonNominal = { you: 120_000, partner: 80_000 }
    const fireState = actual.fireNonSuperState!
    fireState.ordinary = {
      balanceByPersonNominal: { you: 120_000, partner: 0 },
      openingGainLinkedMarketValueByPersonNominal: { you: 120_000, partner: 0 },
      openingEmbeddedGainRemainingByPersonNominal: { you: 0, partner: 0 },
    }
    fireState.debtRecycled = {
      balanceByPersonNominal: { you: 0, partner: 80_000 },
      openingGainLinkedMarketValueByPersonNominal: { you: 0, partner: 80_000 },
      openingEmbeddedGainRemainingByPersonNominal: { you: 0, partner: 0 },
    }
    fireState.linkedDebtRecycledMarketValueNominal = 80_000
    fireState.linkedDeductiblePrincipalNominal = 80_000
    fireState.linkedDeductiblePrincipalByPersonNominal = { you: 0, partner: 80_000 }
    actual.debts[0]!.debtCharacterState = {
      privateDebtNominal: 520_000,
      deductibleDebtNominal: 80_000,
      linkedDeductiblePrincipalNominal: 80_000,
      linkedDeductiblePrincipalByPersonNominal: { you: 0, partner: 80_000 },
    }

    const trial = buildAuthoritativeCapitalTrialState({
      inputs: modelInputs, candidateState: actual, trialNonSuperNominal: 250_000,
    })

    expect(trial.nonSuperBalanceByPersonNominal).toEqual({ you: 120_000, partner: 130_000 })
    expect(trial.fireNonSuperState!.ordinary.balanceByPersonNominal).toEqual({ you: 120_000, partner: 50_000 })
    expect(trial.fireNonSuperState!.debtRecycled).toEqual(fireState.debtRecycled)
    expect(trial.fireNonSuperState!.linkedDeductiblePrincipalByPersonNominal).toEqual({ you: 0, partner: 80_000 })
    expect(trial.debts).toEqual(actual.debts)
  })

  it('scales a reduced DR trial and reclassifies linked DD without changing gross debt', () => {
    const [you, partner] = inputs().people.map(({ id }) => id)
    const actual = candidate()
    const trial = buildAuthoritativeCapitalTrialState({
      inputs: inputs(), candidateState: actual, trialNonSuperNominal: 500_000,
    })
    expect(poolTotal(trial.fireNonSuperState!, 'ordinary')).toBe(350_000)
    expect(poolTotal(trial.fireNonSuperState!, 'debtRecycled')).toBe(150_000)
    expect(trial.fireNonSuperState!.linkedDeductiblePrincipalNominal).toBe(125_000)
    expect(trial.debts[0]!.debtCharacterState).toEqual({
      privateDebtNominal: 475_000,
      deductibleDebtNominal: 125_000,
      linkedDeductiblePrincipalNominal: 125_000,
      linkedDeductiblePrincipalByPersonNominal: {
        [you!]: 75_000,
        [partner!]: 50_000,
      },
    })
    expect(actual).toEqual(candidate())
  })

  it('keeps actual DR and debt fixed above A and adds ordinary capital only', () => {
    const trial = buildAuthoritativeCapitalTrialState({
      inputs: inputs(), candidateState: candidate(), trialNonSuperNominal: 1_200_000,
    })
    expect(poolTotal(trial.fireNonSuperState!, 'ordinary')).toBe(900_000)
    expect(poolTotal(trial.fireNonSuperState!, 'debtRecycled')).toBe(300_000)
    expect(trial.fireNonSuperState!.linkedDeductiblePrincipalNominal).toBe(250_000)
    expect(trial.debts[0]!.debtCharacterState).toEqual(
      candidate().debts[0]!.debtCharacterState,
    )
  })

  it('preserves opening-cohort and embedded-gain ratios at 500k, 1m and 1.2m', () => {
    for (const total of [500_000, 1_000_000, 1_200_000]) {
      const trial = buildAuthoritativeCapitalTrialState({
        inputs: inputs(), candidateState: candidate(), trialNonSuperNominal: total,
      })
      expect(fieldTotal(trial.fireNonSuperState!, 'openingGainLinkedMarketValueByPersonNominal'))
        .toBe(total)
      expect(fieldTotal(trial.fireNonSuperState!, 'openingEmbeddedGainRemainingByPersonNominal'))
        .toBe(total * 0.4)
      expect(trial.fireNonSuperState!.debtRecycled.openingGainLinkedMarketValueByPersonNominal)
        .toEqual(total <= 1_000_000
          ? scaleRecord(candidate().fireNonSuperState!.debtRecycled.openingGainLinkedMarketValueByPersonNominal, total / 1_000_000)
          : candidate().fireNonSuperState!.debtRecycled.openingGainLinkedMarketValueByPersonNominal)
    }
  })

  it('is exact at A and handles zero, adjacent boundaries and A=0', () => {
    const [you, partner] = inputs().people.map(({ id }) => id)
    const actual = candidate()
    const atA = buildAuthoritativeCapitalTrialState({
      inputs: inputs(), candidateState: actual, trialNonSuperNominal: 1_000_000,
    })
    expect(atA).toEqual(actual)

    const zero = buildAuthoritativeCapitalTrialState({
      inputs: inputs(), candidateState: actual, trialNonSuperNominal: 0,
    })
    expect(poolTotal(zero.fireNonSuperState!, 'ordinary')).toBe(0)
    expect(poolTotal(zero.fireNonSuperState!, 'debtRecycled')).toBe(0)
    expect(zero.fireNonSuperState!.linkedDeductiblePrincipalNominal).toBe(0)
    expect(zero.debts[0]!.debtCharacterState).toEqual({
      privateDebtNominal: 600_000,
      deductibleDebtNominal: 0,
      linkedDeductiblePrincipalNominal: 0,
      linkedDeductiblePrincipalByPersonNominal: {
        [you!]: 0,
        [partner!]: 0,
      },
    })

    for (const total of [999_999.99, 1_000_000.01]) {
      const adjacent = buildAuthoritativeCapitalTrialState({
        inputs: inputs(), candidateState: actual, trialNonSuperNominal: total,
      })
      expect(Object.values(adjacent.nonSuperBalanceByPersonNominal!).reduce((sum, value) => sum + value, 0))
        .toBeCloseTo(total, 8)
    }

    const empty = structuredClone(actual)
    empty.nonSuperInvestmentsBalanceNominal = 0
    empty.nonSuperBalanceByPersonNominal = Object.fromEntries(
      inputs().people.map(({ id }) => [id, 0]),
    )
    empty.fireNonSuperState = buildAuthoritativeCapitalTrialState({
      inputs: inputs(), candidateState: actual, trialNonSuperNominal: 0,
    }).fireNonSuperState
    const fromEmpty = buildAuthoritativeCapitalTrialState({
      inputs: inputs(), candidateState: empty, trialNonSuperNominal: 200_000,
    })
    expect(poolTotal(fromEmpty.fireNonSuperState!, 'ordinary')).toBe(200_000)
    expect(poolTotal(fromEmpty.fireNonSuperState!, 'debtRecycled')).toBe(0)
    expect(fromEmpty.fireNonSuperState!.linkedDeductiblePrincipalNominal).toBe(0)
  })

  it('has no feasibility reversals across DR continue/payoff high-gain sweeps', () => {
    let swept = 0
    for (const strategy of ['continue_repayments', 'pay_off'] as const) {
      const modelInputs = controlledSolverInputs(strategy)
      let passed = false
      for (const total of [0, 100_000, 250_000, 400_000, 500_000, 650_000, 800_000, 1_000_000, 1_200_000, 1_500_000]) {
        const trial = buildAuthoritativeCapitalTrialState({
          inputs: modelInputs,
          candidateState: candidate(),
          trialNonSuperNominal: total,
        })
        const feasible = simulateRetirement({
          inputs: modelInputs,
          retirementStartDate: '2026-07-01',
          projectionEndDate: '2026-12-01',
          startingState: trial,
          nonSuperTaxation: 'person_progressive_ytd',
        }).feasible
        if (passed) expect(feasible, `${strategy} reversed at ${total}`).toBe(true)
        passed ||= feasible
        swept += 1
      }
    }
    expect(swept).toBe(20)
  })

  it('solves a DR plus embedded-gain bracket and does not reward higher gain', () => {
    const modelInputs = controlledSolverInputs('continue_repayments')
    const highGainState = candidate()
    const zeroGainState = structuredClone(highGainState)
    for (const pool of [
      zeroGainState.fireNonSuperState!.ordinary,
      zeroGainState.fireNonSuperState!.debtRecycled,
    ]) {
      for (const id of Object.keys(pool.openingEmbeddedGainRemainingByPersonNominal)) {
        pool.openingEmbeddedGainRemainingByPersonNominal[id] = 0
      }
    }
    const solve = (retirementStartingState: RetirementStartingState) =>
      solveAuthoritativeCapitalRequirement({
        inputs: modelInputs,
        retirementStartDate: '2026-07-01',
        projectionEndDate: '2026-12-01',
        retirementStartingState,
      })
    const highGain = solve(highGainState)
    const zeroGain = solve(zeroGainState)
    expect(highGain.requiredAccessibleCapitalAtRetirementNominal)
      .toBeGreaterThan(zeroGain.requiredAccessibleCapitalAtRetirementNominal)
    expect(highGain.simulationAtRequiredCapital.feasible).toBe(true)
    expect(highGain.lowerInfeasibleBoundNominal).not.toBeNull()
    const lowerTrial = buildAuthoritativeCapitalTrialState({
      inputs: modelInputs,
      candidateState: highGainState,
      trialNonSuperNominal: highGain.lowerInfeasibleBoundNominal!,
    })
    expect(simulateRetirement({
      inputs: modelInputs,
      retirementStartDate: '2026-07-01',
      projectionEndDate: '2026-12-01',
      startingState: lowerTrial,
      nonSuperTaxation: 'person_progressive_ytd',
    }).feasible).toBe(false)
    expect(
      highGain.upperFeasibleBoundNominal - highGain.lowerInfeasibleBoundNominal!,
    ).toBeLessThanOrEqual(highGain.toleranceNominal)
  })
})

function controlledSolverInputs(
  strategy: 'continue_repayments' | 'pay_off',
) {
  const result = inputs()
  const [you, partner] = result.people.map(({ id }) => id)
  result.asOfDate = '2026-07-01'
  result.people[0]!.dateOfBirth = '1950-01-01'
  result.people[1]!.dateOfBirth = '1952-01-01'
  result.assumptions = {
    ...result.assumptions,
    inflation: 0,
    nonSuperNominalReturnAfterFeesBeforeTax: 0,
    superNominalReturnAfterFeesBeforeTax: 0,
    incomeReturnShare: 0,
    frankingCreditRate: 0,
    targetEndingBalanceReal: 0,
    retirementCashReserveMonths: 0,
  }
  result.nonSuper.balance = 1_000_000
  result.nonSuper.currentUnrealisedCapitalGain = 400_000
  result.expenses = [{ id: 'living', name: 'Living', annualAmount: 600_000 }]
  result.debts = [{
    id: 'mortgage',
    name: 'Mortgage',
    type: 'mortgage',
    currentPrincipalBalance: 600_000,
    scheduledMonthlyRepaymentExcludingFees: 1_000,
    annualInterestRate: 0,
    annualFees: 0,
    repaymentType: 'principalAndInterest',
    currentOffsetBalance: 0,
    minimumRingfencedOffsetBalance: 0,
    prioritiseOffsetDuringAccumulation: strategy === 'pay_off',
    mortgageAtRetirement: strategy,
    debtRecycling: {
      enabled: true,
      currentDeductibleDebt: 250_000,
      currentDebtRecycledInvestmentsBalance: 300_000,
      ownershipShareByPerson: { [you!]: 0.6, [partner!]: 0.4 },
    },
  }]
  return result
}

function poolTotal(state: FireNonSuperState, pool: 'ordinary' | 'debtRecycled'): number {
  return Object.values(state[pool].balanceByPersonNominal).reduce((sum, value) => sum + value, 0)
}

function fieldTotal(
  state: FireNonSuperState,
  field: 'openingGainLinkedMarketValueByPersonNominal' | 'openingEmbeddedGainRemainingByPersonNominal',
): number {
  return [state.ordinary, state.debtRecycled].reduce(
    (total, pool) => total + Object.values(pool[field]).reduce((sum, value) => sum + value, 0),
    0,
  )
}

function scaleRecord(record: Readonly<Record<string, number>>, scale: number) {
  return Object.fromEntries(Object.entries(record).map(([id, value]) => [id, value * scale]))
}
