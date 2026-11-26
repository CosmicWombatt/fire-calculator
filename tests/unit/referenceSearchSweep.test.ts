import { expect, it } from 'vitest'

import { buildWorkingAccumulationPath } from '../../src/model/accumulate'
import { calculateFirePlan } from '../../src/model/calculateFirePlan'
import { searchEarliestFireDate, toRetirementOpeningState } from '../../src/model/candidateFireSearch'
import { compareISODates, getMonthTargetAgeReached, getProjectionStartMonth } from '../../src/model/dates'
import { createProjectedAustralianRuleRepository } from '../../src/rules/continuation'
import type { FireInputs } from '../../src/types/inputs'
import {
  exhaustiveCandidateFireSearch,
  referenceRetirementOpeningState,
} from '../helpers/exhaustiveCandidateFireSearch'
import { firePlanInputs } from '../helpers/firePlanInputs'
import { allFireScenarios, buildGoldenFireScenario } from '../helpers/fireScenarioRegistry'

// Keep these households aligned with couple() in fireDebtRecyclingOwnership.test.ts.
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

const debtRecyclingScenarios = [
  {
    id: 'debt-recycling-continue-repayments',
    build: () => couple('a', 'b', 'continue_repayments'),
  },
  {
    id: 'debt-recycling-pay-off',
    build: () => couple('a', 'b', 'pay_off'),
  },
]

function buildSearchInput(inputs: FireInputs) {
  const rules = createProjectedAustralianRuleRepository(inputs.assumptions.inflation)
  const projectionStartDate = getProjectionStartMonth(inputs.asOfDate)
  const youngestPerson = [...inputs.people].sort((a, b) => compareISODates(b.dateOfBirth, a.dateOfBirth))[0]!
  const projectionEndDate = getMonthTargetAgeReached(youngestPerson.dateOfBirth, inputs.assumptions.targetAge)
  const accumulationPath = buildWorkingAccumulationPath({
    inputs, projectionStartDate, projectionEndDate, rules,
  })
  return { inputs, accumulationPath, projectionEndDate, rules }
}

for (const { id, build } of [...allFireScenarios, ...debtRecyclingScenarios]) {
  it(`matches the exhaustive reference search for ${id}`, () => {
    const inputs = build()
    const searchInput = buildSearchInput(inputs)
    const production = searchEarliestFireDate(searchInput)
    const reference = exhaustiveCandidateFireSearch(searchInput)

    expect(production.fireDate).toBe(reference.fireDate)
    expect(production.diagnostics.candidateMonthsExamined).toEqual(reference.candidateMonthsExamined)
    const examined = new Set(reference.candidateMonthsExamined)
    for (const candidate of searchInput.accumulationPath.months) {
      if (examined.has(candidate.month)) {
        expect(toRetirementOpeningState(candidate), candidate.month)
          .toEqual(referenceRetirementOpeningState(candidate))
      }
    }
    expect(calculateFirePlan(inputs).financialIndependenceDate).toBe(reference.fireDate)
  })
}

it('covers FIRE candidates with debt character and retained excess offset', () => {
  const hasDebtCharacterAtFire = debtRecyclingScenarios.some(({ build }) => {
    const searchInput = buildSearchInput(build())
    const { fireDate } = exhaustiveCandidateFireSearch(searchInput)
    const candidate = searchInput.accumulationPath.months.find(({ month }) => month === fireDate)
    return candidate !== undefined && referenceRetirementOpeningState(candidate).debts.some(
      ({ debtCharacterState }) => debtCharacterState !== undefined,
    )
  })
  expect(hasDebtCharacterAtFire).toBe(true)

  const searchInput = buildSearchInput(buildGoldenFireScenario('golden-h5'))
  const { fireDate } = exhaustiveCandidateFireSearch(searchInput)
  const candidate = searchInput.accumulationPath.months.find(({ month }) => month === fireDate)
  expect(candidate).toBeDefined()
  expect(referenceRetirementOpeningState(candidate!).debts[0]!.mortgageExcessOffsetNominal)
    .toBeGreaterThan(0)
})
