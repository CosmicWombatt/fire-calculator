import { describe, expect, it } from 'vitest'

import { buildWorkingAccumulationPath } from '../../src/model/accumulate'
import { toRetirementOpeningState } from '../../src/model/candidateFireSearch'
import { addCalendarMonths } from '../../src/model/dates'
import {
  allocateOpeningMortgageOffset,
  calculateDebtMortgageMonth,
  calculateMortgageMonth,
  releaseExcessMortgageOffset,
} from '../../src/model/debt'
import {
  calculateWorkingDebtRecycling,
  createFireMortgageDebtCharacterState,
} from '../../src/model/fireInfrastructureState'
import { simulateRetirement } from '../../src/model/retirementSimulation'
import { validateInputs } from '../../src/model/validateInputs'
import { createProjectedAustralianRuleRepository } from '../../src/rules/continuation'
import type { MortgageInput } from '../../src/types/inputs'
import { firePlanInputs } from '../helpers/firePlanInputs'
import { rng } from '../helpers/fireScenarioRegistry'
import {
  mortgageOffsetReference,
  type MortgageOffsetReferenceInput,
  type MortgageOffsetReferenceMonth,
  type MortgageOffsetReferenceOpening,
  type MortgageOffsetReferenceResult,
} from '../helpers/mortgageOffsetReference'

const tolerance = 1e-6
const seed = 23_196
const rules = createProjectedAustralianRuleRepository(0)
const owner = { 'person-a': 1 }

const base: MortgageOffsetReferenceInput = {
  principal: 12_000,
  annualInterestRate: 0.12,
  scheduledMonthlyRepaymentExcludingFees: 4_100,
  annualFees: 120,
  currentOffsetBalance: 0,
  emergencyFund: 0,
  prioritiseOffsetDuringAccumulation: false,
  months: 4,
}

const directOffset = { ...base, currentOffsetBalance: 5_000, emergencyFund: 2_000 }
const prioritised = { ...directOffset, prioritiseOffsetDuringAccumulation: true }
const dr = { enabled: true, currentDeductibleDebt: 4_000 }
const openingRecycling = {
  ...base, currentOffsetBalance: 7_000, emergencyFund: 2_000, debtRecycling: dr,
}

const handCases: [string, MortgageOffsetReferenceInput][] = [
  ['no offset and capped final repayment', base],
  ['ring-fenced Emergency fund and direct investment', directOffset],
  ['prioritise offset and release excess at payoff', prioritised],
  ['opening offset above useful capacity', { ...prioritised, currentOffsetBalance: 20_000 }],
  ['month-one surplus and direct remainder', { ...prioritised, monthlyPositiveWorkingSurplus: [3_000] }],
  ['two months of surplus (§12.5)', { ...prioritised, monthlyPositiveWorkingSurplus: [3_000, 500] }],
  ['opening pay_off from offset and accessible assets', { ...prioritised, payOffAtStartOfMonth: 2 }],
  ['NDD-first offset and matched principal reductions', {
    ...base, annualFees: 0, currentOffsetBalance: 2_000, emergencyFund: 2_000,
    debtRecycling: dr, months: 1,
  }],
  ['opening excess offset recycled through private debt', { ...openingRecycling, months: 1 }],
  ['opening excess beyond private debt goes direct', { ...openingRecycling, currentOffsetBalance: 12_000, months: 1 }],
  ['DR final baseline cap and zero closing debt', openingRecycling],
  ['repayment between modelled and gross interest caps the offset savings', {
    ...base, principal: 12_000, annualFees: 0, scheduledMonthlyRepaymentExcludingFees: 80,
    currentOffsetBalance: 6_000, emergencyFund: 6_000,
    debtRecycling: { enabled: true, currentDeductibleDebt: 6_000 }, months: 1,
  }],
  ['both offset savings exceed principal paid: private saving first (§12.1)', {
    ...base, principal: 12_000, annualFees: 0, scheduledMonthlyRepaymentExcludingFees: 80,
    currentOffsetBalance: 6_000, emergencyFund: 6_000,
    debtRecycling: { enabled: true, currentDeductibleDebt: 8_000 }, months: 1,
  }],
  ['offset spills to deductible debt', {
    ...base, annualFees: 0, currentOffsetBalance: 2_000, emergencyFund: 2_000,
    debtRecycling: { enabled: true, currentDeductibleDebt: 11_000 }, months: 2,
  }],
]

