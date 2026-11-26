import { describe, expect, it } from 'vitest'

import {
  solveAuthoritativeCapitalRequirement,
  type AuthoritativeCapitalRequirementInput,
} from '../../src/model/authoritativeCapitalRequirement'
import { buildAuthoritativeCapitalTrialState } from '../../src/model/authoritativeCapitalTrialState'
import {
  simulateRetirement,
  type RetirementSimulationResult,
  type RetirementStartingState,
} from '../../src/model/retirementSimulation'
import { medicareRules2026_27 } from '../../src/rules/medicare/2026-27'
import { residentIncomeTaxRules2026_27 } from '../../src/rules/tax/2026-27'
import type { FireInputs, PersonInputs } from '../../src/types/inputs'
import { rng } from '../helpers/fireScenarioRegistry'

type Scenario = Pick<AuthoritativeCapitalRequirementInput,
  'inputs' | 'retirementStartDate' | 'projectionEndDate' | 'retirementStartingState'>
type Draw = (min: number, max: number) => number
type GenerateScenario = (draw: Draw, index: number) => Scenario

const asOfDate = '2026-07-01'
const { individualThreshold, individualPhaseInLimit, familyThreshold } = medicareRules2026_27
const residentBrackets = residentIncomeTaxRules2026_27.residentRates.value
const lowerTaxThreshold = residentBrackets[2]!.threshold
const upperTaxThreshold = residentBrackets[3]!.threshold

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

function couple() {
  return [person('you'), person('partner')]
}

function inputs({
  people = [person('you')],
  expensesAnnual = 24_000,
  returnRate = 0,
  incomeShare = 0,
  franking = 0,
  targetEnding = 0,
}: {
  people?: PersonInputs[]
  expensesAnnual?: number
  returnRate?: number
  incomeShare?: number
  franking?: number
  targetEnding?: number
} = {}): FireInputs {
  const equalShares = Object.fromEntries(people.map(({ id }) => [id, 1 / people.length]))
  return {
    asOfDate,
    household: {
      relationshipStatus: people.length === 1 ? 'single' : 'couple',
      homeownership: 'homeowner',
      assumeAgePensionResidenceEligible: false,
    },
    assumptions: {
      inflation: 0,
      nonSuperNominalReturnAfterFeesBeforeTax: returnRate,
      superNominalReturnAfterFeesBeforeTax: 0,
      incomeReturnShare: incomeShare,
      frankingCreditRate: franking,
      targetAge: 100,
      targetEndingBalanceReal: targetEnding,
      additionalWorkAfterFireMonths: 0,
      retirementCashReserveMonths: 0,
    },
    people,
    nonSuper: {
      balance: 0,
      ownershipShareByPerson: equalShares,
      futureAdditionsOwnershipShareByPerson: { ...equalShares },
    },
    expenses: [{ id: 'living', name: 'Living', annualAmount: expensesAnnual }],
    debts: [],
  }
}

function scenario(
  modelInputs: FireInputs,
  capital = 3_000_000,
  projectionEndDate = '2027-06-01',
  retirementStartDate = asOfDate,
): Scenario {
  modelInputs.nonSuper.balance = capital
  return {
    inputs: modelInputs,
    retirementStartDate,
    projectionEndDate,
    retirementStartingState: {
      nonSuperInvestmentsBalanceNominal: capital,
      nonSuperBalanceByPersonNominal: Object.fromEntries(modelInputs.people.map(({ id }) => [
        id, capital * modelInputs.nonSuper.ownershipShareByPerson[id]!,
      ])),
      people: modelInputs.people.map(({ id, superBalance }) => ({
        personId: id,
        accumulationSuperBalanceNominal: superBalance,
        retirementPhaseSuperBalanceNominal: 0,
        retirementPhaseCommenced: false,
      })),
      debts: [],
    },
  }
}

function simulateAt(request: Scenario, capital: number) {
  return simulateRetirement({
    inputs: request.inputs,
    retirementStartDate: request.retirementStartDate,
    projectionEndDate: request.projectionEndDate,
    startingState: buildAuthoritativeCapitalTrialState({
      inputs: request.inputs,
      candidateState: request.retirementStartingState,
      trialNonSuperNominal: capital,
    }),
    nonSuperTaxation: 'person_progressive_ytd',
  })
}

