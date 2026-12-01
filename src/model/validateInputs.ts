import type { FireInputs, ISODate } from '../types/inputs'
import { createProjectedAustralianRuleRepository } from '../rules/continuation'
import type { RuleRepository, SuperRuleSet } from '../rules/repository'
import { calculateMaximumModelledExtraContribution } from '../super/calculateContributions'
import {
  calculateExactAge,
  compareISODates,
  getMonthTargetAgeReached,
  getProjectionStartMonth,
} from './dates'
import { allocateOpeningMortgageOffset, calculateDebtMortgageInterest } from './debt'
import {
  calculateWorkingDebtRecycling,
  createFireMortgageDebtCharacterState,
} from './fireInfrastructureState'

export type InputValidationErrorCode =
  | 'EXPENSE_START_AFTER_END'
  | 'NEGATIVE_RETIREMENT_MULTIPLIER'
  | 'NEGATIVE_TAX_DEDUCTIONS'
  | 'NEGATIVE_SALARY_SACRIFICE'
  | 'NEGATIVE_EMPLOYER_SUPER_RATE'
  | 'DUPLICATE_PERSON_ID'
  | 'DUPLICATE_MORTGAGE_ID'
  | 'NON_HOMEOWNER_MORTGAGE'
  | 'INVALID_TARGET_AGE'
  | 'TARGET_AGE_BEFORE_PROJECTION_START'
  | 'INVALID_ADDITIONAL_WORK_AFTER_FIRE_MONTHS'
  | 'NEGATIVE_CURRENT_OFFSET'
  | 'NEGATIVE_ASSET_BALANCE'
  | 'DOB_AFTER_AS_OF_DATE'
  | 'TARGET_AGE_NOT_ABOVE_YOUNGEST'
  | 'NEGATIVE_SALARY'
  | 'NEGATIVE_EXPENSE'
  | 'SALARY_SACRIFICE_EXCEEDS_CASH_INCOME'
  | 'CONCESSIONAL_CONTRIBUTION_EXCEEDS_MODELLED_MAXIMUM'
  | 'DEBT_PRINCIPAL_NOT_POSITIVE'
  | 'DEBT_REPAYMENT_NOT_POSITIVE'
  | 'NEGATIVE_RINGFENCED_OFFSET'
  | 'CURRENT_OFFSET_BELOW_EMERGENCY_FUND'
  | 'NEGATIVE_MORTGAGE_FEES'
  | 'DEBT_INTEREST_RATE_AT_OR_BELOW_NEGATIVE_100_PERCENT'
  | 'MORTGAGE_NEGATIVE_AMORTISATION'
  | 'HOUSEHOLD_PERSON_COUNT_MISMATCH'
  | 'INVALID_RETURN_ASSUMPTION'
  | 'INVALID_RETURN_COMPOSITION'
  | 'INVALID_NON_SUPER_OWNERSHIP'
  | 'INVALID_OPENING_UNREALISED_CAPITAL_GAIN'
  | 'INVALID_DEBT_RECYCLING_DEBT'
  | 'INVALID_DEBT_RECYCLING_INVESTMENTS'
  | 'INVALID_DEBT_RECYCLING_OWNERSHIP'
  | 'DEBT_RECYCLING_INVESTMENTS_REQUIRED'
  | 'DISABLED_DEBT_RECYCLING_HAS_OPENING_STATE'
  | 'INCOMPATIBLE_WORKING_MORTGAGE_STRATEGIES'
  | 'INVALID_RETIREMENT_CASH_RESERVE_MONTHS'
  | 'NON_FINITE_NUMBER'
  | 'INVALID_DATE'

export interface InputValidationError {
  code: InputValidationErrorCode
  path: string
  message: string
}

export interface InputValidationResult {
  valid: boolean
  errors: InputValidationError[]
}

function addError(
  errors: InputValidationError[],
  code: InputValidationErrorCode,
  path: string,
  message: string,
): void {
  errors.push({ code, path, message })
}