const invalidCases: [string, Partial<MortgageOffsetReferenceInput>][] = [
  ['MORTGAGE_NEGATIVE_AMORTISATION', { scheduledMonthlyRepaymentExcludingFees: 120 }],
  ['INCOMPATIBLE_WORKING_MORTGAGE_STRATEGIES', { prioritiseOffsetDuringAccumulation: true, debtRecycling: dr }],
  ['DEBT_PRINCIPAL_NOT_POSITIVE', { principal: 0 }],
  ['DEBT_REPAYMENT_NOT_POSITIVE', { scheduledMonthlyRepaymentExcludingFees: 0 }],
  ['INVALID_DEBT_RECYCLING_DEBT', { debtRecycling: { ...dr, currentDeductibleDebt: -1 } }],
  ['INVALID_DEBT_RECYCLING_DEBT', { debtRecycling: { ...dr, currentDeductibleDebt: 12_001 } }],
  ['DISABLED_DEBT_RECYCLING_HAS_OPENING_STATE', { debtRecycling: { enabled: false, currentDeductibleDebt: 1 } }],
  ['CURRENT_OFFSET_BELOW_EMERGENCY_FUND', { currentOffsetBalance: 1_000, emergencyFund: 2_000 }],
]

function mortgageInput(input: MortgageOffsetReferenceInput): MortgageInput {
  return {
    id: 'mortgage',
    name: 'Mortgage',
    type: 'mortgage',
    repaymentType: 'principalAndInterest',
    currentPrincipalBalance: input.principal,
    annualInterestRate: input.annualInterestRate,
    scheduledMonthlyRepaymentExcludingFees: input.scheduledMonthlyRepaymentExcludingFees,
    annualFees: input.annualFees,
    currentOffsetBalance: input.currentOffsetBalance,
    minimumRingfencedOffsetBalance: input.emergencyFund,
    prioritiseOffsetDuringAccumulation: input.prioritiseOffsetDuringAccumulation,
    mortgageAtRetirement: input.payOffAtStartOfMonth === undefined ? 'continue_repayments' : 'pay_off',
    ...(input.debtRecycling && {
      debtRecycling: {
        ...input.debtRecycling,
        currentDebtRecycledInvestmentsBalance: input.debtRecycling.enabled ? 1 : 0,
        ownershipShareByPerson: owner,
      },
    }),
  }
}

type ComparedMonth = Pick<MortgageOffsetReferenceMonth,
  'interest' | 'principalPaid' | 'fee' | 'closingPrincipal' | 'closingOffsetBalance' |
  'releasedExcessOffset' | 'privateInterest' | 'deductibleInterest' | 'closingPrivateDebt' |
  'closingDeductibleDebt' | 'payoffFromOffset' | 'remainingMortgagePayoff' |
  'surplusToOffset' | 'surplusToNonSuper'>

interface EngineProjection {
  opening: MortgageOffsetReferenceOpening
  months: ComparedMonth[]
}

