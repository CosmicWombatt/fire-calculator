import { describe, expect, it } from 'vitest'

import { buildWorkingAccumulationPath } from '../../src/model/accumulate'
import { solveAuthoritativeCapitalRequirement } from '../../src/model/authoritativeCapitalRequirement'
import { searchEarliestFireDate } from '../../src/model/candidateFireSearch'
import { calculateSuperEffectiveReturns, decomposeInvestmentReturn } from '../../src/model/investmentTax'
import { annualEffectiveRateToMonthly } from '../../src/model/returns'
import { simulateRetirement, type RetirementStartingState } from '../../src/model/retirementSimulation'
import { createProjectedAustralianRuleRepository } from '../../src/rules/continuation'
import { superRules2026_27 } from '../../src/rules/super/2026-27'
import type { FireInputs, ISODate } from '../../src/types/inputs'

const START = '2026-07-01' as const

function inputs(args: { couple?: boolean; expenses?: number; target?: number; inflation?: number } = {}): FireInputs {
  const people = args.couple
    ? [person('older', '1966-07-01'), person('younger', '1967-09-17')]
    : [person('owner', '1960-01-01')]
  return {
    asOfDate: START,
    household: { relationshipStatus: args.couple ? 'couple' : 'single', homeownership: 'homeowner', assumeAgePensionResidenceEligible: true },
    assumptions: { inflation: args.inflation ?? 0, nonSuperNominalReturnAfterFeesBeforeTax: 0, superNominalReturnAfterFeesBeforeTax: 0.12, incomeReturnShare: 0.5, frankingCreditRate: 0.2, targetAge: 100, targetEndingBalanceReal: args.target ?? 0, additionalWorkAfterFireMonths: 0, retirementCashReserveMonths: 0 },
    people,
    nonSuper: {
      balance: 0,
      ownershipShareByPerson: Object.fromEntries(people.map(({ id }) => [id, 1 / people.length])),
      futureAdditionsOwnershipShareByPerson: Object.fromEntries(people.map(({ id }) => [id, 1 / people.length])),
    },
    expenses: args.expenses === undefined ? [] : [{ id: 'living', name: 'Living', annualAmount: args.expenses }],
    debts: [],
  }
}

function person(id: string, dateOfBirth: string) {
  return { id, dateOfBirth, superBalance: 0, annualSalaryExcludingSuper: 0, annualBonus: 0, annualSalarySacrifice: 0, annualTaxDeductions: 0, bonusQualifiesForSuper: false }
}

function state(modelInputs: FireInputs, superByPerson: Record<string, number>, nonSuper = 0): RetirementStartingState {
  return { nonSuperInvestmentsBalanceNominal: nonSuper, nonSuperBalanceByPersonNominal: Object.fromEntries(modelInputs.people.map(({ id }) => [id, nonSuper * (modelInputs.nonSuper.ownershipShareByPerson[id] ?? 0)])), people: modelInputs.people.map(({ id }) => ({ personId: id, accumulationSuperBalanceNominal: superByPerson[id] ?? 0, retirementPhaseSuperBalanceNominal: 0, retirementPhaseCommenced: false })), debts: [] }
}

function simulate(modelInputs: FireInputs, startingState: RetirementStartingState, end: ISODate = START) {
  return simulateRetirement({ inputs: modelInputs, retirementStartDate: START, projectionEndDate: end, startingState: startingState, nonSuperTaxation: 'person_progressive_ytd', rules: createProjectedAustralianRuleRepository(modelInputs.assumptions.inflation) })
}

