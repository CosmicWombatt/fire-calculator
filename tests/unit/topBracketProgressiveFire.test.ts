import { describe, expect, it } from 'vitest'

import { buildWorkingAccumulationPath } from '../../src/model/accumulate'
import { solveAuthoritativeCapitalRequirement } from '../../src/model/authoritativeCapitalRequirement'
import { searchEarliestFireDate } from '../../src/model/candidateFireSearch'
import { addCalendarMonths } from '../../src/model/dates'
import { calculateProgressiveInvestmentTaxYtd } from '../../src/model/progressiveInvestmentTax'
import { simulateRetirement, type RetirementStartingState } from '../../src/model/retirementSimulation'
import { australianRuleRepository } from '../../src/rules/repository'
import { calculateResidentIncomeTax } from '../../src/tax/calculateIncomeTax'
import { calculateMedicareLevy } from '../../src/tax/calculateMedicareLevy'
import type { FireInputs } from '../../src/types/inputs'
import { exhaustiveCandidateFireSearch } from '../helpers/exhaustiveCandidateFireSearch'

const START = '2026-07-01' as const
const TOP_THRESHOLD = (() => {
  const resolved = australianRuleRepository.resolveTax(START)
  if (resolved.status === 'missing') throw new Error('tax rules unavailable')
  return resolved.value.residentRates.value.at(-1)!.threshold
})()

function inputs(args: {
  expenses?: number
  balance?: number
  targetEnding?: number
  people?: 'single' | 'couple'
  ownership?: Record<string, number>
} = {}): FireInputs {
  const couple = args.people === 'couple'
  const people = couple
    ? [
        { id: 'you', dateOfBirth: '1980-01-01', superBalance: 0, annualSalaryExcludingSuper: 0, annualBonus: 0, annualSalarySacrifice: 0, annualTaxDeductions: 0, bonusQualifiesForSuper: false },
        { id: 'partner', dateOfBirth: '1980-01-01', superBalance: 0, annualSalaryExcludingSuper: 0, annualBonus: 0, annualSalarySacrifice: 0, annualTaxDeductions: 0, bonusQualifiesForSuper: false },
      ]
    : [{ id: 'owner', dateOfBirth: '1980-01-01', superBalance: 0, annualSalaryExcludingSuper: 0, annualBonus: 0, annualSalarySacrifice: 0, annualTaxDeductions: 0, bonusQualifiesForSuper: false }]
  return {
    asOfDate: START,
    household: { relationshipStatus: couple ? 'couple' : 'single', homeownership: 'homeowner', assumeAgePensionResidenceEligible: false },
    assumptions: {
      inflation: 0,
      nonSuperNominalReturnAfterFeesBeforeTax: 0.08,
      superNominalReturnAfterFeesBeforeTax: 0,
      incomeReturnShare: 1,
      frankingCreditRate: 0.2,
      targetAge: 100,
      targetEndingBalanceReal: args.targetEnding ?? 0,
      additionalWorkAfterFireMonths: 0,
      retirementCashReserveMonths: 0,
    },
    people,
    nonSuper: {
      balance: args.balance ?? 3_000_000,
      ownershipShareByPerson: args.ownership ?? (couple ? { you: 0.5, partner: 0.5 } : { owner: 1 }),
      futureAdditionsOwnershipShareByPerson: couple ? { you: 0.5, partner: 0.5 } : { owner: 1 },
    },
    expenses: [{ id: 'living', name: 'Living', annualAmount: args.expenses ?? 240_000 }],
    debts: [],
  }
}

function state(modelInputs: FireInputs, balances?: Record<string, number>): RetirementStartingState {
  const ledger = balances ?? { owner: modelInputs.nonSuper.balance }
  return {
    nonSuperInvestmentsBalanceNominal: Object.values(ledger).reduce((sum, value) => sum + value, 0),
    nonSuperBalanceByPersonNominal: ledger,
    people: modelInputs.people.map(({ id }) => ({ personId: id, accumulationSuperBalanceNominal: 0, retirementPhaseSuperBalanceNominal: 0, retirementPhaseCommenced: false })),
    debts: [],
  }
}