function isFiniteInput(
  errors: InputValidationError[],
  path: string,
  value: number,
): boolean {
  if (Number.isFinite(value)) return true

  addError(
    errors,
    'NON_FINITE_NUMBER',
    path,
    'Value must be a finite number.',
  )
  return false
}

function isValidDate(
  errors: InputValidationError[],
  path: string,
  date: ISODate,
): boolean {
  try {
    compareISODates(date, date)
    return true
  } catch {
    addError(errors, 'INVALID_DATE', path, 'Value must be a valid ISO date.')
    return false
  }
}

function validateFiniteNumbers(
  inputs: FireInputs,
  errors: InputValidationError[],
): void {
  for (const [path, value] of Object.entries({
    'assumptions.inflation': inputs.assumptions.inflation,
    'assumptions.nonSuperNominalReturnAfterFeesBeforeTax':
      inputs.assumptions.nonSuperNominalReturnAfterFeesBeforeTax,
    'assumptions.superNominalReturnAfterFeesBeforeTax':
      inputs.assumptions.superNominalReturnAfterFeesBeforeTax,
    'assumptions.incomeReturnShare': inputs.assumptions.incomeReturnShare,
    'assumptions.frankingCreditRate': inputs.assumptions.frankingCreditRate,
    'assumptions.targetAge': inputs.assumptions.targetAge,
    'assumptions.targetEndingBalanceReal':
      inputs.assumptions.targetEndingBalanceReal,
    'assumptions.additionalWorkAfterFireMonths':
      inputs.assumptions.additionalWorkAfterFireMonths,
    'assumptions.retirementCashReserveMonths':
      inputs.assumptions.retirementCashReserveMonths,
    'nonSuper.balance': inputs.nonSuper.balance,
    'nonSuper.currentUnrealisedCapitalGain':
      inputs.nonSuper.currentUnrealisedCapitalGain ?? 0,
  })) {
    isFiniteInput(errors, path, value)
  }

  inputs.people.forEach((person, index) => {
    const prefix = `people[${index}]`
    const values: Array<[string, number | undefined]> = [
      ['superBalance', person.superBalance],
      ['annualSalaryExcludingSuper', person.annualSalaryExcludingSuper],
      ['annualBonus', person.annualBonus],
      ['annualSalarySacrifice', person.annualSalarySacrifice],
      ['annualTaxDeductions', person.annualTaxDeductions],
      ['employerSuperRate', person.employerSuperRate],
      ['realSalaryGrowth', person.realSalaryGrowth],
    ]

    for (const [field, value] of values) {
      if (value !== undefined) {
        isFiniteInput(errors, `${prefix}.${field}`, value)
      }
    }
  })

  inputs.expenses.forEach((expense, index) => {
    const prefix = `expenses[${index}]`
    const values: Array<[string, number | undefined]> = [
      ['annualAmount', expense.annualAmount],
      ['inflationMultiplier', expense.inflationMultiplier],
      ['retirementMultiplier', expense.retirementMultiplier],
    ]

    for (const [field, value] of values) {
      if (value !== undefined) {
        isFiniteInput(errors, `${prefix}.${field}`, value)
      }
    }
  })

  inputs.debts.forEach((debt, index) => {
    const prefix = `debts[${index}]`
    for (const [field, value] of [
      ['currentPrincipalBalance', debt.currentPrincipalBalance],
      [
        'scheduledMonthlyRepaymentExcludingFees',
        debt.scheduledMonthlyRepaymentExcludingFees,
      ],
      ['annualInterestRate', debt.annualInterestRate],
      ['annualFees', debt.annualFees],
      ['currentOffsetBalance', debt.currentOffsetBalance],
      [
        'minimumRingfencedOffsetBalance',
        debt.minimumRingfencedOffsetBalance,
      ],
      ['debtRecycling.currentDeductibleDebt', debt.debtRecycling?.currentDeductibleDebt],
      ['debtRecycling.currentDebtRecycledInvestmentsBalance', debt.debtRecycling?.currentDebtRecycledInvestmentsBalance],
    ] as const) {
      if (value !== undefined) isFiniteInput(errors, `${prefix}.${field}`, value)
    }
  })
}