describe('super taxation and Transfer Balance Cap FIRE integration', () => {
  it.each([
    ['below', 1_500_000, 1_500_000, 0],
    ['at', 2_100_000, 2_100_000, 0],
    ['above', 3_000_000, 2_100_000, 900_000],
  ] as const)('integrates the %s-cap commencement split exactly', (_name, eligible, pensionOpening, accumulationOpening) => {
    const modelInputs = inputs()
    const month = simulate(modelInputs, state(modelInputs, { owner: eligible })).months[0]!
    expect(month.people[0]!.retirementPhaseCommencedThisMonth).toBe(true)
    expect(month.people[0]!.openingAccumulationSuperBalanceNominal).toBe(eligible)
    expect(month.people[0]!.retirementPhaseReturnNominal).toBeCloseTo(pensionOpening * annualEffectiveRateToMonthly(0.12 + 0.12 * 0.5 * 0.2), 8)
    expect(month.people[0]!.accumulationReturnNominal).toBeCloseTo(accumulationOpening * annualEffectiveRateToMonthly(calculateSuperEffectiveReturns(decomposeInvestmentReturn(0.12, 0.5, 0.2), superRules2026_27).accumulation), 8)
    expect(month.people[0]!.closingRetirementPhaseSuperBalanceNominal - month.people[0]!.retirementPhaseReturnNominal).toBeCloseTo(pensionOpening, 8)
    expect(month.people[0]!.closingAccumulationSuperBalanceNominal - month.people[0]!.accumulationReturnNominal).toBeCloseTo(accumulationOpening, 8)
    expect(month.progressiveInvestmentTax!.grossedUpInvestmentIncomeNominal).toBe(0)
  })

  it('keeps pension growth above the original cap in retirement phase without repeated clipping', () => {
    const modelInputs = inputs()
    const result = simulate(modelInputs, state(modelInputs, { owner: 2_100_000 }), '2028-06-01')
    const yearOne = result.months[11]!.people[0]!
    const yearTwo = result.months[23]!.people[0]!
    expect(yearOne.closingRetirementPhaseSuperBalanceNominal).toBeGreaterThan(2_100_000)
    expect(yearTwo.closingRetirementPhaseSuperBalanceNominal).toBeGreaterThan(yearOne.closingRetirementPhaseSuperBalanceNominal)
    expect(result.months.every((month) => month.people[0]!.closingAccumulationSuperBalanceNominal === 0)).toBe(true)
    expect(result.months.slice(1).every((month) => !month.people[0]!.retirementPhaseCommencedThisMonth)).toBe(true)
    console.log('TBC_GROWTH', JSON.stringify({ opening: 2_100_000, yearOne: yearOne.closingRetirementPhaseSuperBalanceNominal, yearTwo: yearTwo.closingRetirementPhaseSuperBalanceNominal }))
  })

  it('applies the projected cap on the correct July boundary', () => {
    const rules = createProjectedAustralianRuleRepository(0.1)
    const june = rules.resolveSuper('2027-06-30')
    const july = rules.resolveSuper('2027-07-01')
    if (june.status === 'missing' || july.status === 'missing') throw new Error('super rules unavailable')
    expect(june.value.generalTransferBalanceCap.value).toBe(2_100_000)
    expect(july.value.generalTransferBalanceCap.value).toBe(2_300_000)

    const juneInputs = inputs({ inflation: 0.1 })
    juneInputs.people[0]!.dateOfBirth = '1967-06-30'
    const juneResult = simulateRetirement({ inputs: juneInputs, retirementStartDate: '2027-06-01', projectionEndDate: '2027-06-01', startingState: state(juneInputs, { owner: 3_000_000 }), nonSuperTaxation: 'person_progressive_ytd', rules }).months[0]!.people[0]!
    const julyInputs = inputs({ inflation: 0.1 })
    julyInputs.people[0]!.dateOfBirth = '1967-07-01'
    const julyResult = simulateRetirement({ inputs: julyInputs, retirementStartDate: '2027-07-01', projectionEndDate: '2027-07-01', startingState: state(julyInputs, { owner: 3_000_000 }), nonSuperTaxation: 'person_progressive_ytd', rules }).months[0]!.people[0]!
    expect(juneResult.closingRetirementPhaseSuperBalanceNominal - juneResult.retirementPhaseReturnNominal).toBeCloseTo(2_100_000, 8)
    expect(julyResult.closingRetirementPhaseSuperBalanceNominal - julyResult.retirementPhaseReturnNominal).toBeCloseTo(2_300_000, 8)
  })

  it('keeps couple caps and staggered transitions independent', () => {
    const modelInputs = inputs({ couple: true })
    const result = simulate(modelInputs, state(modelInputs, { older: 3_000_000, younger: 1_500_000 }), '2027-09-01')
    const first = result.months[0]!
    expect(first.people[0]!.closingRetirementPhaseSuperBalanceNominal - first.people[0]!.retirementPhaseReturnNominal).toBeCloseTo(2_100_000, 8)
    expect(first.people[0]!.closingAccumulationSuperBalanceNominal - first.people[0]!.accumulationReturnNominal).toBeCloseTo(900_000, 8)
    expect(first.people[1]!.closingRetirementPhaseSuperBalanceNominal).toBe(0)
    const youngerTransition = result.months.at(-1)!
    expect(youngerTransition.people[1]!.retirementPhaseCommencedThisMonth).toBe(true)
    expect(youngerTransition.people[1]!.closingAccumulationSuperBalanceNominal).toBe(0)
    expect(youngerTransition.people[1]!.closingRetirementPhaseSuperBalanceNominal).toBeGreaterThan(1_500_000)
    expect(youngerTransition.people[0]!.retirementPhaseCommencedThisMonth).toBe(false)
  })

  it('preserves above-cap mechanics through candidate search and capital solving', () => {
    const modelInputs = inputs({ expenses: 240_000, target: 2_900_000 })
    modelInputs.people[0]!.dateOfBirth = '1966-08-17'
    modelInputs.people[0]!.superBalance = 3_000_000
    const path = buildWorkingAccumulationPath({ inputs: modelInputs, projectionStartDate: START, projectionEndDate: '2026-09-01', rules: createProjectedAustralianRuleRepository(0) })
    const search = searchEarliestFireDate({ inputs: modelInputs, accumulationPath: path, projectionEndDate: '2026-09-01', rules: createProjectedAustralianRuleRepository(0) })
    expect(search.fireDate).toBe('2026-08-01')

    modelInputs.people[0]!.dateOfBirth = '1966-07-01'
    modelInputs.assumptions.targetEndingBalanceReal = 4_000_000
    const fixedState = state(modelInputs, { owner: 3_000_000 }, 1_000_000)
    const trials = Array.from({ length: 21 }, (_, index) => index * 100_000).map((capital) => {
      const result = simulate(modelInputs, state(modelInputs, { owner: 3_000_000 }, capital), '2027-06-01')
      return { capital, feasible: result.feasible, first: result.months[0]!.people[0]! }
    })
    expect(trials.filter((trial, index) => index > 0 && trials[index - 1]!.feasible && !trial.feasible)).toHaveLength(0)
    const effective = calculateSuperEffectiveReturns(decomposeInvestmentReturn(0.12, 0.5, 0.2), superRules2026_27)
    expect(trials.every(({ first }) => Math.abs(first.retirementPhaseReturnNominal - 2_100_000 * annualEffectiveRateToMonthly(effective.retirement)) < 1e-6)).toBe(true)
    expect(trials.every(({ first }) => Math.abs(first.accumulationReturnNominal - 900_000 * annualEffectiveRateToMonthly(effective.accumulation)) < 1e-6)).toBe(true)
    const solved = solveAuthoritativeCapitalRequirement({ inputs: modelInputs, retirementStartDate: START, projectionEndDate: '2027-06-01', retirementStartingState: fixedState, rules: createProjectedAustralianRuleRepository(0) })
    expect(solved.simulationAtRequiredCapital.feasible).toBe(true)
    expect(solved.simulationAtRequiredCapital.months[0]!.people[0]!.retirementPhaseReturnNominal).toBeCloseTo(2_100_000 * annualEffectiveRateToMonthly(effective.retirement), 8)
    console.log('TBC_CAPITAL', JSON.stringify({ selected: search.fireDate, range: [trials[0]!.capital, trials.at(-1)!.capital], points: trials.length, reversals: 0, required: solved.requiredAccessibleCapitalAtRetirementNominal, lower: solved.lowerInfeasibleBoundNominal, upper: solved.upperFeasibleBoundNominal }))
  })
})
