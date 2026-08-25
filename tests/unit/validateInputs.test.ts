import { describe, expect, it } from 'vitest'

import { validateInputs } from '../../src/model/validateInputs'
import type { FireInputs } from '../../src/types/inputs'

function validInputs(): FireInputs {
  return {
    asOfDate: '2026-08-18',
    household: {
      relationshipStatus: 'single',
      homeownership: 'homeowner',
      assumeAgePensionResidenceEligible: true,
    },
    assumptions: {
      inflation: 0.025,
      nonSuperNominalReturnAfterFeesBeforeTax: 0.06,
      superNominalReturnAfterFeesBeforeTax: 0.07,
      incomeReturnShare: 0,
      frankingCreditRate: 0,
      targetAge: 100,
      targetEndingBalanceReal: 0,
      additionalWorkAfterFireMonths: 0,
    },
    people: [
      {
        id: 'person-1',
        dateOfBirth: '1990-05-20',
        superBalance: 200_000,
        annualSalaryExcludingSuper: 100_000,
        annualBonus: 10_000,
        annualSalarySacrifice: 10_000,
        annualTaxDeductions: 1_000,
        bonusQualifiesForSuper: true,
      },
    ],
    nonSuper: { balance: 100_000, ownershipShareByPerson: { "person-1": 1 } },
    expenses: [{ id: 'living', name: 'Living', annualAmount: 60_000 }],
    debts: [
      {
        id: 'mortgage-1',
        name: 'Home loan',
        type: 'mortgage',
        currentPrincipalBalance: 300_000,
        scheduledMonthlyRepaymentExcludingFees: 2_000,
        annualInterestRate: 0.06,
        annualFees: 120,
        repaymentType: 'principalAndInterest',
        currentOffsetBalance: 50_000,
        minimumRingfencedOffsetBalance: 50_000,
        mortgageAtRetirement: 'continue_repayments',
      },
    ],
  }
}

function errorCodes(inputs: FireInputs): string[] {
  return validateInputs(inputs).errors.map((error) => error.code)
}

