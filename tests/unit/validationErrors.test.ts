import { describe, expect, it } from 'vitest'

import { calculateFirePlan, FireInputValidationError, validateInputs } from '../../src/engine'
import { calculateFirePlan as calculateWithOptions } from '../../src/model/calculateFirePlan'
import type { InputValidationErrorCode } from '../../src/model/validateInputs'
import { ProjectionRuleGapError } from '../../src/rules/ruleGapError'
import { superRules2026_27 } from '../../src/rules/super/2026-27'
import type { FireInputs } from '../../src/types/inputs'
import { firePlanInputs } from '../helpers/firePlanInputs'
import { ruleRepositoryForTest } from '../helpers/ruleRepositoryForTest'

type Case = [
  condition: string,
  path: string,
  invalidate: (inputs: FireInputs) => void,
  fixture?: () => FireInputs,
]

function coupleInputs(): FireInputs {
  const inputs = firePlanInputs()
  inputs.household.relationshipStatus = 'couple'
  inputs.people.push({ ...inputs.people[0]!, id: 'person-b', dateOfBirth: '1966-08-01' })
  inputs.nonSuper.ownershipShareByPerson = { 'person-a': 0.5, 'person-b': 0.5 }
  inputs.nonSuper.futureAdditionsOwnershipShareByPerson = { 'person-a': 0.5, 'person-b': 0.5 }
  return inputs
}

function expenseInputs(): FireInputs {
  const inputs = firePlanInputs()
  inputs.expenses = [
    { id: 'living', name: 'Living', annualAmount: 0 },
    {
      id: 'travel', name: 'Travel', annualAmount: 0, retirementMultiplier: 0,
      startDate: '2026-08-01', endDate: '2026-08-01',
    },
  ]
  return inputs
}

function mortgageInputs(inputs = firePlanInputs()): FireInputs {
  inputs.nonSuper.balance = 100_000
  inputs.debts = [{
    id: 'mortgage-1',
    name: 'Home loan',
    type: 'mortgage',
    currentPrincipalBalance: 300_000,
    scheduledMonthlyRepaymentExcludingFees: 1_250.01,
    annualInterestRate: 0.06,
    annualFees: 0,
    repaymentType: 'principalAndInterest',
    currentOffsetBalance: 50_000,
    minimumRingfencedOffsetBalance: 50_000,
    prioritiseOffsetDuringAccumulation: false,
    mortgageAtRetirement: 'continue_repayments',
  }]
  return inputs
}

function twoMortgages(): FireInputs {
  const inputs = mortgageInputs()
  inputs.debts.push({ ...inputs.debts[0]!, id: 'mortgage-2' })
  return inputs
}

function zeroInterestAndOffset(): FireInputs {
  const inputs = mortgageInputs()
  Object.assign(inputs.debts[0]!, {
    currentPrincipalBalance: 0.01,
    annualInterestRate: 0,
    currentOffsetBalance: 0,
    minimumRingfencedOffsetBalance: 0,
    scheduledMonthlyRepaymentExcludingFees: 0.01,
  })
  return inputs
}

function recyclingInputs(inputs = mortgageInputs()): FireInputs {
  inputs.debts[0]!.debtRecycling = {
    enabled: true,
    currentDeductibleDebt: 0,
    currentDebtRecycledInvestmentsBalance: 0,
    ownershipShareByPerson: { ...inputs.nonSuper.futureAdditionsOwnershipShareByPerson },
  }
  return inputs
}

function recyclingAtBalanceLimit(): FireInputs {
  const inputs = recyclingInputs()
  inputs.debts[0]!.debtRecycling!.currentDebtRecycledInvestmentsBalance = inputs.nonSuper.balance
  return inputs
}

function recyclingAcrossMortgages(): FireInputs {
  const inputs = recyclingInputs(twoMortgages())
  const recycling = inputs.debts[0]!.debtRecycling!
  recycling.currentDebtRecycledInvestmentsBalance = 50_000
  inputs.debts[1]!.debtRecycling = { ...recycling }
  return inputs
}

function recyclingWithOpeningState(): FireInputs {
  const inputs = recyclingInputs()
  const recycling = inputs.debts[0]!.debtRecycling!
  recycling.currentDeductibleDebt = 0.01
  recycling.currentDebtRecycledInvestmentsBalance = 0.01
  return inputs
}