export function validateInputs(
  inputs: FireInputs,
  rules?: Pick<RuleRepository<unknown, SuperRuleSet, unknown>, 'resolveSuper'>,
): InputValidationResult {
  const errors: InputValidationError[] = []
  validateFiniteNumbers(inputs, errors)
  if (inputs.assumptions.retirementCashReserveMonths < 0) {
    addError(
      errors,
      'INVALID_RETIREMENT_CASH_RESERVE_MONTHS',
      'assumptions.retirementCashReserveMonths',
      'Retirement cash reserve months must be non-negative.',
    )
  }
  if (
    Number.isFinite(inputs.assumptions.targetAge) &&
    !Number.isSafeInteger(inputs.assumptions.targetAge)
  ) {
    addError(errors, 'INVALID_TARGET_AGE', 'assumptions.targetAge', 'Target age must be a whole number.')
  }
  const additionalWorkMonths = inputs.assumptions.additionalWorkAfterFireMonths
  if (
    Number.isFinite(additionalWorkMonths) &&
    (additionalWorkMonths < 0 || !Number.isSafeInteger(additionalWorkMonths))
  ) {
    addError(errors, 'INVALID_ADDITIONAL_WORK_AFTER_FIRE_MONTHS', 'assumptions.additionalWorkAfterFireMonths', 'Additional work after FIRE must be a non-negative whole number of months.')
  }
  const expectedPeople =
    inputs.household.relationshipStatus === 'single' ? 1 : 2
  if (inputs.people.length !== expectedPeople) {
    addError(
      errors,
      'HOUSEHOLD_PERSON_COUNT_MISMATCH',
      'people',
      `${inputs.household.relationshipStatus} households require ${expectedPeople} person${expectedPeople === 1 ? '' : 's'}.`,
    )
  }

  const asOfDateIsValid = isValidDate(errors, 'asOfDate', inputs.asOfDate)
  const currentAges: number[] = []
  const seenPersonIds = new Set<string>()

  inputs.people.forEach((person, index) => {
    const prefix = `people[${index}]`
    if (seenPersonIds.has(person.id)) {
      addError(errors, 'DUPLICATE_PERSON_ID', `${prefix}.id`, 'Person IDs must be unique.')
    }
    seenPersonIds.add(person.id)

    for (const [field, value, code, message] of [
      ['annualTaxDeductions', person.annualTaxDeductions, 'NEGATIVE_TAX_DEDUCTIONS', 'Tax deductions must not be negative.'],
      ['annualSalarySacrifice', person.annualSalarySacrifice, 'NEGATIVE_SALARY_SACRIFICE', 'Salary sacrifice must not be negative.'],
      ['employerSuperRate', person.employerSuperRate, 'NEGATIVE_EMPLOYER_SUPER_RATE', 'Employer super rate must not be negative.'],
    ] as const) {
      if (value !== undefined && Number.isFinite(value) && value < 0) {
        addError(errors, code, `${prefix}.${field}`, message)
      }
    }

    const dobIsValid = isValidDate(
      errors,
      `${prefix}.dateOfBirth`,
      person.dateOfBirth,
    )

    if (dobIsValid && asOfDateIsValid) {
      if (compareISODates(person.dateOfBirth, inputs.asOfDate) > 0) {
        addError(
          errors,
          'DOB_AFTER_AS_OF_DATE',
          `${prefix}.dateOfBirth`,
          'Date of birth must not be after the as-of date.',
        )
      } else {
        currentAges.push(
          calculateExactAge(person.dateOfBirth, inputs.asOfDate),
        )
      }
    }

    if (
      Number.isFinite(person.superBalance) &&
      person.superBalance < 0
    ) {
      addError(
        errors,
        'NEGATIVE_ASSET_BALANCE',
        `${prefix}.superBalance`,
        'Super balance must not be negative.',
      )
    }

    for (const [field, value] of [
      ['annualSalaryExcludingSuper', person.annualSalaryExcludingSuper],
      ['annualBonus', person.annualBonus],
    ] as const) {
      if (Number.isFinite(value) && value < 0) {
        addError(
          errors,
          'NEGATIVE_SALARY',
          `${prefix}.${field}`,
          'Salary and bonus amounts must not be negative.',
        )
      }
    }

    if (
      person.extraContributionMode !== 'max_super' &&
      Number.isFinite(person.annualSalarySacrifice) &&
      Number.isFinite(person.annualSalaryExcludingSuper) &&
      Number.isFinite(person.annualBonus) &&
      person.annualSalarySacrifice >
        person.annualSalaryExcludingSuper + person.annualBonus
    ) {
      addError(
        errors,
        'SALARY_SACRIFICE_EXCEEDS_CASH_INCOME',
        `${prefix}.annualSalarySacrifice`,
        'Salary sacrifice must not exceed salary and bonus cash income.',
      )
    }
  })

  if (
    Number.isFinite(inputs.nonSuper.balance) &&
    inputs.nonSuper.balance < 0
  ) {
    addError(
      errors,
      'NEGATIVE_ASSET_BALANCE',
      'nonSuper.balance',
      'Non-super balance must not be negative.',
    )
  }

  const openingGain = inputs.nonSuper.currentUnrealisedCapitalGain ?? 0
  if (
    Number.isFinite(openingGain) &&
    Number.isFinite(inputs.nonSuper.balance) &&
    inputs.nonSuper.balance >= 0 &&
    (openingGain < 0 || openingGain > inputs.nonSuper.balance)
  ) {
    addError(
      errors,
      'INVALID_OPENING_UNREALISED_CAPITAL_GAIN',
      'nonSuper.currentUnrealisedCapitalGain',
      'Current unrealised capital gain must be between zero and the non-super balance.',
    )
  }

  for (const [path, rate] of [
    ['assumptions.inflation', inputs.assumptions.inflation],
    ['assumptions.nonSuperNominalReturnAfterFeesBeforeTax', inputs.assumptions.nonSuperNominalReturnAfterFeesBeforeTax],
    ['assumptions.superNominalReturnAfterFeesBeforeTax', inputs.assumptions.superNominalReturnAfterFeesBeforeTax],
  ] as const) {
    if (Number.isFinite(rate) && rate <= -1) addError(errors, 'INVALID_RETURN_ASSUMPTION', path, 'Annual return must be greater than -100%.')
  }
  for (const [path, share] of [
    ['assumptions.incomeReturnShare', inputs.assumptions.incomeReturnShare],
    ['assumptions.frankingCreditRate', inputs.assumptions.frankingCreditRate],
  ] as const) {
    if (Number.isFinite(share) && (share < 0 || share > 1)) addError(errors, 'INVALID_RETURN_COMPOSITION', path, 'Value must be between 0% and 100%.')
  }

  const personIds = new Set(inputs.people.map(({ id }) => id))
  const ownershipEntries = Object.entries(inputs.nonSuper.ownershipShareByPerson)
  const ownershipIds = new Set(ownershipEntries.map(([id]) => id))
  if (ownershipIds.size !== personIds.size || [...personIds].some((id) => !ownershipIds.has(id))) {
    addError(errors, 'INVALID_NON_SUPER_OWNERSHIP', 'nonSuper.ownershipShareByPerson', 'Ownership must contain exactly the household person IDs.')
  }
  let ownershipTotal = 0
  for (const [id, share] of ownershipEntries) {
    if (!isFiniteInput(errors, `nonSuper.ownershipShareByPerson.${id}`, share)) continue
    ownershipTotal += share
    if (share < 0 || share > 1) addError(errors, 'INVALID_NON_SUPER_OWNERSHIP', `nonSuper.ownershipShareByPerson.${id}`, 'Ownership share must be between 0% and 100%.')
  }
  if (Math.abs(ownershipTotal - 1) > 1e-9) addError(errors, 'INVALID_NON_SUPER_OWNERSHIP', 'nonSuper.ownershipShareByPerson', 'Ownership shares must sum to 100%.')
  if (inputs.household.relationshipStatus === 'single' && inputs.people[0] !== undefined && inputs.nonSuper.ownershipShareByPerson[inputs.people[0].id] !== 1) {
    addError(errors, 'INVALID_NON_SUPER_OWNERSHIP', `nonSuper.ownershipShareByPerson.${inputs.people[0].id}`, 'A single person must own 100%.')
  }

  const futureOwnership = inputs.nonSuper.futureAdditionsOwnershipShareByPerson
  if (futureOwnership != null && typeof futureOwnership === 'object' && !Array.isArray(futureOwnership)) {
    for (const [id, share] of Object.entries(futureOwnership)) {
      isFiniteInput(errors, `nonSuper.futureAdditionsOwnershipShareByPerson.${id}`, share)
    }
  }
  if (
    futureOwnership == null ||
    typeof futureOwnership !== 'object' ||
    Array.isArray(futureOwnership) ||
    Object.keys(futureOwnership).length !== personIds.size ||
    [...personIds].some((id) => !Object.hasOwn(futureOwnership, id)) ||
    !isAllowedInvestmentOwner(
      inputs.people.map(({ id }) => futureOwnership[id]),
      inputs.household.relationshipStatus,
    )
  ) {
    addError(
      errors,
      'INVALID_NON_SUPER_OWNERSHIP',
      'nonSuper.futureAdditionsOwnershipShareByPerson',
      inputs.household.relationshipStatus === 'single'
        ? 'Future non-super additions must be owned by the single household member.'
        : 'Future non-super additions must be owned by one household member or Joint 50/50.',
    )
  }

  inputs.expenses.forEach((expense, index) => {
    if (Number.isFinite(expense.annualAmount) && expense.annualAmount < 0) {
      addError(
        errors,
        'NEGATIVE_EXPENSE',
        `expenses[${index}].annualAmount`,
        'Expense amount must not be negative.',
      )
    }

    if (
      expense.retirementMultiplier !== undefined &&
      Number.isFinite(expense.retirementMultiplier) &&
      expense.retirementMultiplier < 0
    ) {
      addError(errors, 'NEGATIVE_RETIREMENT_MULTIPLIER', `expenses[${index}].retirementMultiplier`, 'Retirement multiplier must not be negative.')
    }
    const startDateValid = expense.startDate !== undefined &&
      isValidDate(errors, `expenses[${index}].startDate`, expense.startDate)
    const endDateValid = expense.endDate !== undefined &&
      isValidDate(errors, `expenses[${index}].endDate`, expense.endDate)
    if (
      startDateValid && endDateValid &&
      compareISODates(expense.startDate!, expense.endDate!) > 0
    ) {
      addError(errors, 'EXPENSE_START_AFTER_END', `expenses[${index}].startDate`, 'Expense start date must not be after its end date.')
    }
  })

  if (
    currentAges.length === inputs.people.length &&
    currentAges.length > 0 &&
    Number.isFinite(inputs.assumptions.targetAge)
  ) {
    const youngestAge = Math.min(...currentAges)
    if (inputs.assumptions.targetAge <= youngestAge) {
      addError(
        errors,
        'TARGET_AGE_NOT_ABOVE_YOUNGEST',
        'assumptions.targetAge',
        'Target age must be above the current age of the youngest person.',
      )
    }
  }

  if (
    asOfDateIsValid &&
    currentAges.length === inputs.people.length &&
    currentAges.length > 0 &&
    Number.isSafeInteger(inputs.assumptions.targetAge) &&
    inputs.assumptions.targetAge >= 0
  ) {
    const youngestPerson = [...inputs.people].sort((a, b) =>
      compareISODates(b.dateOfBirth, a.dateOfBirth))[0]!
    const targetMonth = getMonthTargetAgeReached(
      youngestPerson.dateOfBirth,
      inputs.assumptions.targetAge,
    )
    if (compareISODates(targetMonth, getProjectionStartMonth(inputs.asOfDate)) < 0) {
      addError(errors, 'TARGET_AGE_BEFORE_PROJECTION_START', 'assumptions.targetAge', 'Target age must be reached on or after the first projection month.')
    }
  }

  const seenMortgageIds = new Set<string>()
  const prioritiseOffset = inputs.debts.some(
    (debt) => debt.prioritiseOffsetDuringAccumulation === true,
  )
  inputs.debts.forEach((debt, index) => {
    const prefix = `debts[${index}]`
    if (inputs.household.homeownership === 'nonHomeowner') {
      addError(
        errors,
        'NON_HOMEOWNER_MORTGAGE',
        prefix,
        "A household that is not a homeowner can't have a mortgage.",
      )
    }
    if (seenMortgageIds.has(debt.id)) {
      addError(errors, 'DUPLICATE_MORTGAGE_ID', `${prefix}.id`, 'Mortgage IDs must be unique.')
    }
    seenMortgageIds.add(debt.id)
    const currentOffsetValid = Number.isFinite(debt.currentOffsetBalance)
    if (currentOffsetValid && debt.currentOffsetBalance < 0) {
      addError(errors, 'NEGATIVE_CURRENT_OFFSET', `${prefix}.currentOffsetBalance`, 'Current offset balance must not be negative.')
    }
    const principalValid = Number.isFinite(debt.currentPrincipalBalance)
    const repaymentValid = Number.isFinite(
      debt.scheduledMonthlyRepaymentExcludingFees,
    )
    const offsetValid = Number.isFinite(
      debt.minimumRingfencedOffsetBalance,
    )
    const rateValid = Number.isFinite(debt.annualInterestRate)
    const feesValid = Number.isFinite(debt.annualFees)
    const debtRecycling = debt.debtRecycling

    if (principalValid && debt.currentPrincipalBalance <= 0) {
      addError(
        errors,
        'DEBT_PRINCIPAL_NOT_POSITIVE',
        `${prefix}.currentPrincipalBalance`,
        'Current debt principal must be greater than zero.',
      )
    }
    if (
      repaymentValid &&
      debt.scheduledMonthlyRepaymentExcludingFees <= 0
    ) {
      addError(
        errors,
        'DEBT_REPAYMENT_NOT_POSITIVE',
        `${prefix}.scheduledMonthlyRepaymentExcludingFees`,
        'Scheduled monthly repayment must be greater than zero.',
      )
    }
    if (offsetValid && debt.minimumRingfencedOffsetBalance < 0) {
      addError(
        errors,
        'NEGATIVE_RINGFENCED_OFFSET',
        `${prefix}.minimumRingfencedOffsetBalance`,
        'Ring-fenced offset balance must not be negative.',
      )
    }
    if (
      offsetValid &&
      currentOffsetValid &&
      debt.currentOffsetBalance < debt.minimumRingfencedOffsetBalance
    ) {
      addError(
        errors,
        'CURRENT_OFFSET_BELOW_EMERGENCY_FUND',
        `${prefix}.currentOffsetBalance`,
        'Current offset balance must be at least the Emergency fund.',
      )
    }
    if (feesValid && debt.annualFees < 0) {
      addError(
        errors,
        'NEGATIVE_MORTGAGE_FEES',
        `${prefix}.annualFees`,
        'Annual mortgage fees must not be negative.',
      )
    }
    if (rateValid && debt.annualInterestRate <= -1) {
      addError(
        errors,
        'DEBT_INTEREST_RATE_AT_OR_BELOW_NEGATIVE_100_PERCENT',
        `${prefix}.annualInterestRate`,
        'Debt interest rate must be greater than -100%.',
      )
    }

    if (prioritiseOffset && debtRecycling?.enabled === true) {
      addError(
        errors,
        'INCOMPATIBLE_WORKING_MORTGAGE_STRATEGIES',
        `${prefix}.debtRecycling.enabled`,
        'Prioritising offset and debt recycling cannot both be enabled.',
      )
    }

    if (debtRecycling !== undefined) {
      const deductibleDebt = debtRecycling.currentDeductibleDebt
      const recycledInvestments =
        debtRecycling.currentDebtRecycledInvestmentsBalance
      if (
        Number.isFinite(deductibleDebt) &&
        Number.isFinite(debt.currentPrincipalBalance) &&
        (deductibleDebt < 0 || deductibleDebt > debt.currentPrincipalBalance)
      ) {
        addError(
          errors,
          'INVALID_DEBT_RECYCLING_DEBT',
          `${prefix}.debtRecycling.currentDeductibleDebt`,
          'Current deductible debt must be between zero and current mortgage principal.',
        )
      }
      if (
        Number.isFinite(recycledInvestments) &&
        Number.isFinite(inputs.nonSuper.balance) &&
        inputs.nonSuper.balance >= 0 &&
        (recycledInvestments < 0 || recycledInvestments > inputs.nonSuper.balance)
      ) {
        addError(
          errors,
          'INVALID_DEBT_RECYCLING_INVESTMENTS',
          `${prefix}.debtRecycling.currentDebtRecycledInvestmentsBalance`,
          'Current debt-recycled investments must be between zero and the non-super balance.',
        )
      }
      if (debtRecycling.enabled && deductibleDebt > 0 && recycledInvestments <= 0) {
        addError(
          errors,
          'DEBT_RECYCLING_INVESTMENTS_REQUIRED',
          `${prefix}.debtRecycling.currentDebtRecycledInvestmentsBalance`,
          'Positive current deductible debt requires positive current debt-recycled investments.',
        )
      }
      if (!debtRecycling.enabled && (deductibleDebt !== 0 || recycledInvestments !== 0)) {
        addError(
          errors,
          'DISABLED_DEBT_RECYCLING_HAS_OPENING_STATE',
          `${prefix}.debtRecycling`,
          'Disabled debt recycling must not contain deductible debt or debt-recycled investments.',
        )
      }
      validateDebtRecyclingOwnership(
        errors,
        `${prefix}.debtRecycling.ownershipShareByPerson`,
        debtRecycling.ownershipShareByPerson,
        inputs,
      )
    }

    if (
      principalValid &&
      debt.currentPrincipalBalance > 0 &&
      repaymentValid &&
      debt.scheduledMonthlyRepaymentExcludingFees > 0 &&
      offsetValid &&
      debt.minimumRingfencedOffsetBalance >= 0 &&
      currentOffsetValid &&
      debt.currentOffsetBalance >= debt.minimumRingfencedOffsetBalance &&
      (debtRecycling?.enabled !== true ||
        (Number.isFinite(debtRecycling.currentDeductibleDebt) &&
          debtRecycling.currentDeductibleDebt >= 0 &&
          debtRecycling.currentDeductibleDebt <= debt.currentPrincipalBalance)) &&
      rateValid &&
      debt.annualInterestRate > -1
    ) {
      const { openingOffset, cashForInvestment } = allocateOpeningMortgageOffset(debt)
      const debtState = createFireMortgageDebtCharacterState(debt)
      const { privateDebtNominal, deductibleDebtNominal } = debtRecycling?.enabled === true
        ? calculateWorkingDebtRecycling(debtState, cashForInvestment)
        : debtState
      const { interest } = calculateDebtMortgageInterest(
        { privateDebt: privateDebtNominal, deductibleDebt: deductibleDebtNominal, offset: openingOffset },
        debt.annualInterestRate,
        'private_then_deductible',
      )

      if (debt.scheduledMonthlyRepaymentExcludingFees <= interest) {
        addError(
          errors,
          'MORTGAGE_NEGATIVE_AMORTISATION',
          `${prefix}.scheduledMonthlyRepaymentExcludingFees`,
          'Scheduled repayment must exceed modelled monthly mortgage interest.',
        )
      }
    }
  })

  const totalEnabledDebtRecycledInvestments = inputs.debts.reduce(
    (sum, debt) => sum + (debt.debtRecycling?.enabled === true
      ? debt.debtRecycling.currentDebtRecycledInvestmentsBalance
      : 0),
    0,
  )
  if (
    Number.isFinite(totalEnabledDebtRecycledInvestments) &&
    Number.isFinite(inputs.nonSuper.balance) &&
    inputs.nonSuper.balance >= 0 &&
    totalEnabledDebtRecycledInvestments > inputs.nonSuper.balance
  ) {
    addError(
      errors,
      'INVALID_DEBT_RECYCLING_INVESTMENTS',
      'debts',
      'Total current debt-recycled investments must not exceed the non-super balance.',
    )
  }

  // Check each person whose contribution inputs are usable, so this error is
  // reported alongside any unrelated error (MODEL §9.3, §19).
  const contributionInputsUsable = (person: FireInputs['people'][number]): boolean =>
    [person.annualSalaryExcludingSuper, person.annualBonus, person.annualSalarySacrifice, person.employerSuperRate ?? 0]
      .every((value) => Number.isFinite(value) && value >= 0)
  const inflation = inputs.assumptions.inflation
  if (asOfDateIsValid && Number.isFinite(inflation) && inflation > -1) {
    const contributionRules = rules ??
      createProjectedAustralianRuleRepository(inflation)
    const resolution = contributionRules.resolveSuper(inputs.asOfDate)
    if (resolution.status !== 'missing') {
      inputs.people.forEach((person, index) => {
        if (person.extraContributionMode === 'max_super' || !contributionInputsUsable(person)) return
        const maximum = calculateMaximumModelledExtraContribution(person, resolution.value)
        if (person.annualSalarySacrifice > maximum) {
          addError(errors, 'CONCESSIONAL_CONTRIBUTION_EXCEEDS_MODELLED_MAXIMUM', `people[${index}].annualSalarySacrifice`, 'Salary sacrifice must not exceed the current-year maximum extra contribution included.')
        }
      })
    }
  }

  return { valid: errors.length === 0, errors }
}