// MODEL §12.1–12.2. Use the same DR options as the accumulation path.
function projectMortgageMonths(loan: MortgageInput, months: number): EngineProjection {
  const allocation = allocateOpeningMortgageOffset(loan)
  const character = createFireMortgageDebtCharacterState(loan)
  const debt = calculateWorkingDebtRecycling(
    character,
    loan.debtRecycling?.enabled ? allocation.cashForInvestment : 0,
  )
  const opening = {
    openingOffsetBalance: allocation.openingOffset,
    openingToOrdinaryNonSuper: allocation.cashForInvestment - debt.recycledAmountNominal,
    openingRecycledAmount: debt.recycledAmountNominal,
    openingPrivateDebt: debt.privateDebtNominal,
    openingDeductibleDebt: debt.deductibleDebtNominal,
  }
  const emergencyFund = loan.minimumRingfencedOffsetBalance
  let excess = allocation.retainedExcessOffset
  let privateDebt = opening.openingPrivateDebt
  let deductibleDebt = opening.openingDeductibleDebt

  return {
    opening,
    months: Array.from({ length: months }, () => {
      const split = loan.debtRecycling?.enabled
        ? calculateDebtMortgageMonth(loan, { privateDebt, deductibleDebt, offset: emergencyFund + excess }, {
          offsetAllocation: 'private_then_deductible',
          offsetPrincipalAcceleration: 'matched_character',
        })
        : undefined
      const month = split ?? calculateMortgageMonth(loan, privateDebt, excess)
      privateDebt = split?.closingDebtState.privateDebt ?? month.closingPrincipalBalance
      deductibleDebt = split?.closingDebtState.deductibleDebt ?? 0
      const release = releaseExcessMortgageOffset(excess, emergencyFund, month.closingPrincipalBalance)
      excess = release.retainedExcessOffset
      return {
        interest: month.interest,
        principalPaid: month.principalPaid,
        fee: month.fees,
        closingPrincipal: month.closingPrincipalBalance,
        closingOffsetBalance: emergencyFund + excess,
        releasedExcessOffset: release.releasedExcessOffset,
        privateInterest: split?.privateInterest ?? month.interest,
        deductibleInterest: split?.deductibleInterest ?? 0,
        closingPrivateDebt: privateDebt,
        closingDeductibleDebt: deductibleDebt,
        payoffFromOffset: 0,
        remainingMortgagePayoff: 0,
        surplusToOffset: 0,
        surplusToNonSuper: 0,
      }
    }),
  }
}

function compareMoney(actual: number, expected: number, field: string): void {
  expect(Math.abs(actual - expected), `${field}: engine ${actual}, reference ${expected}`).toBeLessThanOrEqual(tolerance)
}

