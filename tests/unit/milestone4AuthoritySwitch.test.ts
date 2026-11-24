import { describe, expect, it } from 'vitest'

import type {
  WorkingAccumulationMonth,
  WorkingAccumulationPath,
} from '../../src/model/accumulate'
import { calculateFirePlan } from '../../src/model/calculateFirePlan'
import { searchEarliestFireDate } from '../../src/model/candidateFireSearch'
import { simulateRetirement } from '../../src/model/retirementSimulation'
import { validateFireDate } from '../../src/model/validateFireDate'
import type { FireInputs, ISODate, PersonInputs } from '../../src/types/inputs'
import { exhaustiveCandidateFireSearch } from '../helpers/exhaustiveCandidateFireSearch'

function person(id = 'owner'): PersonInputs {
  return {
    id,
    dateOfBirth: '1950-01-01',
    superBalance: 0,
    annualSalaryExcludingSuper: 0,
    annualBonus: 0,
    annualSalarySacrifice: 0,
    annualTaxDeductions: 0,
    bonusQualifiesForSuper: false,
  }
}

function inputs(args: {
  people?: readonly PersonInputs[]
  returnRate?: number
  incomeShare?: number
  franking?: number
} = {}): FireInputs {
  const people = [...(args.people ?? [person()])]
  return {
    asOfDate: '2026-07-01',
    household: {
      relationshipStatus: people.length === 1 ? 'single' : 'couple',
      homeownership: 'homeowner',
      assumeAgePensionResidenceEligible: false,
    },
    assumptions: {
      inflation: 0,
      nonSuperNominalReturnAfterFeesBeforeTax: args.returnRate ?? 0.08,
      superNominalReturnAfterFeesBeforeTax: 0,
      incomeReturnShare: args.incomeShare ?? 1,
      frankingCreditRate: args.franking ?? 0,
      targetAge: 100,
      targetEndingBalanceReal: 0,
      retirementCashReserveMonths: 0,
      additionalWorkAfterFireMonths: 0,
    },
    people,
    nonSuper: {
      balance: 0,
      ownershipShareByPerson: Object.fromEntries(
        people.map(({ id }) => [id, 1 / people.length]),
      ),
      futureAdditionsOwnershipShareByPerson: Object.fromEntries(
        people.map(({ id }) => [id, 1 / people.length]),
      ),
    },
    expenses: [],
    debts: [],
  }
}

function workingMonth(
  month: ISODate,
  balances: Readonly<Record<string, number>>,
): WorkingAccumulationMonth {
  const total = Object.values(balances).reduce((sum, value) => sum + value, 0)
  return {
    month,
    transactionDate: `${month.slice(0, 8)}28`,
    openingNonSuperBalanceNominal: total,
    openingNonSuperBalanceByPersonNominal: { ...balances },
    openingMortgageExcessOffsetNominal: 0,
    nonSuperInvestmentReturnNominal: 0,
    nonSuperInvestmentTaxDragNominal: 0,
    estimatedFutureCgtDragNominal: 0,
    people: Object.keys(balances).map((id) => ({
      id,
      openingSuperBalanceNominal: 0,
      superInvestmentReturnNominal: 0,
      superInvestmentTaxDragNominal: 0,
      monthlyGrossEmploymentCashNominal: 0,
      monthlyEmploymentTaxNominal: 0,
      monthlyMedicareLevyNominal: 0,
      monthlyNetEmploymentCashNominal: 0,
      monthlyGrossConcessionalContributionsNominal: 0,
      annualConcessionalContributionHeadroomNominal: 0,
      monthlyStandardContributionsTaxNominal: 0,
      monthlyNetConcessionalContributionsNominal: 0,
      monthlyDivision293TaxNominal: 0,
      division293PaymentSource: 'cash',
      closingSuperBalanceNominal: 0,
    })),
    debts: [],
    ringfencedOffsetEmergencyCashNominal: 0,
    closingMortgageExcessOffsetNominal: 0,
    householdNetEmploymentCashNominal: 0,
    cashPaidDivision293Nominal: 0,
    nonEmploymentIncomeNominal: 0,
    livingExpensesNominal: 0,
    mortgageCashOutflowNominal: 0,
    workingCashSurplusNominal: 0,
    unfundedWorkingCashFlowNominal: 0,
    closingNonSuperBalanceNominal: total,
    closingNonSuperBalanceByPersonNominal: { ...balances },
    warnings: [],
  }
}

function path(months: readonly WorkingAccumulationMonth[]): WorkingAccumulationPath {
  return {
    projectionStartDate: months[0]!.month,
    projectionEndDate: months.at(-1)!.month,
    months: [...months],
  }
}