function disabledRecycling(): FireInputs {
  const inputs = recyclingInputs()
  inputs.debts[0]!.debtRecycling!.enabled = false
  return inputs
}

function cashIncomeLimit(): FireInputs {
  const inputs = firePlanInputs()
  Object.assign(inputs.people[0]!, {
    annualSalaryExcludingSuper: 1_000,
    annualBonus: 500,
    annualSalarySacrifice: 1_500,
  })
  return inputs
}

function concessionalLimit(): FireInputs {
  const inputs = firePlanInputs()
  // Same §9.3 worked amounts as validateInputs.test.ts. The bonus attracts no SG.
  Object.assign(inputs.people[0]!, {
    annualSalaryExcludingSuper: 221_000,
    annualBonus: 39_865,
    annualSalarySacrifice: 5_980,
  })
  return inputs
}

function targetInFirstProjectionMonth(): FireInputs {
  const inputs = coupleInputs()
  inputs.asOfDate = '2026-08-02'
  inputs.people[1]!.dateOfBirth = '1966-09-01'
  inputs.assumptions.targetAge = 60
  return inputs
}

const cases: Record<InputValidationErrorCode, [Case, ...Case[]]> = {
  NON_FINITE_NUMBER: [
    ['NaN salary', 'people[0].annualSalaryExcludingSuper', (inputs) => { inputs.people[0]!.annualSalaryExcludingSuper = NaN }],
    ['infinite salary', 'people[0].annualSalaryExcludingSuper', (inputs) => { inputs.people[0]!.annualSalaryExcludingSuper = Infinity }],
    ['negative infinite inflation', 'assumptions.inflation', (inputs) => { inputs.assumptions.inflation = -Infinity }],
  ],
  INVALID_DATE: [
    ['impossible as-of date', 'asOfDate', (inputs) => { inputs.asOfDate = '2026-02-30' }],
    ['non-ISO DOB', 'people[1].dateOfBirth', (inputs) => { inputs.people[1]!.dateOfBirth = '1966-8-01' }, coupleInputs],
    ['impossible expense start date', 'expenses[1].startDate', (inputs) => { inputs.expenses[1]!.startDate = '2026-02-30' }, expenseInputs],
    ['impossible expense end date', 'expenses[1].endDate', (inputs) => { inputs.expenses[1]!.endDate = '2026-04-31' }, expenseInputs],
  ],
  HOUSEHOLD_PERSON_COUNT_MISMATCH: [
    ['a single with two people', 'people', (inputs) => { inputs.household.relationshipStatus = 'single' }, coupleInputs],
    ['a couple with one person', 'people', (inputs) => { inputs.household.relationshipStatus = 'couple' }],
  ],
  DUPLICATE_PERSON_ID: [
    ['duplicate person ID', 'people[1].id', (inputs) => { inputs.people[1]!.id = inputs.people[0]!.id }, coupleInputs],
  ],
  DUPLICATE_MORTGAGE_ID: [
    ['duplicate mortgage ID', 'debts[1].id', (inputs) => { inputs.debts[1]!.id = inputs.debts[0]!.id }, twoMortgages],
  ],
  NON_HOMEOWNER_MORTGAGE: [
    ['a mortgage in a non-homeowner household', 'debts[0]', (inputs) => { inputs.household.homeownership = 'nonHomeowner' }, mortgageInputs],
    ['a mortgage in a non-homeowner household', 'debts[1]', (inputs) => { inputs.household.homeownership = 'nonHomeowner' }, twoMortgages],
  ],
  DOB_AFTER_AS_OF_DATE: [
    ['DOB after the as-of date', 'people[0].dateOfBirth', (inputs) => { inputs.people[0]!.dateOfBirth = '2026-08-02' }],
  ],
  INVALID_TARGET_AGE: [
    ['fractional target age', 'assumptions.targetAge', (inputs) => { inputs.assumptions.targetAge = 68.5 }],
  ],
  TARGET_AGE_NOT_ABOVE_YOUNGEST: [
    ['target equal to the youngest current age', 'assumptions.targetAge', (inputs) => { inputs.assumptions.targetAge = 60 }, coupleInputs],
  ],
  TARGET_AGE_BEFORE_PROJECTION_START: [
    ['target reached one month early', 'assumptions.targetAge', (inputs) => {
      inputs.people[1]!.dateOfBirth = '1966-08-20'
    }, targetInFirstProjectionMonth],
  ],
  NEGATIVE_ASSET_BALANCE: [
    ['negative super', 'people[0].superBalance', (inputs) => { inputs.people[0]!.superBalance = -0.01 }],
    ['negative non-super', 'nonSuper.balance', (inputs) => { inputs.nonSuper.balance = -0.01 }],
  ],
  NEGATIVE_SALARY: [
    ['negative salary', 'people[0].annualSalaryExcludingSuper', (inputs) => { inputs.people[0]!.annualSalaryExcludingSuper = -0.01 }],
    ['negative bonus', 'people[0].annualBonus', (inputs) => { inputs.people[0]!.annualBonus = -0.01 }],
  ],
  NEGATIVE_TAX_DEDUCTIONS: [
    ['negative tax deductions', 'people[0].annualTaxDeductions', (inputs) => { inputs.people[0]!.annualTaxDeductions = -0.01 }],
  ],
  NEGATIVE_SALARY_SACRIFICE: [
    ['negative salary sacrifice', 'people[0].annualSalarySacrifice', (inputs) => { inputs.people[0]!.annualSalarySacrifice = -0.01 }],
  ],
  NEGATIVE_EMPLOYER_SUPER_RATE: [
    ['negative employer super rate', 'people[0].employerSuperRate', (inputs) => { inputs.people[0]!.employerSuperRate = -0.01 }],
  ],
  SALARY_SACRIFICE_EXCEEDS_CASH_INCOME: [
    ['salary sacrifice one cent above salary plus bonus', 'people[0].annualSalarySacrifice', (inputs) => {
      inputs.people[0]!.annualSalarySacrifice = 1_500.01
    }, cashIncomeLimit],
  ],
  CONCESSIONAL_CONTRIBUTION_EXCEEDS_MODELLED_MAXIMUM: [
    ['salary sacrifice one cent above headroom', 'people[0].annualSalarySacrifice', (inputs) => {
      inputs.people[0]!.annualSalarySacrifice = 5_980.01
    }, concessionalLimit],
  ],
  NEGATIVE_EXPENSE: [
    ['negative expense', 'expenses[1].annualAmount', (inputs) => { inputs.expenses[1]!.annualAmount = -0.01 }, expenseInputs],
  ],
  NEGATIVE_RETIREMENT_MULTIPLIER: [
    ['negative retirement multiplier', 'expenses[1].retirementMultiplier', (inputs) => { inputs.expenses[1]!.retirementMultiplier = -0.01 }, expenseInputs],
  ],
  EXPENSE_START_AFTER_END: [
    ['expense start one day after its end', 'expenses[1].startDate', (inputs) => { inputs.expenses[1]!.startDate = '2026-08-02' }, expenseInputs],
  ],
  INVALID_NON_SUPER_OWNERSHIP: [
    ['opening share below zero', 'nonSuper.ownershipShareByPerson.person-b', (inputs) => { inputs.nonSuper.ownershipShareByPerson['person-b'] = -0.01 }, coupleInputs],
    ['opening share above one', 'nonSuper.ownershipShareByPerson.person-b', (inputs) => { inputs.nonSuper.ownershipShareByPerson['person-b'] = 1.01 }, coupleInputs],
    ['opening owner missing', 'nonSuper.ownershipShareByPerson', (inputs) => { delete inputs.nonSuper.ownershipShareByPerson['person-b'] }, coupleInputs],
    ['extra opening owner', 'nonSuper.ownershipShareByPerson', (inputs) => { inputs.nonSuper.ownershipShareByPerson['extra'] = 0 }, coupleInputs],
    ['opening shares total less than one', 'nonSuper.ownershipShareByPerson', (inputs) => { inputs.nonSuper.ownershipShareByPerson['person-b'] = 0.49 }, coupleInputs],
    ['opening shares total more than one', 'nonSuper.ownershipShareByPerson', (inputs) => { inputs.nonSuper.ownershipShareByPerson['person-b'] = 0.51 }, coupleInputs],
    ['future owner missing', 'nonSuper.futureAdditionsOwnershipShareByPerson', (inputs) => { delete inputs.nonSuper.futureAdditionsOwnershipShareByPerson['person-b'] }, coupleInputs],
    ['unsupported future ownership split', 'nonSuper.futureAdditionsOwnershipShareByPerson', (inputs) => {
      inputs.nonSuper.futureAdditionsOwnershipShareByPerson = { 'person-a': 0.75, 'person-b': 0.25 }
    }, coupleInputs],
  ],
  INVALID_OPENING_UNREALISED_CAPITAL_GAIN: [
    ['opening gain below zero', 'nonSuper.currentUnrealisedCapitalGain', (inputs) => { inputs.nonSuper.currentUnrealisedCapitalGain = -0.01 }],
    ['opening gain above the balance', 'nonSuper.currentUnrealisedCapitalGain', (inputs) => { inputs.nonSuper.currentUnrealisedCapitalGain = inputs.nonSuper.balance + 0.01 }],
  ],
  INVALID_RETURN_COMPOSITION: [
    ['income share below zero', 'assumptions.incomeReturnShare', (inputs) => { inputs.assumptions.incomeReturnShare = -0.01 }],
    ['income share above one', 'assumptions.incomeReturnShare', (inputs) => { inputs.assumptions.incomeReturnShare = 1.01 }],
    ['franking rate below zero', 'assumptions.frankingCreditRate', (inputs) => { inputs.assumptions.frankingCreditRate = -0.01 }],
    ['franking rate above one', 'assumptions.frankingCreditRate', (inputs) => { inputs.assumptions.frankingCreditRate = 1.01 }],
  ],
  INVALID_RETURN_ASSUMPTION: [
    ['inflation at −100%', 'assumptions.inflation', (inputs) => { inputs.assumptions.inflation = -1 }],
    ['non-super return at −100%', 'assumptions.nonSuperNominalReturnAfterFeesBeforeTax', (inputs) => { inputs.assumptions.nonSuperNominalReturnAfterFeesBeforeTax = -1 }],
    ['super return at −100%', 'assumptions.superNominalReturnAfterFeesBeforeTax', (inputs) => { inputs.assumptions.superNominalReturnAfterFeesBeforeTax = -1 }],
  ],
  INVALID_RETIREMENT_CASH_RESERVE_MONTHS: [
    ['negative cash reserve months', 'assumptions.retirementCashReserveMonths', (inputs) => { inputs.assumptions.retirementCashReserveMonths = -0.01 }],
  ],
  INVALID_ADDITIONAL_WORK_AFTER_FIRE_MONTHS: [
    ['negative additional work months', 'assumptions.additionalWorkAfterFireMonths', (inputs) => { inputs.assumptions.additionalWorkAfterFireMonths = -1 }],
    ['fractional additional work months', 'assumptions.additionalWorkAfterFireMonths', (inputs) => { inputs.assumptions.additionalWorkAfterFireMonths = 0.5 }],
  ],
  DEBT_PRINCIPAL_NOT_POSITIVE: [
    ['zero mortgage principal', 'debts[0].currentPrincipalBalance', (inputs) => { inputs.debts[0]!.currentPrincipalBalance = 0 }, zeroInterestAndOffset],
  ],
  DEBT_REPAYMENT_NOT_POSITIVE: [
    ['zero mortgage repayment', 'debts[0].scheduledMonthlyRepaymentExcludingFees', (inputs) => { inputs.debts[0]!.scheduledMonthlyRepaymentExcludingFees = 0 }, zeroInterestAndOffset],
  ],
  NEGATIVE_CURRENT_OFFSET: [
    ['negative current offset', 'debts[0].currentOffsetBalance', (inputs) => { inputs.debts[0]!.currentOffsetBalance = -0.01 }, zeroInterestAndOffset],
  ],
  NEGATIVE_RINGFENCED_OFFSET: [
    ['negative ring-fenced offset', 'debts[0].minimumRingfencedOffsetBalance', (inputs) => { inputs.debts[0]!.minimumRingfencedOffsetBalance = -0.01 }, zeroInterestAndOffset],
  ],
  CURRENT_OFFSET_BELOW_EMERGENCY_FUND: [
    ['current offset below the ring-fenced floor', 'debts[0].currentOffsetBalance', (inputs) => { inputs.debts[0]!.currentOffsetBalance = 49_999.99 }, mortgageInputs],
  ],
  NEGATIVE_MORTGAGE_FEES: [
    ['negative mortgage fees', 'debts[0].annualFees', (inputs) => { inputs.debts[0]!.annualFees = -0.01 }, mortgageInputs],
  ],
  DEBT_INTEREST_RATE_AT_OR_BELOW_NEGATIVE_100_PERCENT: [
    ['mortgage interest rate at −100%', 'debts[0].annualInterestRate', (inputs) => { inputs.debts[0]!.annualInterestRate = -1 }, mortgageInputs],
  ],
  MORTGAGE_NEGATIVE_AMORTISATION: [
    // §12.1: ($300,000 − $50,000) × (6% / 12) = $1,250.
    ['repayment equal to first-month interest', 'debts[0].scheduledMonthlyRepaymentExcludingFees', (inputs) => { inputs.debts[0]!.scheduledMonthlyRepaymentExcludingFees = 1_250 }, mortgageInputs],
    ['repayment below first-month interest', 'debts[0].scheduledMonthlyRepaymentExcludingFees', (inputs) => { inputs.debts[0]!.scheduledMonthlyRepaymentExcludingFees = 1_249.99 }, mortgageInputs],
  ],
  INVALID_DEBT_RECYCLING_DEBT: [
    ['deductible debt below zero', 'debts[0].debtRecycling.currentDeductibleDebt', (inputs) => { inputs.debts[0]!.debtRecycling!.currentDeductibleDebt = -0.01 }, recyclingInputs],
    ['deductible debt above principal', 'debts[0].debtRecycling.currentDeductibleDebt', (inputs) => { inputs.debts[0]!.debtRecycling!.currentDeductibleDebt = 300_000.01 }, recyclingAtBalanceLimit],
  ],
  INVALID_DEBT_RECYCLING_INVESTMENTS: [
    ['recycled investments below zero', 'debts[0].debtRecycling.currentDebtRecycledInvestmentsBalance', (inputs) => { inputs.debts[0]!.debtRecycling!.currentDebtRecycledInvestmentsBalance = -0.01 }, recyclingInputs],
    ['one recycled pool above non-super', 'debts[0].debtRecycling.currentDebtRecycledInvestmentsBalance', (inputs) => {
      inputs.debts[0]!.debtRecycling!.currentDebtRecycledInvestmentsBalance = inputs.nonSuper.balance + 0.01
    }, recyclingAtBalanceLimit],
    ['combined recycled pools above non-super', 'debts', (inputs) => { inputs.debts[1]!.debtRecycling!.currentDebtRecycledInvestmentsBalance = 50_000.01 }, recyclingAcrossMortgages],
  ],
  DEBT_RECYCLING_INVESTMENTS_REQUIRED: [
    ['deductible debt without positive recycled investments', 'debts[0].debtRecycling.currentDebtRecycledInvestmentsBalance', (inputs) => {
      inputs.debts[0]!.debtRecycling!.currentDebtRecycledInvestmentsBalance = 0
    }, recyclingWithOpeningState],
  ],
  INVALID_DEBT_RECYCLING_OWNERSHIP: [
    ['recycling owner missing', 'debts[0].debtRecycling.ownershipShareByPerson', (inputs) => {
      delete inputs.debts[0]!.debtRecycling!.ownershipShareByPerson['person-b']
    }, () => recyclingInputs(mortgageInputs(coupleInputs()))],
    ['unsupported recycling ownership split', 'debts[0].debtRecycling.ownershipShareByPerson', (inputs) => {
      inputs.debts[0]!.debtRecycling!.ownershipShareByPerson = { 'person-a': 0.75, 'person-b': 0.25 }
    }, () => recyclingInputs(mortgageInputs(coupleInputs()))],
    ['recycling shares do not sum to one', 'debts[0].debtRecycling.ownershipShareByPerson', (inputs) => {
      inputs.debts[0]!.debtRecycling!.ownershipShareByPerson['person-b'] = 0.49
    }, () => recyclingInputs(mortgageInputs(coupleInputs()))],
  ],
  DISABLED_DEBT_RECYCLING_HAS_OPENING_STATE: [
    ['disabled recycling with deductible debt', 'debts[0].debtRecycling', (inputs) => { inputs.debts[0]!.debtRecycling!.currentDeductibleDebt = 0.01 }, disabledRecycling],
    ['disabled recycling with recycled investments', 'debts[0].debtRecycling', (inputs) => { inputs.debts[0]!.debtRecycling!.currentDebtRecycledInvestmentsBalance = 0.01 }, disabledRecycling],
  ],
  INCOMPATIBLE_WORKING_MORTGAGE_STRATEGIES: [
    ['offset and recycling on the same mortgage', 'debts[0].debtRecycling.enabled', (inputs) => { inputs.debts[0]!.prioritiseOffsetDuringAccumulation = true }, recyclingInputs],
    ['offset and recycling on different mortgages', 'debts[0].debtRecycling.enabled', (inputs) => { inputs.debts[1]!.prioritiseOffsetDuringAccumulation = true }, () => recyclingInputs(twoMortgages())],
  ],
}