function projectHousehold(
  input: MortgageOffsetReferenceInput,
  loan: MortgageInput,
  reference: MortgageOffsetReferenceResult,
  surplus = input.monthlyPositiveWorkingSurplus,
): EngineProjection {
  const inputs = firePlanInputs()
  inputs.debts = [loan]
  const projectionStartDate = inputs.asOfDate
  const projectionEndDate = addCalendarMonths(projectionStartDate, input.months - 1)
  const payoffIndex = input.payOffAtStartOfMonth === undefined ? undefined : input.payOffAtStartOfMonth - 1
  const workingEnd = payoffIndex === undefined ? projectionEndDate : addCalendarMonths(projectionStartDate, payoffIndex)

  if (surplus !== undefined) {
    // Back out dated living expenses from a fixed, tax-neutral salary to
    // supply the seeded net cash. Use reference cash outflows so any engine
    // repayment or fee difference is still visible in the resulting surplus.
    const monthlySalary = loan.scheduledMonthlyRepaymentExcludingFees + loan.annualFees / 12 + 5_000
    inputs.people[0].annualSalaryExcludingSuper = monthlySalary * 12
    inputs.people[0].annualTaxDeductions = monthlySalary * 12
    inputs.people[0].employerSuperRate = 0
    inputs.expenses = reference.months.map((row, index) => {
      const month = addCalendarMonths(projectionStartDate, index)
      const target = typeof surplus === 'number' ? surplus : (surplus[index] ?? 0)
      return {
        id: month,
        name: 'Working expenses',
        startDate: month,
        endDate: addCalendarMonths(month, 1),
        annualAmount: (monthlySalary - row.cashRepaymentExcludingFees - row.fee - target) * 12,
      }
    })
  } else {
    // Keep accessible assets available to fund the retirement transition.
    inputs.nonSuper.balance = loan.currentPrincipalBalance * 10
  }
  const { months } = buildWorkingAccumulationPath({
    inputs, projectionStartDate, projectionEndDate: workingEnd, rules,
  })
  const first = months[0]
  const firstDebt = first.debts[0]
  const opening = {
    openingOffsetBalance: firstDebt.openingOffsetBalanceNominal!,
    openingToOrdinaryNonSuper: first.openingDirectRemainderNominal!,
    openingRecycledAmount: first.openingRecycledNominal!,
    openingPrivateDebt: firstDebt.openingDebtCharacterState!.privateDebtNominal,
    openingDeductibleDebt: firstDebt.openingDebtCharacterState!.deductibleDebtNominal,
  }
  const rows: ComparedMonth[] = months.slice(0, payoffIndex ?? months.length).map((month) => {
    const debt = month.debts[0]
    return {
      interest: debt.interestNominal,
      principalPaid: debt.repaymentExcludingFeesNominal - debt.interestNominal,
      fee: debt.feesNominal,
      closingPrincipal: debt.closingPrincipalBalanceNominal,
      closingOffsetBalance: month.ringfencedOffsetEmergencyCashNominal + debt.closingMortgageExcessOffsetNominal,
      releasedExcessOffset: month.releasedExcessOffsetNominal!,
      privateInterest: debt.privateInterestNominal!,
      deductibleInterest: debt.deductibleInterestNominal!,
      closingPrivateDebt: debt.closingDebtCharacterState!.privateDebtNominal,
      closingDeductibleDebt: debt.closingDebtCharacterState!.deductibleDebtNominal,
      surplusToOffset: month.workingOffsetAllocationNominal!,
      surplusToNonSuper: month.workingDirectAdditionNominal!,
      payoffFromOffset: 0,
      remainingMortgagePayoff: 0,
    }
  })

  if (payoffIndex !== undefined) {
    const candidate = months[payoffIndex]
    const retired = simulateRetirement({
      inputs, retirementStartDate: candidate.month, projectionEndDate,
      startingState: toRetirementOpeningState(candidate), rules,
    })
    for (const month of retired.months) {
      const debt = month.debts[0]
      rows.push({
        interest: debt.interestNominal,
        principalPaid: debt.repaymentExcludingFeesNominal - debt.interestNominal,
        fee: debt.feesNominal,
        closingPrincipal: debt.closingPrincipalBalanceNominal,
        closingOffsetBalance: month.ringfencedOffsetEmergencyCashNominal + month.mortgageExcessOffsetNominal,
        releasedExcessOffset: month.releasedExcessOffsetNominal,
        privateInterest: debt.privateInterestNominal ?? debt.interestNominal,
        deductibleInterest: debt.deductibleInterestNominal ?? 0,
        closingPrivateDebt: debt.closingDebtCharacterState.privateDebtNominal,
        closingDeductibleDebt: debt.closingDebtCharacterState.deductibleDebtNominal,
        payoffFromOffset: debt.openingPayoffNominal - month.openingMortgagePayoffRequiredNominal,
        remainingMortgagePayoff: month.openingMortgagePayoffRequiredNominal,
        surplusToOffset: 0,
        surplusToNonSuper: 0,
      })
    }
  }
  return { opening, months: rows }
}

function compareProjection(engine: EngineProjection, reference: MortgageOffsetReferenceResult): void {
  for (const field of Object.keys(engine.opening) as (keyof MortgageOffsetReferenceOpening)[]) {
    compareMoney(engine.opening[field], reference.opening[field], `opening ${field}`)
  }
  expect(engine.months).toHaveLength(reference.months.length)
  engine.months.forEach((actual, index) => {
    for (const field of Object.keys(actual) as (keyof ComparedMonth)[]) {
      compareMoney(actual[field], reference.months[index][field], `month ${index + 1} ${field}`)
    }
  })
  const payoffIndex = engine.months.findIndex(({ closingPrincipal }) => closingPrincipal === 0)
  expect(payoffIndex === -1 ? null : payoffIndex + 1).toBe(reference.payoffMonth)
  const payoff = engine.months[payoffIndex]
  expect(payoff === undefined ? null : payoff.payoffFromOffset + payoff.remainingMortgagePayoff > 0
    ? 'pay_off' : 'scheduled_repayment').toBe(reference.payoffBy)

  const totals = [
    ['interest', 'totalInterest'],
    ['deductibleInterest', 'totalDeductibleInterest'],
    ['fee', 'totalFees'],
    ['releasedExcessOffset', 'totalReleasedExcessOffset'],
  ] as const
  for (const [field, total] of totals) {
    compareMoney(engine.months.reduce((sum, month) => sum + month[field], 0), reference[total], total)
  }
}