function validateDebtRecyclingOwnership(
  errors: InputValidationError[],
  path: string,
  ownership: Readonly<Record<string, number>>,
  inputs: FireInputs,
): void {
  const personIds = inputs.people.map(({ id }) => id)
  const entries = Object.entries(ownership)
  const exactIds = entries.length === personIds.length &&
    personIds.every((id) => Object.hasOwn(ownership, id))
  const sharesFinite = entries.every(([id, share]) =>
    isFiniteInput(errors, `${path}.${id}`, share))
  const shares = personIds.map((id) => ownership[id])
  const validChoice = isAllowedInvestmentOwner(shares, inputs.household.relationshipStatus)
  if (!exactIds || !sharesFinite || !validChoice) {
    addError(
      errors,
      'INVALID_DEBT_RECYCLING_OWNERSHIP',
      path,
      inputs.household.relationshipStatus === 'single'
        ? 'A single person must own 100% of debt-recycled investments.'
        : 'Debt-recycled investments must be owned by one person or Joint 50/50.',
    )
  }
}

function isAllowedInvestmentOwner(
  shares: readonly (number | undefined)[],
  relationshipStatus: FireInputs['household']['relationshipStatus'],
): boolean {
  const [first, second] = shares

  return relationshipStatus === 'single'
    ? shares.length === 1 && first === 1
    : shares.length === 2 && (
        (first === 1 && second === 0) ||
        (first === 0 && second === 1) ||
        (first === 0.5 && second === 0.5)
      )
}