describe('MODEL §19 input validation', () => {
  for (const [code, entries] of Object.entries(cases)) {
    it.each(entries)('rejects %s at %s', (_condition, path, invalidate, fixture = firePlanInputs) => {
      const inputs = fixture()
      expect(validateInputs(inputs)).toEqual({ valid: true, errors: [] })

      invalidate(inputs)
      const result = validateInputs(inputs)
      expect(result.valid).toBe(false)
      expect(result.errors).toContainEqual(expect.objectContaining({ code, path }))
    })
  }

  it('reports the non-homeowner mortgage validation message', () => {
    const inputs = mortgageInputs()
    inputs.household.homeownership = 'nonHomeowner'

    const result = validateInputs(inputs)
    expect(result.valid).toBe(false)
    expect(result.errors).toContainEqual({
      code: 'NON_HOMEOWNER_MORTGAGE',
      path: 'debts[0]',
      message: "A household that is not a homeowner can't have a mortgage.",
    })
  })

  it('throws FireInputValidationError for both mortgages in a non-homeowner household', () => {
    const inputs = twoMortgages()
    inputs.household.homeownership = 'nonHomeowner'

    const calculate = () => calculateFirePlan(inputs)
    expect(calculate).toThrow(FireInputValidationError)
    expect(calculate).toThrow(expect.objectContaining({
      errors: [
        expect.objectContaining({ code: 'NON_HOMEOWNER_MORTGAGE', path: 'debts[0]' }),
        expect.objectContaining({ code: 'NON_HOMEOWNER_MORTGAGE', path: 'debts[1]' }),
      ],
    }))
  })

  it('reports a non-finite future non-super share at the share input path', () => {
    const inputs = coupleInputs()
    inputs.nonSuper.futureAdditionsOwnershipShareByPerson['person-b'] = NaN

    expect(validateInputs(inputs)).toMatchObject({
      valid: false,
      errors: expect.arrayContaining([expect.objectContaining({
        code: 'NON_FINITE_NUMBER',
        path: 'nonSuper.futureAdditionsOwnershipShareByPerson.person-b',
      })]),
    })
  })

  const neighbours: [string, (inputs: FireInputs) => void, (() => FireInputs)?][] = [
    ['DOB equal to the as-of date', (inputs) => { inputs.people[0]!.dateOfBirth = inputs.asOfDate }],
    ['target one year above the youngest current age', (inputs) => { inputs.assumptions.targetAge = 61 }, coupleInputs],
    ['zero non-super balance', (inputs) => { inputs.nonSuper.balance = 0 }],
    ['zero employer super rate', (inputs) => { inputs.people[0]!.employerSuperRate = 0 }],
    ['zero opening gain', (inputs) => { inputs.nonSuper.currentUnrealisedCapitalGain = 0 }],
    ['opening gain equal to the non-super balance', (inputs) => { inputs.nonSuper.currentUnrealisedCapitalGain = inputs.nonSuper.balance }],
    ['income return share equal to one', (inputs) => { inputs.assumptions.incomeReturnShare = 1 }],
    ['franking credit rate equal to one', (inputs) => { inputs.assumptions.frankingCreditRate = 1 }],
    ['inflation just above −100%', (inputs) => { inputs.assumptions.inflation = -0.9999 }],
    ['non-super return just above −100%', (inputs) => { inputs.assumptions.nonSuperNominalReturnAfterFeesBeforeTax = -0.9999 }],
    ['super return just above −100%', (inputs) => { inputs.assumptions.superNominalReturnAfterFeesBeforeTax = -0.9999 }],
    ['mortgage interest rate just above −100%', (inputs) => { inputs.debts[0]!.annualInterestRate = -0.9999 }, mortgageInputs],
    ['deductible debt equal to principal', (inputs) => {
      inputs.debts[0]!.debtRecycling!.currentDeductibleDebt = inputs.debts[0]!.currentPrincipalBalance
    }, recyclingAtBalanceLimit],
    ['opening ownership shares of zero and one', (inputs) => {
      inputs.nonSuper.ownershipShareByPerson = { 'person-a': 0, 'person-b': 1 }
    }, coupleInputs],
    ['a non-homeowner with no mortgage', (inputs) => {
      inputs.household.homeownership = 'nonHomeowner'
      inputs.debts = []
    }, mortgageInputs],
    ['a homeowner with a mortgage', (inputs) => { inputs.household.homeownership = 'homeowner' }, mortgageInputs],
  ]

  it.each(neighbours)('accepts the boundary neighbour %s', (_condition, setBoundary, fixture = firePlanInputs) => {
    const inputs = fixture()
    setBoundary(inputs)
    expect(validateInputs(inputs)).toEqual({ valid: true, errors: [] })
  })

  it.each([1, 2])('throws FireInputValidationError carrying all %i validation errors', (errorCount) => {
    const inputs = firePlanInputs()
    inputs.nonSuper.balance = -0.01
    if (errorCount === 2) inputs.people[0]!.annualTaxDeductions = -0.01

    const { errors } = validateInputs(inputs)
    expect(errors).toHaveLength(errorCount)
    expect(() => calculateFirePlan(inputs)).toThrow(FireInputValidationError)
    expect(() => calculateFirePlan(inputs)).toThrow(expect.objectContaining({ errors }))
  })
})