function project(input: MortgageOffsetReferenceInput, reference: MortgageOffsetReferenceResult): EngineProjection {
  const loan = mortgageInput(input)
  return input.monthlyPositiveWorkingSurplus === undefined && input.payOffAtStartOfMonth === undefined
    ? projectMortgageMonths(loan, input.months)
    : projectHousehold(input, loan, reference)
}

function generateCases() {
  const random = rng(seed)
  const between = (low: number, high: number) => low + (high - low) * random()
  const integer = (low: number, high: number) => Math.floor(between(low, high + 1))
  const generate = (prioritise: boolean, debtRecycling: boolean): MortgageOffsetReferenceInput => {
    const principal = between(50_000, 1_200_000)
    const annualInterestRate = between(0.02, 0.09)
    const currentOffsetBalance = between(0, principal * 1.2)
    const emergencyFund = between(0, currentOffsetBalance)
    const grossInterest = principal * annualInterestRate / 12
    // Calculate the repayment fixture from the §12.1–12.2 opening convention.
    // A fully offset loan needs a positive payment even when interest is zero.
    const interestBearing = Math.max(0, principal - (prioritise ? currentOffsetBalance : emergencyFund))
    const interest = interestBearing * annualInterestRate / 12
    return {
      principal, annualInterestRate, currentOffsetBalance, emergencyFund,
      scheduledMonthlyRepaymentExcludingFees: interest === 0
        ? grossInterest * between(0.1, 3)
        : interest * between(1.1, 4),
      annualFees: between(0, 600),
      prioritiseOffsetDuringAccumulation: prioritise,
      ...(debtRecycling && {
        debtRecycling: { enabled: true, currentDeductibleDebt: between(0, principal) },
      }),
      months: integer(60, 480),
    }
  }
  let nonPrioritised = 0
  const ordinary = Array.from({ length: 200 }, () => {
    const prioritise = random() < 0.5
    return generate(prioritise, !prioritise && ++nonPrioritised % 3 === 0)
  })
  const surplus = Array.from({ length: 50 }, () => {
    const input = generate(true, false)
    return {
      ...input,
      monthlyPositiveWorkingSurplus: Array.from({ length: input.months }, () => between(0, 5_000)),
    }
  })
  const payoff = Array.from({ length: 50 }, (_, index) => {
    const input = generate(index % 2 === 0, false)
    const payOffAtStartOfMonth = integer(2, 120)
    return { ...input, months: Math.max(input.months, payOffAtStartOfMonth + 1), payOffAtStartOfMonth }
  })
  const accumulation = Array.from({ length: 60 }, (_, index) =>
    generate(index % 3 === 1, index % 3 === 2),
  )
  return { ordinary, surplus, payoff, accumulation }
}

describe('A2-H1 mortgage and offset engine comparison (MODEL §23.4)', () => {
  it.each(handCases)('%s', (_name, input) => {
    const reference = mortgageOffsetReference(input)
    compareProjection(project(input, reference), reference)
  })

  it.each(invalidCases)('rejects hand input with %s (%j)', (code, overrides) => {
    const input = { ...base, ...overrides }
    expect(() => mortgageOffsetReference(input)).toThrow()
    const inputs = firePlanInputs()
    inputs.debts = [mortgageInput(input)]
    expect(validateInputs(inputs, rules).errors.map((error) => error.code)).toContain(code)
  })

  const cases = generateCases()
  for (const [group, inputs] of Object.entries(cases)) {
    describe(`seed ${seed}, ${group}`, () => {
      inputs.forEach((input, index) => {
        const number = index + 1
        it(`case ${number}`, () => {
          const reference = mortgageOffsetReference(input)
          // Twenty loans per strategy, with zero working surplus. Funding
          // repayments from salary avoids investment sales and the DR
          // reclassification those sales require outside H1's coverage.
          const engine = group === 'accumulation'
            ? projectHousehold(input, mortgageInput(input), reference, 0)
            : project(input, reference)
          compareProjection(engine, reference)
        })
      })
    })
  }
})