function retirement(
  modelInputs: FireInputs,
  candidate: WorkingAccumulationMonth,
  projectionEndDate: ISODate,
  mode: 'legacy_effective_return' | 'person_progressive_ytd',
) {
  return simulateRetirement({
    inputs: modelInputs,
    retirementStartDate: candidate.month,
    projectionEndDate,
    nonSuperTaxation: mode,
    startingState: {
      nonSuperInvestmentsBalanceNominal:
        candidate.openingNonSuperBalanceNominal,
      nonSuperBalanceByPersonNominal:
        candidate.openingNonSuperBalanceByPersonNominal,
      people: candidate.people.map(({ id, openingSuperBalanceNominal }) => ({
        personId: id,
        accumulationSuperBalanceNominal: openingSuperBalanceNominal,
        retirementPhaseSuperBalanceNominal: 0,
        retirementPhaseCommenced: false,
      })),
      debts: [],
    },
  })
}

describe('Milestone 4 progressive FIRE authority', () => {
  it('selects the first progressive pass when an earlier legacy candidate passes', () => {
    const modelInputs = inputs()
    const projectionEndDate = '2027-06-01'
    const candidates = [
      workingMonth('2026-07-01', { owner: 4_500_000 }),
      workingMonth('2026-08-01', { owner: 5_000_000 }),
      workingMonth('2026-09-01', { owner: 5_100_000 }),
      workingMonth('2026-10-01', { owner: 5_200_000 }),
    ]
    const legacyAtB = retirement(
      modelInputs,
      candidates[1]!,
      projectionEndDate,
      'legacy_effective_return',
    )
    const progressiveAtB = retirement(
      modelInputs,
      candidates[1]!,
      projectionEndDate,
      'person_progressive_ytd',
    )
    expect(legacyAtB.endingInvestableAssetsNominal).toBeGreaterThan(
      progressiveAtB.endingInvestableAssetsNominal,
    )
    modelInputs.assumptions.targetEndingBalanceReal =
      (legacyAtB.endingInvestableAssetsNominal +
        progressiveAtB.endingInvestableAssetsNominal) / 2

    const trace = candidates.map((candidate) => ({
      month: candidate.month,
      legacy: retirement(
        modelInputs,
        candidate,
        projectionEndDate,
        'legacy_effective_return',
      ).feasible,
      progressive: retirement(
        modelInputs,
        candidate,
        projectionEndDate,
        'person_progressive_ytd',
      ).feasible,
    }))
    const accumulationPath = path(candidates)
    const production = searchEarliestFireDate({
      inputs: modelInputs,
      accumulationPath,
      projectionEndDate,
    })
    const reference = exhaustiveCandidateFireSearch({
      inputs: modelInputs,
      accumulationPath,
      projectionEndDate,
    })

    expect(trace).toEqual([
      { month: '2026-07-01', legacy: false, progressive: false },
      { month: '2026-08-01', legacy: true, progressive: false },
      { month: '2026-09-01', legacy: true, progressive: true },
      { month: '2026-10-01', legacy: true, progressive: true },
    ])
    expect(production.fireDate).toBe('2026-09-01')
    expect(reference.fireDate).toBe('2026-09-01')
    expect(production.diagnostics).toMatchObject({
      candidateMonthsExamined: [
        '2026-07-01',
        '2026-08-01',
        '2026-09-01',
      ],
      candidatesRejectedByPreSuperTest: 0,
      fullProgressiveCandidateSimulationsExecuted: 3,
    })
    console.log('MILESTONE_4_CANDIDATE_TRACE', JSON.stringify(trace))
  })

  it('accepts a progressive-better high-franking candidate despite analytical disagreement', () => {
    const modelInputs = inputs({ franking: 0.8 })
    const candidate = workingMonth('2026-07-01', { owner: 50_000 })
    const projectionEndDate = '2027-06-01'
    const legacy = retirement(
      modelInputs,
      candidate,
      projectionEndDate,
      'legacy_effective_return',
    )
    const progressive = retirement(
      modelInputs,
      candidate,
      projectionEndDate,
      'person_progressive_ytd',
    )
    expect(progressive.endingInvestableAssetsNominal).toBeGreaterThan(
      legacy.endingInvestableAssetsNominal,
    )
    modelInputs.assumptions.targetEndingBalanceReal =
      (legacy.endingInvestableAssetsNominal +
        progressive.endingInvestableAssetsNominal) / 2
    const accumulationPath = path([candidate])

    const search = searchEarliestFireDate({
      inputs: modelInputs,
      accumulationPath,
      projectionEndDate,
    })
    const validation = validateFireDate({
      inputs: modelInputs,
      accumulationPath,
      fireDate: candidate.month,
      projectionEndDate,
    })

    expect(search.fireDate).toBe(candidate.month)
    expect(validation.forwardSimulationFeasible).toBe(true)
    expect(validation.validation.authoritativeRetirementSimulationValidated).toBe(true)
    expect(validation.authoritativeCapitalRequirementFeasible).toBe(true)
    expect(validation.authoritativeRequirementAgreesWithProduction).toBe(true)
    expect(validation.capitalRequirement!.simulationAdjustmentReal).toBeLessThan(0)
    expect(validation.warnings.some(({ code }) => code === 'AUTHORITATIVE_SIMULATION_INCONSISTENCY')).toBe(false)
  })

  it('moves the extra-work minimum exactly once from the progressive core FI month', () => {
    const modelInputs = inputs()
    modelInputs.assumptions.targetAge = 77
    modelInputs.assumptions.additionalWorkAfterFireMonths = 1
    const projectionEndDate = '2027-01-01'
    const candidates = [
      workingMonth('2026-07-01', { owner: 4_500_000 }),
      workingMonth('2026-08-01', { owner: 5_000_000 }),
      workingMonth('2026-09-01', { owner: 5_100_000 }),
      workingMonth('2026-10-01', { owner: 5_200_000 }),
    ]
    const legacyAtAugust = retirement(
      modelInputs,
      candidates[1]!,
      projectionEndDate,
      'legacy_effective_return',
    )
    const progressiveAtAugust = retirement(
      modelInputs,
      candidates[1]!,
      projectionEndDate,
      'person_progressive_ytd',
    )
    modelInputs.assumptions.targetEndingBalanceReal =
      (legacyAtAugust.endingInvestableAssetsNominal +
        progressiveAtAugust.endingInvestableAssetsNominal) / 2
    const calibratedLegacyAtAugust = retirement(
      modelInputs,
      candidates[1]!,
      projectionEndDate,
      'legacy_effective_return',
    )
    const calibratedProgressiveAtAugust = retirement(
      modelInputs,
      candidates[1]!,
      projectionEndDate,
      'person_progressive_ytd',
    )

    const result = calculateFirePlan(modelInputs, {
      accumulationPathOverride: path(candidates),
    })

    expect(calibratedLegacyAtAugust.feasible).toBe(true)
    expect(calibratedProgressiveAtAugust.feasible).toBe(false)
    expect(result.financialIndependenceDate).toBe('2026-09-01')
    expect(result.strategyReadyDate).toBe('2026-09-01')
    expect(result.fireDate).toBe('2026-10-01')
  })

  it('starts every candidate with isolated owner ledger and zero retirement FY history', () => {
    const couple = [person('high'), person('low')]
    const modelInputs = inputs({ people: couple, franking: 0.3 })
    modelInputs.nonSuper.ownershipShareByPerson = { high: 0.5, low: 0.5 }
    modelInputs.nonSuper.futureAdditionsOwnershipShareByPerson = { high: 0.5, low: 0.5 }
    const accumulationPath = path([
      workingMonth('2026-07-01', { high: 900_000, low: 100_000 }),
      workingMonth('2026-08-01', { high: 910_000, low: 110_000 }),
    ])
    const seen: Array<Record<string, number>> = []
    const run = () => searchEarliestFireDate({
      inputs: modelInputs,
      accumulationPath,
      projectionEndDate: '2026-09-01',
      evaluateRetirementFeasibility: ({ progressiveSimulation }) => {
        const first = progressiveSimulation.months[0]!
        seen.push({ ...first.returnBearingOpeningNonSuperBalanceByPersonNominal })
        for (const tax of Object.values(first.progressiveInvestmentTax!.byPerson)) {
          expect(tax.grossedUpInvestmentIncomeYtd).toBeCloseTo(
            tax.grossedUpInvestmentIncomeNominal,
            10,
          )
        }
        return false
      },
    })

    const first = run()
    const second = run()
    expect(second).toEqual(first)
    expect(seen).toEqual([
      { high: 900_000, low: 100_000 },
      { high: 910_000, low: 110_000 },
      { high: 900_000, low: 100_000 },
      { high: 910_000, low: 110_000 },
    ])
  })

  it('runs negative-return candidates progressively without an analytical rejection', () => {
    const modelInputs = inputs({ returnRate: -0.1, incomeShare: 0.35, franking: 0.8 })
    const candidate = workingMonth('2026-07-01', { owner: 100_000 })
    const result = searchEarliestFireDate({
      inputs: modelInputs,
      accumulationPath: path([candidate]),
      projectionEndDate: '2026-07-01',
    })

    expect(result.fireDate).toBe('2026-07-01')
    expect(result.diagnostics.candidatesRejectedByPreSuperTest).toBe(0)
    expect(result.diagnostics.fullProgressiveCandidateSimulationsExecuted).toBe(1)
  })
})