function verifyFamily(
  family: string,
  seed: number,
  generate: GenerateScenario,
  { count = 6, minimumPositive = 3 } = {},
) {
  const random = rng(seed)
  const draw: Draw = (min, max) => min + (max - min) * random()
  let positiveRequirements = 0
  const solvedScenarios: {
    request: Scenario
    required: number
    atRequired: RetirementSimulationResult
  }[] = []

  for (let index = 0; index < count; index++) {
    const request = generate(draw, index)
    const context = `${family}, seed ${seed}, scenario index ${index}`
    const result = solveAuthoritativeCapitalRequirement(request)
    const required = result.requiredAccessibleCapitalAtRetirementNominal
    const actual = request.retirementStartingState.nonSuperInvestmentsBalanceNominal
    const fail = (message: string): never => {
      throw new Error(`${context}: ${message}\n${JSON.stringify(request, null, 2)}`)
    }

    const atRequired = simulateAt(request, required)
    const belowRequired = required >= 1 ? simulateAt(request, required - 1).feasible : undefined
    if (!atRequired.feasible || belowRequired === true) {
      fail(`Missing feasibility boundary: ${required} feasible=${atRequired.feasible}, ` +
        (belowRequired === undefined
          ? `lower neighbour ${required - 1} outside the non-negative domain`
          : `${required - 1} feasible=${belowRequired}`))
    }

    if (required > 0) {
      positiveRequirements++
      const lower = result.lowerInfeasibleBoundNominal
      expect(lower, context).not.toBeNull()
      expect(result.upperFeasibleBoundNominal - lower!, context).toBeLessThanOrEqual(result.toleranceNominal)
    }

    const capitals = [
      0, required / 4, required / 2, 3 * required / 4, required - 1, required, required + 1,
      1.25 * required, 2 * required, 4 * required, actual,
      ...Array.from({ length: 8 }, () => draw(0, 3 * Math.max(required, actual, 1))),
    ].filter((capital) => capital >= 0).sort((left, right) => left - right)

    let lastFeasible: number | undefined
    for (const capital of new Set(capitals)) {
      const feasible = simulateAt(request, capital).feasible
      if (feasible) {
        lastFeasible = capital
      } else if (lastFeasible !== undefined) {
        fail(`Feasibility reversal: ${lastFeasible} feasible=true, ${capital} feasible=false`)
      }
    }
    solvedScenarios.push({ request, required, atRequired })
  }

  expect(positiveRequirements, `${family}, seed ${seed}: positive capital requirements`)
    .toBeGreaterThanOrEqual(minimumPositive)
  return solvedScenarios
}

function firstFinancialYearIncomes(simulation: RetirementSimulationResult): number[] {
  const firstYear = simulation.months[0]!.progressiveInvestmentTax!.financialYearEnding
  const lastMonthOfFirstYear = simulation.months.findLast(
    ({ progressiveInvestmentTax }) => progressiveInvestmentTax?.financialYearEnding === firstYear,
  )!
  return Object.values(lastMonthOfFirstYear.progressiveInvestmentTax!.byPerson)
    .map(({ grossedUpInvestmentIncomeYtd }) => grossedUpInvestmentIncomeYtd)
}

function totalDeductibleInterest(simulation: RetirementSimulationResult): number {
  return simulation.months.flatMap(({ debts }) => debts)
    .reduce((total, { deductibleInterestNominal }) => total + (deductibleInterestNominal ?? 0), 0)
}

function randomBirthDate(draw: Draw, from: string, through: string): string {
  const dayMs = 86_400_000
  const firstDay = Date.parse(from) / dayMs
  const lastDay = Date.parse(through) / dayMs
  return new Date(Math.floor(draw(firstDay, lastDay + 1)) * dayMs).toISOString().slice(0, 10)
}