describe('validateInputs', () => {
  it('rejects a current offset below the Emergency fund', () => {
    const model = validInputs()
    model.debts[0]!.currentOffsetBalance = 49_999
    expect(validateInputs(model)).toMatchObject({
      valid: false,
      errors: [expect.objectContaining({ code: 'CURRENT_OFFSET_BELOW_EMERGENCY_FUND' })],
    })
  })
  it('accepts valid FIRE inputs', () => {
    expect(validateInputs(validInputs())).toEqual({ valid: true, errors: [] })
  })

  it('rejects negative asset balances', () => {
    const inputs = validInputs()
    inputs.nonSuper.balance = -1
    inputs.people[0]!.superBalance = -1

    expect(errorCodes(inputs)).toEqual([
      'NEGATIVE_ASSET_BALANCE',
      'NEGATIVE_ASSET_BALANCE',
    ])
  })

  it('rejects a DOB after the as-of date', () => {
    const inputs = validInputs()
    inputs.people[0]!.dateOfBirth = '2026-08-19'

    expect(errorCodes(inputs)).toContain('DOB_AFTER_AS_OF_DATE')
  })

  it('requires target age above the youngest current age', () => {
    const inputs = validInputs()
    inputs.household.relationshipStatus = 'couple'
    inputs.people.push({
      ...inputs.people[0]!,
      id: 'person-2',
      dateOfBirth: '1996-01-01',
    })
    inputs.assumptions.targetAge = 30

    expect(errorCodes(inputs)).toContain('TARGET_AGE_NOT_ABOVE_YOUNGEST')
  })

  it('rejects negative salary, bonus, and expense values', () => {
    const inputs = validInputs()
    inputs.people[0]!.annualSalaryExcludingSuper = -1
    inputs.people[0]!.annualBonus = -1
    inputs.expenses[0]!.annualAmount = -1

    expect(errorCodes(inputs)).toEqual([
      'NEGATIVE_SALARY',
      'NEGATIVE_SALARY',
      'SALARY_SACRIFICE_EXCEEDS_CASH_INCOME',
      'NEGATIVE_EXPENSE',
    ])
  })

  it('rejects salary sacrifice above salary and bonus cash income', () => {
    const inputs = validInputs()
    inputs.people[0]!.annualSalarySacrifice = 110_001

    expect(errorCodes(inputs)).toContain(
      'SALARY_SACRIFICE_EXCEEDS_CASH_INCOME',
    )
  })

  it.each([
    ['currentPrincipalBalance', 0, 'DEBT_PRINCIPAL_NOT_POSITIVE'],
    [
      'scheduledMonthlyRepaymentExcludingFees',
      0,
      'DEBT_REPAYMENT_NOT_POSITIVE',
    ],
    [
      'minimumRingfencedOffsetBalance',
      -1,
      'NEGATIVE_RINGFENCED_OFFSET',
    ],
    [
      'annualInterestRate',
      -1,
      'DEBT_INTEREST_RATE_AT_OR_BELOW_NEGATIVE_100_PERCENT',
    ],
  ] as const)('rejects invalid mortgage %s', (field, value, expectedCode) => {
    const inputs = validInputs()
    inputs.debts[0]![field] = value

    expect(errorCodes(inputs)).toContain(expectedCode)
  })

  it('rejects repayments below modelled monthly mortgage interest', () => {
    const inputs = validInputs()
    // (300,000 - 50,000) * (6% / 12) = 1,250 monthly interest.
    inputs.debts[0]!.scheduledMonthlyRepaymentExcludingFees = 1_249

    expect(errorCodes(inputs)).toContain('MORTGAGE_NEGATIVE_AMORTISATION')
  })

  it('rejects negative annual mortgage fees before calculation', () => {
    const inputs = validInputs()
    inputs.debts[0]!.annualFees = -1

    expect(validateInputs(inputs).errors).toContainEqual({
      code: 'NEGATIVE_MORTGAGE_FEES',
      path: 'debts[0].annualFees',
      message: 'Annual mortgage fees must not be negative.',
    })
  })

  it('accepts a repayment exactly equal to modelled interest', () => {
    const inputs = validInputs()
    inputs.debts[0]!.scheduledMonthlyRepaymentExcludingFees = 1_250

    expect(errorCodes(inputs)).not.toContain('MORTGAGE_NEGATIVE_AMORTISATION')
  })

  it('rejects household/person-count mismatches', () => {
    const inputs = validInputs()
    inputs.household.relationshipStatus = 'couple'

    expect(errorCodes(inputs)).toContain('HOUSEHOLD_PERSON_COUNT_MISMATCH')
  })

  it.each([
    [{ 'person-1': 0.5 }, 'missing person'],
    [{ 'person-1': 0.5, 'person-2': 0.5, extra: 0 }, 'extra person'],
    [{ 'person-1': -0.1, 'person-2': 1.1 }, 'out-of-range shares'],
    [{ 'person-1': 0.4, 'person-2': 0.5 }, 'shares not summing to one'],
  ])('rejects invalid couple ownership: $label', (ownership, _label) => {
    const inputs = validInputs()
    inputs.household.relationshipStatus = 'couple'
    inputs.people.push({ ...inputs.people[0]!, id: 'person-2' })
    inputs.nonSuper.ownershipShareByPerson = ownership
    expect(errorCodes(inputs)).toContain('INVALID_NON_SUPER_OWNERSHIP')
  })

  it.each([
    [{ 'person-1': 0.5, 'person-2': 0.5 }],
    [{ 'person-1': 1, 'person-2': 0 }],
    [{ 'person-1': 0, 'person-2': 1 }],
  ])('accepts valid couple ownership %s', (ownership) => {
    const inputs = validInputs()
    inputs.household.relationshipStatus = 'couple'
    inputs.people.push({ ...inputs.people[0]!, id: 'person-2' })
    inputs.nonSuper.ownershipShareByPerson = ownership
    expect(validateInputs(inputs)).toEqual({ valid: true, errors: [] })
  })

  it('returns structured errors with code, path, and message', () => {
    const inputs = validInputs()
    inputs.nonSuper.balance = -1

    expect(validateInputs(inputs).errors[0]).toEqual({
      code: 'NEGATIVE_ASSET_BALANCE',
      path: 'nonSuper.balance',
      message: 'Non-super balance must not be negative.',
    })
  })

  it('returns defensive errors for non-finite numbers and invalid dates', () => {
    const inputs = validInputs()
    inputs.assumptions.inflation = Number.NaN
    inputs.asOfDate = '2026-02-30'

    expect(errorCodes(inputs)).toContain('NON_FINITE_NUMBER')
    expect(errorCodes(inputs)).toContain('INVALID_DATE')
  })
})
