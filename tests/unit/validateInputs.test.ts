import { describe, expect, it } from 'vitest'

import { buildWorkingAccumulationPath } from '../../src/model/accumulate'
import { getProjectionStartMonth } from '../../src/model/dates'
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
      retirementCashReserveMonths: 0,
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
    nonSuper: {
      balance: 100_000,
      ownershipShareByPerson: { "person-1": 1 },
      futureAdditionsOwnershipShareByPerson: { "person-1": 1 },
    },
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
        prioritiseOffsetDuringAccumulation: false,
        mortgageAtRetirement: 'continue_repayments',
      },
    ],
  }
}

function errorCodes(inputs: FireInputs): string[] {
  return validateInputs(inputs).errors.map((error) => error.code)
}

describe('validateInputs', () => {

  it('rejects an expense start after its end and a negative retirement multiplier', () => {
    const model = validInputs()
    model.expenses[0] = { ...model.expenses[0]!, startDate: '2027-01-01', endDate: '2026-12-31', retirementMultiplier: -1 }
    expect(validateInputs(model)).toMatchObject({
      valid: false,
      errors: expect.arrayContaining([
        expect.objectContaining({ code: 'EXPENSE_START_AFTER_END', path: 'expenses[0].startDate' }),
        expect.objectContaining({ code: 'NEGATIVE_RETIREMENT_MULTIPLIER', path: 'expenses[0].retirementMultiplier' }),
      ]),
    })
  })

  it.each([
    ['annualTaxDeductions', 'NEGATIVE_TAX_DEDUCTIONS'],
    ['annualSalarySacrifice', 'NEGATIVE_SALARY_SACRIFICE'],
    ['employerSuperRate', 'NEGATIVE_EMPLOYER_SUPER_RATE'],
  ] as const)('rejects negative %s', (field, code) => {
    const model = validInputs()
    model.people[0]![field] = -1
    expect(validateInputs(model)).toMatchObject({
      valid: false,
      errors: expect.arrayContaining([expect.objectContaining({ code, path: `people[0].${field}` })]),
    })
  })

  it('rejects duplicate person and mortgage IDs at the duplicate field', () => {
    const model = validInputs()
    model.household.relationshipStatus = 'couple'
    model.people.push({ ...model.people[0]! })
    model.debts.push({ ...model.debts[0]! })
    expect(validateInputs(model)).toMatchObject({
      valid: false,
      errors: expect.arrayContaining([
        expect.objectContaining({ code: 'DUPLICATE_PERSON_ID', path: 'people[1].id' }),
        expect.objectContaining({ code: 'DUPLICATE_MORTGAGE_ID', path: 'debts[1].id' }),
      ]),
    })
  })

  it.each([60.5, 60])('validates whole target age %s', (targetAge) => {
    const model = validInputs()
    model.assumptions.targetAge = targetAge
    if (targetAge === 60) {
      expect(validateInputs(model)).toEqual({ valid: true, errors: [] })
    } else {
      expect(validateInputs(model)).toMatchObject({
        valid: false,
        errors: expect.arrayContaining([expect.objectContaining({ code: 'INVALID_TARGET_AGE', path: 'assumptions.targetAge' })]),
      })
    }
  })

  it('rejects a target-age month before the first projection month', () => {
    const model = validInputs()
    model.people[0]!.dateOfBirth = '1966-08-20'
    model.assumptions.targetAge = 60
    expect(validateInputs(model)).toMatchObject({
      valid: false,
      errors: expect.arrayContaining([expect.objectContaining({ code: 'TARGET_AGE_BEFORE_PROJECTION_START', path: 'assumptions.targetAge' })]),
    })
    model.asOfDate = '2026-08-01'
    expect(validateInputs(model)).toEqual({ valid: true, errors: [] })
  })

  it.each([-1, 1.5, 0, 12])('validates additional work months %s', (months) => {
    const model = validInputs()
    model.assumptions.additionalWorkAfterFireMonths = months
    if (months === 0 || months === 12) {
      expect(validateInputs(model)).toEqual({ valid: true, errors: [] })
    } else {
      expect(validateInputs(model)).toMatchObject({
        valid: false,
        errors: expect.arrayContaining([expect.objectContaining({ code: 'INVALID_ADDITIONAL_WORK_AFTER_FIRE_MONTHS', path: 'assumptions.additionalWorkAfterFireMonths' })]),
      })
    }
  })

  it.each([-1, -0.99])('validates inflation %s', (inflation) => {
    const model = validInputs()
    model.assumptions.inflation = inflation
    if (inflation === -0.99) {
      expect(validateInputs(model)).toEqual({ valid: true, errors: [] })
    } else {
      expect(validateInputs(model)).toMatchObject({
        valid: false,
        errors: expect.arrayContaining([expect.objectContaining({ code: 'INVALID_RETURN_ASSUMPTION', path: 'assumptions.inflation' })]),
      })
    }
  })

  it('rejects negative current offset independently of the Emergency fund', () => {
    const model = validInputs()
    model.debts[0]!.currentOffsetBalance = -1
    model.debts[0]!.minimumRingfencedOffsetBalance = -2
    expect(validateInputs(model)).toMatchObject({
      valid: false,
      errors: expect.arrayContaining([expect.objectContaining({ code: 'NEGATIVE_CURRENT_OFFSET', path: 'debts[0].currentOffsetBalance' })]),
    })
  })

  it('returns a validation error for negative current offset while prioritising offset', () => {
    const model = validInputs()
    model.debts[0]!.currentOffsetBalance = -1
    model.debts[0]!.prioritiseOffsetDuringAccumulation = true
    expect(validateInputs(model)).toMatchObject({
      valid: false,
      errors: expect.arrayContaining([expect.objectContaining({ code: 'NEGATIVE_CURRENT_OFFSET', path: 'debts[0].currentOffsetBalance' })]),
    })
  })

  it.each([2_500, 2_500.01])('requires repayment above first-month interest for %s', (repayment) => {
    const model = validInputs()
    Object.assign(model.debts[0]!, {
      currentPrincipalBalance: 500_000,
      annualInterestRate: 0.06,
      currentOffsetBalance: 0,
      minimumRingfencedOffsetBalance: 0,
      annualFees: 0,
      scheduledMonthlyRepaymentExcludingFees: repayment,
    })
    if (repayment === 2_500.01) {
      expect(validateInputs(model)).toEqual({ valid: true, errors: [] })
    } else {
      expect(validateInputs(model)).toMatchObject({
        valid: false,
        errors: expect.arrayContaining([expect.objectContaining({ code: 'MORTGAGE_NEGATIVE_AMORTISATION', path: 'debts[0].scheduledMonthlyRepaymentExcludingFees' })]),
      })
    }
  })

  it.each([
    { strategy: 'prioritised offset above principal', prioritise: true, recycle: false, offset: 350_000, interestBearingBalance: 0 },
    { strategy: 'ordinary investing', prioritise: false, recycle: false, offset: 80_000, interestBearingBalance: 250_000 },
    { strategy: 'debt recycling', prioritise: false, recycle: true, offset: 80_000, interestBearingBalance: 250_000 },
  ])('validates repayment against the first projected interest with $strategy', ({ prioritise, recycle, offset, interestBearingBalance }) => {
    const model = validInputs()
    const debt = model.debts[0]!
    debt.prioritiseOffsetDuringAccumulation = prioritise
    debt.currentOffsetBalance = offset
    debt.annualInterestRate = 0.05
    if (recycle) {
      debt.debtRecycling = {
        enabled: true,
        currentDeductibleDebt: 100_000,
        currentDebtRecycledInvestmentsBalance: 100_000,
        ownershipShareByPerson: { 'person-1': 1 },
      }
    }

    const firstMonth = getProjectionStartMonth(model.asOfDate)
    const projectedDebt = buildWorkingAccumulationPath({
      inputs: model,
      projectionStartDate: firstMonth,
      projectionEndDate: firstMonth,
      calculateMedicareLevy: () => 0,
    }).months[0]!.debts[0]!
    expect(projectedDebt.interestBearingBalanceNominal).toBe(interestBearingBalance)

    const interest = projectedDebt.interestNominal
    if (interest > 0) {
      debt.scheduledMonthlyRepaymentExcludingFees = interest
      expect(errorCodes(model)).toContain('MORTGAGE_NEGATIVE_AMORTISATION')
    } else {
      expect(interest).toBe(0)
      debt.scheduledMonthlyRepaymentExcludingFees = 0
      expect(errorCodes(model)).toContain('DEBT_REPAYMENT_NOT_POSITIVE')
    }
    // Use the next representable repayment to check the unrounded boundary.
    debt.scheduledMonthlyRepaymentExcludingFees =
      interest + Math.max(1, interest) * Number.EPSILON / 2
    expect(validateInputs(model)).toEqual({ valid: true, errors: [] })
  })

  it.each([0, 1])('rejects recycling when mortgage %s prioritises offset', (offsetIndex) => {
    const model = validInputs()
    model.debts.push({ ...model.debts[0]!, id: 'mortgage-2' })
    model.debts[offsetIndex]!.prioritiseOffsetDuringAccumulation = true
    model.debts[0]!.debtRecycling = {
      enabled: true,
      currentDeductibleDebt: 0,
      currentDebtRecycledInvestmentsBalance: 0,
      ownershipShareByPerson: { 'person-1': 1 },
    }
    expect(validateInputs(model)).toMatchObject({
      valid: false,
      errors: expect.arrayContaining([expect.objectContaining({ code: 'INCOMPATIBLE_WORKING_MORTGAGE_STRATEGIES', path: 'debts[0].debtRecycling.enabled' })]),
    })
  })

  it('rejects current salary sacrifice above the modelled maximum', () => {
    const model = validInputs()
    model.people[0]!.annualSalarySacrifice = 30_000
    expect(validateInputs(model)).toMatchObject({
      valid: false,
      errors: expect.arrayContaining([expect.objectContaining({
        code: 'CONCESSIONAL_CONTRIBUTION_EXCEEDS_MODELLED_MAXIMUM',
        path: 'people[0].annualSalarySacrifice',
      })]),
    })
  })

  it('accepts salary sacrifice equal to the modelled maximum and rejects one cent more', () => {
    // $221,000 salary at the 12% SG rate gives $26,520 employer super, so the
    // 2026-27 cap of $32,500 leaves $5,980 (MODEL §9.3). The bonus does not
    // attract super, so it does not reduce the headroom.
    const model = validInputs()
    model.people[0]!.annualSalaryExcludingSuper = 221_000
    model.people[0]!.annualBonus = 39_865
    model.people[0]!.bonusQualifiesForSuper = false
    model.people[0]!.annualSalarySacrifice = 5_980
    expect(validateInputs(model)).toEqual({ valid: true, errors: [] })
    model.people[0]!.annualSalarySacrifice = 5_980.01
    expect(validateInputs(model).errors).toContainEqual(expect.objectContaining({
      code: 'CONCESSIONAL_CONTRIBUTION_EXCEEDS_MODELLED_MAXIMUM',
      path: 'people[0].annualSalarySacrifice',
    }))
  })

  it('reports an over-maximum salary sacrifice alongside an unrelated error', () => {
    const model = validInputs()
    model.people[0]!.annualSalarySacrifice = 30_000
    model.people[0]!.annualTaxDeductions = -1
    const codes = validateInputs(model).errors.map(({ code }) => code)
    expect(codes).toContain('NEGATIVE_TAX_DEDUCTIONS')
    expect(codes).toContain('CONCESSIONAL_CONTRIBUTION_EXCEEDS_MODELLED_MAXIMUM')
  })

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
    inputs.nonSuper.ownershipShareByPerson = { 'person-1': 1, 'person-2': 0 }
    inputs.nonSuper.futureAdditionsOwnershipShareByPerson = { 'person-1': 1, 'person-2': 0 }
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
    inputs.nonSuper.futureAdditionsOwnershipShareByPerson = { 'person-1': 0.5, 'person-2': 0.5 }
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
    inputs.nonSuper.futureAdditionsOwnershipShareByPerson = ownership
    expect(validateInputs(inputs)).toEqual({ valid: true, errors: [] })
  })

  describe('future ordinary non-super ownership', () => {
    function withOwners(relationshipStatus: 'single' | 'couple', ownership?: Record<string, number>) {
      const inputs = validInputs()
      const first = { ...inputs.people[0]!, id: 'a' }
      inputs.household.relationshipStatus = relationshipStatus
      inputs.people = relationshipStatus === 'single' ? [first] : [first, { ...first, id: 'b' }]
      inputs.nonSuper = {
        balance: 100_000,
        ownershipShareByPerson: relationshipStatus === 'single' ? { a: 1 } : { a: 0.7, b: 0.3 },
        ...(ownership === undefined ? {} : { futureAdditionsOwnershipShareByPerson: ownership }),
      } as FireInputs['nonSuper']
      return inputs
    }

    it.each([
      ['couple', { a: 1, b: 0 }],
      ['couple', { a: 0, b: 1 }],
      ['couple', { a: 0.5, b: 0.5 }],
      ['single', { a: 1 }],
    ] as const)('accepts %s ownership %j', (status, ownership) => {
      expect(validateInputs(withOwners(status, ownership))).toEqual({ valid: true, errors: [] })
    })

    it.each([
      ['couple', { a: 0.7, b: 0.3 }],
      ['couple', undefined],
      ['couple', { a: 1 }],
      ['couple', { a: 0.5, b: 0.5, extra: 0 }],
      ['couple', { a: 0.5, extra: 0.5 }],
      ['couple', { a: 0.5 + 5e-10, b: 0.5 - 5e-10 }],
      ['couple', { a: 0.5 + 2e-9, b: 0.5 - 2e-9 }],
      ['single', { a: 1 - 5e-10 }],
      ['single', { a: 0.5 }],
    ] as const)('rejects %s ownership %j at the ownership map path', (status, ownership) => {
      expect(validateInputs(withOwners(status, ownership)).errors).toEqual([
        expect.objectContaining({
          code: 'INVALID_NON_SUPER_OWNERSHIP',
          path: 'nonSuper.futureAdditionsOwnershipShareByPerson',
        }),
      ])
    })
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