function mortgageScenario(draw: Draw, index: number): Scenario {
  const principal = draw(50_000, 500_000)
  const annualInterestRate = draw(0.04, 0.07)
  const monthlyRate = annualInterestRate / 12
  const excessOffset = draw(0, 50_000)
  const ringfencedOffset = 10_000
  const modelInputs = inputs({ returnRate: 0.05 })
  modelInputs.debts = [{
    id: 'home', name: 'Home', type: 'mortgage',
    currentPrincipalBalance: principal,
    scheduledMonthlyRepaymentExcludingFees: principal * monthlyRate / (1 - (1 + monthlyRate) ** (-20 * 12)),
    annualInterestRate,
    annualFees: 120,
    repaymentType: 'principalAndInterest',
    currentOffsetBalance: ringfencedOffset + excessOffset,
    minimumRingfencedOffsetBalance: ringfencedOffset,
    prioritiseOffsetDuringAccumulation: index % 3 === 1,
    mortgageAtRetirement: index % 3 === 0 ? 'continue_repayments' : 'pay_off',
  }]
  const request = scenario(modelInputs)
  request.retirementStartingState.debts = [{
    debtId: 'home',
    principalBalanceNominal: principal,
    mortgageExcessOffsetNominal: excessOffset,
  }]
  return request
}

function debtRecyclingScenario(draw: Draw, index: number): Scenario {
  const scale = draw(0.2, 1.5)
  const ordinaryBalance = 700_000
  const recycledBalance = 300_000 * scale
  const deductiblePrincipal = 250_000 * scale
  const principal = 600_000
  const ordinaryGain = ordinaryBalance * draw(0, 0.6)
  const recycledGain = recycledBalance * draw(0, 0.6)
  const split = (total: number) => ({ you: total * 0.6, partner: total * 0.4 })
  const pool = (balance: number, gain: number) => ({
    balanceByPersonNominal: split(balance),
    openingGainLinkedMarketValueByPersonNominal: split(balance),
    openingEmbeddedGainRemainingByPersonNominal: split(gain),
  })
  const payOff = index % 2 === 1
  const annualInterestRate = draw(0.05, 0.07)
  const monthlyRate = annualInterestRate / 12
  const modelInputs = inputs({
    people: [person('you'), person('partner', '1952-01-01')],
    expensesAnnual: 600_000,
    returnRate: draw(0.06, 0.09),
    incomeShare: draw(0.4, 0.8),
    franking: draw(0, 0.5),
  })
  modelInputs.household.assumeAgePensionResidenceEligible = true
  modelInputs.nonSuper.ownershipShareByPerson = split(1)
  modelInputs.nonSuper.currentUnrealisedCapitalGain = ordinaryGain + recycledGain
  modelInputs.debts = [{
    id: 'mortgage', name: 'Mortgage', type: 'mortgage',
    currentPrincipalBalance: principal,
    scheduledMonthlyRepaymentExcludingFees: principal * monthlyRate / (1 - (1 + monthlyRate) ** (-20 * 12)),
    annualInterestRate,
    annualFees: 0,
    repaymentType: 'principalAndInterest',
    currentOffsetBalance: 0,
    minimumRingfencedOffsetBalance: 0,
    prioritiseOffsetDuringAccumulation: payOff,
    mortgageAtRetirement: payOff ? 'pay_off' : 'continue_repayments',
    debtRecycling: {
      enabled: true,
      currentDeductibleDebt: deductiblePrincipal,
      currentDebtRecycledInvestmentsBalance: recycledBalance,
      ownershipShareByPerson: split(1),
    },
  }]
  const request = scenario(modelInputs, ordinaryBalance + recycledBalance, '2026-12-01')
  const startingState: RetirementStartingState = request.retirementStartingState
  startingState.fireNonSuperState = {
    ordinary: pool(ordinaryBalance, ordinaryGain),
    debtRecycled: pool(recycledBalance, recycledGain),
    linkedDebtRecycledMarketValueNominal: recycledBalance,
    linkedDeductiblePrincipalNominal: deductiblePrincipal,
    linkedDeductiblePrincipalByPersonNominal: split(deductiblePrincipal),
  }
  startingState.debts = [{
    debtId: 'mortgage',
    principalBalanceNominal: principal,
    debtCharacterState: {
      privateDebtNominal: principal - deductiblePrincipal,
      deductibleDebtNominal: deductiblePrincipal,
      linkedDeductiblePrincipalNominal: deductiblePrincipal,
      linkedDeductiblePrincipalByPersonNominal: split(deductiblePrincipal),
    },
  }]
  return request
}