describe('MODEL §19 rule coverage errors', () => {
  const superVersion = {
    value: superRules2026_27,
    metadata: superRules2026_27.sgRate.metadata,
    futurePolicy: 'hold_nominal',
  } as const

  it('accepts the inputs and throws a super rule gap at the as-of date', () => {
    const inputs = firePlanInputs()
    const rules = ruleRepositoryForTest({
      super: [{ ...superVersion, metadata: { ...superVersion.metadata, effectiveFrom: '2026-08-02' } }],
    })
    expect(rules.resolveSuper('2026-08-31').status).toBe('resolved')
    expect(validateInputs(inputs, rules)).toEqual({ valid: true, errors: [] })
    const calculate = () => calculateWithOptions(inputs, { rules })
    expect(calculate).toThrow(ProjectionRuleGapError)
    expect(calculate).toThrow(expect.objectContaining({
      ruleKind: 'super',
      transactionDate: '2026-08-01',
    }))
  })

  it('accepts the inputs and throws a super rule gap in a later projected month', () => {
    const inputs = firePlanInputs()
    const rules = ruleRepositoryForTest({
      super: [
        { ...superVersion, metadata: { ...superVersion.metadata, effectiveTo: '2026-08-31' } },
        { ...superVersion, metadata: { ...superVersion.metadata, effectiveFrom: '2026-10-01' } },
      ],
    })
    expect(rules.resolveSuper(inputs.asOfDate).status).toBe('resolved')
    expect(rules.resolveSuper('2026-08-31').status).toBe('resolved')
    expect(validateInputs(inputs, rules)).toEqual({ valid: true, errors: [] })
    const calculate = () => calculateWithOptions(inputs, { rules })
    expect(calculate).toThrow(ProjectionRuleGapError)
    expect(calculate).toThrow(expect.objectContaining({
      ruleKind: 'super',
      transactionDate: '2026-09-30',
    }))
  })
})