function progressive(modelInputs: FireInputs, startingState: RetirementStartingState, end: string) {
  return simulateRetirement({
    inputs: modelInputs,
    retirementStartDate: START,
    projectionEndDate: end,
    startingState,
    nonSuperTaxation: 'person_progressive_ytd',
  })
}

describe('top-bracket progressive FIRE regression', () => {
  it('uses the supported top threshold and reconciles below, at, and above it', () => {
    const taxResolution = australianRuleRepository.resolveTax(START)
    const medicareResolution = australianRuleRepository.resolveMedicare(START)
    if (taxResolution.status === 'missing' || medicareResolution.status === 'missing') throw new Error('rules unavailable')
    expect(TOP_THRESHOLD).toBe(190_000)

    const rows = [TOP_THRESHOLD - 1, TOP_THRESHOLD, TOP_THRESHOLD + 1, TOP_THRESHOLD + 100_000].map((income) => {
      const franking = income * 0.1
      const calculated = calculateProgressiveInvestmentTaxYtd({
        people: [{ personId: 'owner', taxableNonInvestmentIncomeYtd: 0, grossedUpInvestmentIncomeYtd: income, frankingCreditsYtd: franking, deductibleInterestYtd: 0 }],
        relationshipStatus: 'single',
        taxRules: taxResolution.value,
        medicareRules: medicareResolution.value,
      }).byPerson.owner!
      const medicare = calculateMedicareLevy(income, { relationshipStatus: 'single', householdTaxableIncome: income }, medicareResolution.value)
      const expected = calculateResidentIncomeTax(income, taxResolution.value, { netLabourIncome: 0, medicareLevy: medicare }).totalTax - franking
      expect(calculated.cumulativeNetInvestmentTaxNominal).toBe(expected)
      return { income, franking, cumulativeTax: calculated.cumulativeNetInvestmentTaxNominal }
    })
    expect(rows[2]!.cumulativeTax - rows[1]!.cumulativeTax).toBeCloseTo(0.47 - 0.1, 10)
    console.log('TOP_BRACKET_DIRECT', JSON.stringify(rows))
  })

  it('crosses the threshold monthly, resets in July, and ignores expense size as taxable income', () => {
    const lowExpenseInputs = inputs({ expenses: 24_000, balance: 2_600_000 })
    const highExpenseInputs = inputs({ expenses: 240_000, balance: 2_600_000 })
    const low = progressive(lowExpenseInputs, state(lowExpenseInputs), '2027-07-01')
    const high = progressive(highExpenseInputs, state(highExpenseInputs), '2027-07-01')
    expect(low.months[0]!.progressiveInvestmentTax).toEqual(high.months[0]!.progressiveInvestmentTax)
    expect(low.months[0]!.progressiveInvestmentTax!.byPerson.owner!.grossedUpInvestmentIncomeNominal).not.toBe(low.months[0]!.livingExpensesNominal)

    const crossing = high.months.findIndex((month, index) => index > 0 &&
      high.months[index - 1]!.progressiveInvestmentTax!.byPerson.owner!.grossedUpInvestmentIncomeYtd <= TOP_THRESHOLD &&
      month.progressiveInvestmentTax!.byPerson.owner!.grossedUpInvestmentIncomeYtd > TOP_THRESHOLD)
    expect(crossing).toBeGreaterThan(0)
    const before = high.months[crossing - 1]!.progressiveInvestmentTax!
    const after = high.months[crossing]!.progressiveInvestmentTax!
    expect(after.cumulativeNetInvestmentTaxNominal - before.cumulativeNetInvestmentTaxNominal).toBe(after.monthlyProgressiveTaxSettlementNominal)
    const july = high.months.at(-1)!.progressiveInvestmentTax!
    expect(july.financialYearEnding).toBe(2028)
    expect(july.byPerson.owner!.grossedUpInvestmentIncomeYtd).toBe(july.grossedUpInvestmentIncomeNominal)
    console.log('TOP_BRACKET_MONTHLY', JSON.stringify({ before: { month: high.months[crossing - 1]!.month, ytd: before.byPerson.owner!.grossedUpInvestmentIncomeYtd, settlement: before.monthlyProgressiveTaxSettlementNominal, cumulativeTax: before.cumulativeNetInvestmentTaxNominal }, after: { month: high.months[crossing]!.month, ytd: after.byPerson.owner!.grossedUpInvestmentIncomeYtd, settlement: after.monthlyProgressiveTaxSettlementNominal, cumulativeTax: after.cumulativeNetInvestmentTaxNominal }, july: { ytd: july.byPerson.owner!.grossedUpInvestmentIncomeYtd, settlement: july.monthlyProgressiveTaxSettlementNominal } }))
  })

  it('runs a high-expense drawdown from above the threshold to below it', () => {
    const modelInputs = inputs({ expenses: 240_000, balance: 2_600_000 })
    const simulation = progressive(modelInputs, state(modelInputs), '2040-06-01')
    const byFy = new Map<number, typeof simulation.months>()
    for (const month of simulation.months) {
      const fy = month.progressiveInvestmentTax!.financialYearEnding
      byFy.set(fy, [...(byFy.get(fy) ?? []), month])
    }
    const rows = [...byFy.entries()].map(([fy, months]) => ({
      fy,
      opening: months[0]!.openingNonSuperBalanceNominal,
      grossedUpIncome: months.at(-1)!.progressiveInvestmentTax!.byPerson.owner!.grossedUpInvestmentIncomeYtd,
      progressiveTax: months.reduce((sum, month) => sum + month.progressiveInvestmentTax!.monthlyProgressiveTaxSettlementNominal, 0),
      expenses: months.reduce((sum, month) => sum + month.livingExpensesNominal, 0),
      withdrawals: months.reduce((sum, month) => sum + month.grossPortfolioWithdrawalsNominal, 0),
      closing: months.at(-1)!.closingNonSuperBalanceNominal,
    }))
    expect(rows[0]!.grossedUpIncome).toBeGreaterThan(TOP_THRESHOLD)
    const laterBelow = rows.find((row) => row.fy > rows[0]!.fy && row.grossedUpIncome < TOP_THRESHOLD)
    expect(laterBelow).toBeDefined()
    expect(rows.every((row) => row.expenses > row.progressiveTax)).toBe(true)
    console.log('TOP_BRACKET_DRAWDOWN', JSON.stringify([rows[0], laterBelow, rows.at(-1)]))
  })

  it('selects the first progressive pass and matches the exhaustive search near the top bracket', () => {
    const modelInputs = inputs({ expenses: 240_000, balance: 3_000_000, targetEnding: 2_700_000 })
    const end = '2027-06-01' as const
    const built = buildWorkingAccumulationPath({ inputs: modelInputs, projectionStartDate: START, projectionEndDate: addCalendarMonths(START, 3) })
    const boundaries = built.months.map((month) => solveAuthoritativeCapitalRequirement({
      inputs: modelInputs,
      retirementStartDate: month.month,
      projectionEndDate: end,
      retirementStartingState: state(modelInputs),
    }).requiredAccessibleCapitalAtRetirementNominal)
    const capitals = boundaries.map((boundary, index) =>
      boundary + (index < 2 ? -1 : 1),
    )
    const accumulationPath = { ...built, months: built.months.map((month, index) => ({ ...month, openingNonSuperBalanceNominal: capitals[index]!, openingNonSuperBalanceByPersonNominal: { owner: capitals[index]! } })) }
    const production = searchEarliestFireDate({ inputs: modelInputs, accumulationPath, projectionEndDate: end })
    const exhaustive = exhaustiveCandidateFireSearch({ inputs: modelInputs, accumulationPath, projectionEndDate: end })
    const trace = accumulationPath.months.map((month) => simulateRetirement({
      inputs: modelInputs,
      retirementStartDate: month.month,
      projectionEndDate: end,
      startingState: state(modelInputs, { owner: month.openingNonSuperBalanceNominal }),
      nonSuperTaxation: 'person_progressive_ytd',
    }).feasible)
    expect(trace).toEqual([false, false, true, true])
    expect(production.fireDate).toBe(accumulationPath.months[2]!.month)
    expect(production.fireDate).toBe(exhaustive.fireDate)
    console.log('TOP_BRACKET_CANDIDATES', JSON.stringify({ capitals, trace, selected: production.fireDate }))
  })

  it('has no capital-feasibility reversal across the threshold and taxes couple owners independently', () => {
    const modelInputs = inputs({ expenses: 240_000, balance: 3_000_000, targetEnding: 2_500_000 })
    const end = '2027-06-01' as const
    const trials = Array.from({ length: 31 }, (_, index) => 1_500_000 + index * 100_000).map((capital) => {
      const simulation = progressive(modelInputs, state(modelInputs, { owner: capital }), end)
      return { capital, grossedUpIncome: simulation.months.at(-1)!.progressiveInvestmentTax!.byPerson.owner!.grossedUpInvestmentIncomeYtd, firstYearTax: simulation.months.reduce((sum, month) => sum + month.progressiveInvestmentTax!.monthlyProgressiveTaxSettlementNominal, 0), endingAssets: simulation.endingInvestableAssetsNominal, feasible: simulation.feasible }
    })
    const reversals = trials.filter((trial, index) => index > 0 && trials[index - 1]!.feasible && !trial.feasible)
    expect(reversals).toHaveLength(0)
    expect(trials.some((trial) => trial.grossedUpIncome < TOP_THRESHOLD)).toBe(true)
    expect(trials.some((trial) => trial.grossedUpIncome > TOP_THRESHOLD)).toBe(true)
    const solved = solveAuthoritativeCapitalRequirement({ inputs: modelInputs, retirementStartDate: START, projectionEndDate: end, retirementStartingState: state(modelInputs) })
    expect(solved.simulationAtRequiredCapital.feasible).toBe(true)
    expect(progressive(modelInputs, state(modelInputs, { owner: solved.requiredAccessibleCapitalAtRetirementNominal - solved.toleranceNominal - 1 }), end).feasible).toBe(false)

    const coupleInputs = inputs({ people: 'couple', ownership: { you: 0.85, partner: 0.15 }, expenses: 0 })
    const couple = progressive(coupleInputs, state(coupleInputs, { you: 3_000_000, partner: 300_000 }), end)
    const finalTax = couple.months.at(-1)!.progressiveInvestmentTax!
    expect(finalTax.byPerson.you!.grossedUpInvestmentIncomeYtd).toBeGreaterThan(TOP_THRESHOLD)
    expect(finalTax.byPerson.partner!.grossedUpInvestmentIncomeYtd).toBeLessThan(TOP_THRESHOLD)
    expect(finalTax.cumulativeNetInvestmentTaxNominal).toBe(finalTax.byPerson.you!.cumulativeNetInvestmentTaxNominal + finalTax.byPerson.partner!.cumulativeNetInvestmentTaxNominal)
    console.log('TOP_BRACKET_SWEEP', JSON.stringify({ range: [trials[0]!.capital, trials.at(-1)!.capital], points: trials.length, reversals: reversals.length, thresholdRegion: trials.filter((trial) => Math.abs(trial.grossedUpIncome - TOP_THRESHOLD) < 25_000), solver: { required: solved.requiredAccessibleCapitalAtRetirementNominal, lower: solved.lowerInfeasibleBoundNominal, upper: solved.upperFeasibleBoundNominal }, couple: { youIncome: finalTax.byPerson.you!.grossedUpInvestmentIncomeYtd, youTax: finalTax.byPerson.you!.cumulativeNetInvestmentTaxNominal, partnerIncome: finalTax.byPerson.partner!.grossedUpInvestmentIncomeYtd, partnerTax: finalTax.byPerson.partner!.cumulativeNetInvestmentTaxNominal } }))
  })
})