describe('authoritative capital feasibility monotonicity (MODEL §14.8)', () => {
  it('has no reversal and exact $1 neighbours across tax thresholds', () => {
    const solved = verifyFamily('tax thresholds', 16_001, (draw) => scenario(inputs({
      returnRate: draw(0.05, 0.10),
      incomeShare: draw(0.2, 1),
      franking: draw(0, 0.8),
      expensesAnnual: draw(20_000, 250_000),
      targetEnding: draw(0, 4_000_000),
    })))
    const incomes = solved.flatMap(({ atRequired }) => firstFinancialYearIncomes(atRequired))
    const context = `First financial year grossed-up investment incomes at R: ${incomes.join(', ')}`
    expect(Math.min(...incomes), context).toBeLessThan(lowerTaxThreshold)
    expect(Math.max(...incomes), context).toBeGreaterThan(upperTaxThreshold)
  }, 30_000)

  it('has no reversal and exact $1 neighbours across Medicare', () => {
    const solved = verifyFamily('Medicare', 16_002, (draw, index) => {
      const single = index % 2 === 0
      const people = single ? [person('you')] : couple()
      return scenario(inputs({
        people,
        returnRate: 0.08,
        incomeShare: 1,
        expensesAnnual: draw(15_000, 45_000),
        targetEnding: single ? draw(365_000, 435_000) : draw(750_000, 1_100_000),
      }), 700_000 * people.length)
    })
    const incomes = solved.map(({ atRequired }) => firstFinancialYearIncomes(atRequired))
    const context = `First financial year grossed-up investment incomes by household at R: ${JSON.stringify(incomes)}`
    expect(incomes.some(([income, partnerIncome]) =>
      partnerIncome === undefined && income! > individualThreshold.value && income! < individualPhaseInLimit.value,
    ), context).toBe(true)
    expect(incomes.some((owners) =>
      owners.length === 2 &&
      owners.reduce((total, income) => total + income, 0) > familyThreshold.value &&
      owners.some((income) => income > individualThreshold.value),
    ), context).toBe(true)
  }, 30_000)

  it('has no reversal and exact $1 neighbours across Age Pension thresholds', () => {
    const solved = verifyFamily('Age Pension thresholds', 16_003, (draw, index) => {
      const modelInputs = inputs({
        people: index % 2 === 0 ? [person('you')] : couple(),
        returnRate: draw(0.03, 0.06),
        incomeShare: draw(0.3, 0.7),
        expensesAnnual: draw(30_000, 90_000),
      })
      modelInputs.household.assumeAgePensionResidenceEligible = true
      modelInputs.household.homeownership = Math.floor(index / 2) % 2 === 0 ? 'homeowner' : 'nonHomeowner'
      const capital = draw(200_000, 1_500_000)
      modelInputs.assumptions.targetEndingBalanceReal = draw(0, 1_200_000)
      return scenario(modelInputs, capital)
    })
    const incomes = solved.map(({ atRequired }) => atRequired.months[0]!.agePensionIncomeNominal)
    const context = `First-month Age Pension incomes at R: ${incomes.join(', ')}`
    expect(incomes.filter((income) => income > 0).length, context).toBeGreaterThanOrEqual(2)
    expect(incomes, context).toContain(0)
  }, 30_000)

  it('has no reversal and exact $1 neighbours across ownership mixtures', () => {
    const solved = verifyFamily('ownership mixtures', 16_004, (draw, index) => {
      const modelInputs = inputs({
        people: couple(),
        returnRate: 0.08,
        incomeShare: draw(0.5, 1),
        expensesAnnual: draw(40_000, 200_000),
        targetEnding: draw(500_000, 3_000_000),
      })
      const capital = index % 3 === 0 ? 0 : 3_000_000
      const governingShare = index === 1 ? 0 : index === 2 ? 1 : draw(0.1, 0.9)
      const shares = { you: governingShare, partner: 1 - governingShare }
      if (capital === 0) {
        modelInputs.nonSuper.futureAdditionsOwnershipShareByPerson = shares
      } else {
        modelInputs.nonSuper.ownershipShareByPerson = shares
      }
      return scenario(modelInputs, capital)
    })
    const shares = solved.map(({ request, atRequired }) => {
      const opening = atRequired.months[0]!
      const share = opening.openingNonSuperBalanceByPersonNominal.you! / opening.openingNonSuperBalanceNominal
      const { nonSuper } = request.inputs
      const governingShares = nonSuper.balance === 0
        ? nonSuper.futureAdditionsOwnershipShareByPerson
        : nonSuper.ownershipShareByPerson
      expect(share, `Opening trial ownership share at R for candidate capital ${nonSuper.balance}`)
        .toBeCloseTo(governingShares.you!, 10)
      return share
    })
    expect(shares.filter((share) => share > 0 && share < 1).length, `Opening trial shares at R: ${shares}`)
      .toBeGreaterThanOrEqual(3)
    const incomes = solved.map(({ atRequired }) => firstFinancialYearIncomes(atRequired))
    const context = `First financial year grossed-up investment incomes by owner at R: ${JSON.stringify(incomes)}`
    const bothEarnIncome = incomes.filter(([you, partner]) => you! > 0 && partner! > 0)
    expect(bothEarnIncome.length, context).toBeGreaterThanOrEqual(2)
    expect(bothEarnIncome.some((owners) =>
      Math.min(...owners) < lowerTaxThreshold && Math.max(...owners) > lowerTaxThreshold,
    ), context).toBe(true)
  }, 30_000)

  it('has no reversal and exact $1 neighbours across withdrawal transitions', () => {
    const solved = verifyFamily('withdrawal transitions', 16_005, (draw, index) => {
      // Half the draws use smaller super balances so zero capital cannot fund the horizon.
      const maxAccumulation = index % 2 === 0 ? 15_000 : 600_000
      const maxRetirementPhase = index % 2 === 0 ? 15_000 : 400_000
      const people = [person('you'), person('partner', '1952-01-01')]
      const modelInputs = inputs({ people, expensesAnnual: draw(50_000, 150_000) })
      modelInputs.assumptions.superNominalReturnAfterFeesBeforeTax = draw(0, 0.06)
      const request = scenario(modelInputs, 3_000_000, '2028-06-01')
      request.retirementStartingState.people = people.map((owner) => {
        const accumulation = draw(0, maxAccumulation)
        const retirementPhase = draw(0, maxRetirementPhase)
        owner.superBalance = accumulation + retirementPhase
        return {
          personId: owner.id,
          accumulationSuperBalanceNominal: accumulation,
          retirementPhaseSuperBalanceNominal: retirementPhase,
          retirementPhaseCommenced: retirementPhase > 0,
        }
      })
      return request
    }, { count: 8, minimumPositive: 4 })
    expect(solved.some(({ atRequired }) => {
      const withdrawals = atRequired.months.flatMap((month) => month.withdrawals)
      const firstNonSuper = withdrawals.findIndex(({ accountType, amount }) => accountType === 'non_super' && amount > 0)
      return firstNonSuper >= 0 && withdrawals.slice(firstNonSuper + 1).some(({ accountType, amount }) =>
        (accountType === 'retirement_phase_super' || accountType === 'accessible_accumulation_super') && amount > 0,
      )
    }), 'Non-super withdrawals followed by super withdrawals at R').toBe(true)
  }, 30_000)

  it('has no reversal and exact $1 neighbours across super-access transitions', () => {
    const solved = verifyFamily('super-access transitions', 16_006, (draw, index) => {
      // Half the draws need a bridge before the younger owner's first access.
      const bridge = index % 2 === 0
      const people = [
        person('you', '1960-01-01'),
        person('partner', randomBirthDate(draw, bridge ? '1967-04-01' : '1966-01-01', '1967-06-30')),
      ]
      people[0]!.superBalance = draw(100_000, bridge ? 130_000 : 800_000)
      people[1]!.superBalance = draw(100_000, 800_000)
      return scenario(inputs({ people, expensesAnnual: 180_000 }), 3_000_000, '2028-06-01')
    }, { count: 8, minimumPositive: 4 })
    expect(solved.some(({ required, atRequired }) => {
      const [older, younger] = atRequired.months[0]!.people
      return required > 0 && older!.superAccessibleAtOpening && !younger!.superAccessibleAtOpening &&
        atRequired.months.some(({ people }) => people[1]!.superAccessibleForEndOfMonth)
    }), 'Positive R with the older owner accessible at opening and later access for the younger owner').toBe(true)
  }, 30_000)

  it('has no reversal and exact $1 neighbours across mortgage states', () => {
    const solved = verifyFamily('mortgage states', 16_007, mortgageScenario)
    const exercisedModes = solved.flatMap(({ request, atRequired }) => {
      const mortgage = request.inputs.debts[0]!
      const openingDebt = atRequired.months[0]!.debts[0]!
      if (openingDebt.strategy === 'continue_repayments' && openingDebt.repaymentExcludingFeesNominal > 0) {
        return ['continue repayments']
      }
      if (openingDebt.strategy === 'pay_off' && atRequired.months[0]!.openingMortgagePayoffFundedNominal > 0) {
        return [mortgage.prioritiseOffsetDuringAccumulation ? 'pay off with offset priority' : 'pay off without offset priority']
      }
      return []
    })
    expect(exercisedModes).toEqual(expect.arrayContaining([
      'continue repayments', 'pay off with offset priority', 'pay off without offset priority',
    ]))
  }, 30_000)

  it('has no reversal and exact $1 neighbours across debt recycling', () => {
    const solved = verifyFamily('debt recycling', 16_008, debtRecyclingScenario)
    const capitals = solved.map(({ request, required }) => ({
      required,
      actual: request.retirementStartingState.nonSuperInvestmentsBalanceNominal,
    }))
    expect(capitals.filter(({ required, actual }) => required < actual).length, JSON.stringify(capitals))
      .toBeGreaterThanOrEqual(2)
    const interest = solved.flatMap(({ request, required, atRequired }) => {
      const actual = request.retirementStartingState.nonSuperInvestmentsBalanceNominal
      if (required >= actual) return []
      const atActual = simulateAt(request, actual)
      return [{
        required,
        actual,
        openingDeductibleDebtAtRequired: atRequired.months[0]!.debts[0]!.openingDebtCharacterState.deductibleDebtNominal,
        openingDeductibleDebtAtActual: atActual.months[0]!.debts[0]!.openingDebtCharacterState.deductibleDebtNominal,
        interestAtRequired: totalDeductibleInterest(atRequired),
        interestAtActual: totalDeductibleInterest(atActual),
      }]
    })
    expect(interest.some((trial) =>
      trial.openingDeductibleDebtAtRequired < trial.openingDeductibleDebtAtActual &&
      trial.interestAtRequired > 0 && trial.interestAtRequired < trial.interestAtActual,
    ), `Opening deductible debt and total deductible interest at R and A: ${JSON.stringify(interest)}`).toBe(true)
  }, 30_000)

  it('has no reversal and exact $1 neighbours across ending target and partial first year', () => {
    const solved = verifyFamily('ending target and partial first year', 16_009, (draw, index) => {
      const partial = index % 2 === 1
      return scenario(inputs({
        targetEnding: draw(0, 1_000_000),
        returnRate: draw(0.03, 0.08),
        expensesAnnual: draw(20_000, 80_000),
        incomeShare: draw(0.4, 1),
        franking: draw(0, 0.5),
      }), 3_000_000, partial ? '2027-09-01' : '2027-06-01', partial ? '2026-10-01' : asOfDate)
    })
    const incomes = solved
      .filter(({ request, required }) => request.retirementStartDate === '2026-10-01' && required > 0)
      .flatMap(({ atRequired }) => firstFinancialYearIncomes(atRequired))
    expect(incomes.length, 'Partial first financial years with R > 0').toBeGreaterThan(0)
    expect(Math.min(...incomes), `Partial first financial year grossed-up investment incomes at R: ${incomes}`)
      .toBeGreaterThan(0)
    expect(solved.some(({ request, required }) => {
      if (required < 1) return false
      const belowRequired = simulateAt(request, required - 1)
      return belowRequired.allRequiredCashFlowsFunded && !belowRequired.targetEndingBalanceMet
    }), 'The ending target makes R − 1 infeasible despite funded cash flows').toBe(true)
  }, 30_000)
})
