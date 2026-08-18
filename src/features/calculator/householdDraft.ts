import {
  validateInputs,
  type FireInputs,
  type HouseholdInputs,
  type InputValidationError,
  type MortgageInput,
  type PersonInputs,
} from '../../engine'
import {
  editableNumber,
  editableMoney,
  editablePercent,
  parseMoneyDraft,
  parseNumericDraft,
  parsePercentDraft,
} from './numericDraft'

export interface PersonDraft {
  id: string
  dateOfBirth: string
  superBalance: string
  annualSalaryExcludingSuper: string
  annualBonus: string
  annualSalarySacrifice: string
  annualTaxDeductions: string
  employerSuperRate: string
  bonusQualifiesForSuper: boolean
  division293PaymentSource: 'cash' | 'super'
  realSalaryGrowth: string
}

export interface AssumptionsDraft {
  inflation: string
  nonSuperNominalReturnAfterTaxFees: string
  superAccumulationNominalReturnAfterTaxFees: string
  superRetirementNominalReturnAfterTaxFees: string
  targetAge: string
  targetEndingBalanceReal: string
  additionalWorkAfterFireMonths: string
}

export interface MortgageDraft {
  id: string
  name: string
  currentPrincipalBalance: string
  scheduledMonthlyRepaymentExcludingFees: string
  annualInterestRate: string
  annualFees: string
  minimumRingfencedOffsetBalance: string
  mortgageAtRetirement: MortgageInput['mortgageAtRetirement']
}

export interface HouseholdDraft {
  asOfDate: string
  relationshipStatus: HouseholdInputs['relationshipStatus']
  homeownership: HouseholdInputs['homeownership']
  people: PersonDraft[]
  nonSuperBalance: string
  assumptions: AssumptionsDraft
  mortgage: MortgageDraft | null
}

export type PreparedFireInputs =
  | { valid: true; inputs: FireInputs }
  | { valid: false; errors: InputValidationError[] }

export function householdDraftFromInputs(inputs: FireInputs): HouseholdDraft {
  return {
    asOfDate: inputs.asOfDate,
    relationshipStatus: inputs.household.relationshipStatus,
    homeownership: inputs.household.homeownership,
    people: inputs.people.map(personDraftFromInputs),
    nonSuperBalance: editableMoney(inputs.nonSuper.balance),
    assumptions: {
      inflation: editablePercent(inputs.assumptions.inflation),
      nonSuperNominalReturnAfterTaxFees: editablePercent(inputs.assumptions.nonSuperNominalReturnAfterTaxFees),
      superAccumulationNominalReturnAfterTaxFees: editablePercent(inputs.assumptions.superAccumulationNominalReturnAfterTaxFees),
      superRetirementNominalReturnAfterTaxFees: editablePercent(inputs.assumptions.superRetirementNominalReturnAfterTaxFees),
      targetAge: editableNumber(inputs.assumptions.targetAge),
      targetEndingBalanceReal: editableMoney(inputs.assumptions.targetEndingBalanceReal),
      additionalWorkAfterFireMonths: editableNumber(inputs.assumptions.additionalWorkAfterFireMonths),
    },
    mortgage: inputs.debts[0] === undefined
      ? null
      : mortgageDraftFromInput(inputs.debts[0]),
  }
}

function mortgageDraftFromInput(mortgage: MortgageInput): MortgageDraft {
  return {
    id: mortgage.id,
    name: mortgage.name,
    currentPrincipalBalance: editableMoney(mortgage.currentPrincipalBalance),
    scheduledMonthlyRepaymentExcludingFees: editableMoney(mortgage.scheduledMonthlyRepaymentExcludingFees),
    annualInterestRate: editablePercent(mortgage.annualInterestRate),
    annualFees: editableMoney(mortgage.annualFees),
    minimumRingfencedOffsetBalance: editableMoney(mortgage.minimumRingfencedOffsetBalance),
    mortgageAtRetirement: mortgage.mortgageAtRetirement,
  }
}

function personDraftFromInputs(person: PersonInputs): PersonDraft {
  return {
    id: person.id,
    dateOfBirth: person.dateOfBirth,
    superBalance: editableMoney(person.superBalance),
    annualSalaryExcludingSuper: editableMoney(person.annualSalaryExcludingSuper),
    annualBonus: editableMoney(person.annualBonus),
    annualSalarySacrifice: editableMoney(person.annualSalarySacrifice),
    annualTaxDeductions: editableMoney(person.annualTaxDeductions),
    employerSuperRate:
      person.employerSuperRate === undefined
        ? ''
        : editablePercent(person.employerSuperRate),
    bonusQualifiesForSuper: person.bonusQualifiesForSuper,
    division293PaymentSource: person.division293PaymentSource ?? 'cash',
    realSalaryGrowth:
      person.realSalaryGrowth === undefined
        ? ''
        : editablePercent(person.realSalaryGrowth),
  }
}

export function prepareFireInputs(
  baseInputs: FireInputs,
  draft: HouseholdDraft,
): PreparedFireInputs {
  if (draft.asOfDate.trim() === '') {
    return {
      valid: false,
      errors: [
        {
          code: 'INVALID_DATE',
          path: 'asOfDate',
          message: 'Enter an as-of date.',
        },
      ],
    }
  }

  const draftErrors: InputValidationError[] = []
  const requiredValue = (
    draftValue: string,
    path: string,
    kind: 'money' | 'percent' | 'number',
  ): number => {
    const parsed = kind === 'money'
      ? parseMoneyDraft(draftValue)
      : kind === 'percent'
        ? parsePercentDraft(draftValue)
        : parseNumericDraft(draftValue)
    if (parsed.valid) return kind === 'percent' ? parsed.value / 100 : parsed.value
    draftErrors.push({
      code: 'NON_FINITE_NUMBER',
      path,
      message: kind === 'percent' ? 'Enter a percentage.' : 'Enter a number.',
    })
    return Number.NaN
  }
  const nonSuperBalance = draft.nonSuperBalance.trim() === ''
    ? 0
    : requiredValue(draft.nonSuperBalance, 'nonSuper.balance', 'money')
  const assumptions = {
    inflation: requiredValue(draft.assumptions.inflation, 'assumptions.inflation', 'percent'),
    nonSuperNominalReturnAfterTaxFees: requiredValue(draft.assumptions.nonSuperNominalReturnAfterTaxFees, 'assumptions.nonSuperNominalReturnAfterTaxFees', 'percent'),
    superAccumulationNominalReturnAfterTaxFees: requiredValue(draft.assumptions.superAccumulationNominalReturnAfterTaxFees, 'assumptions.superAccumulationNominalReturnAfterTaxFees', 'percent'),
    superRetirementNominalReturnAfterTaxFees: requiredValue(draft.assumptions.superRetirementNominalReturnAfterTaxFees, 'assumptions.superRetirementNominalReturnAfterTaxFees', 'percent'),
    targetAge: requiredValue(draft.assumptions.targetAge, 'assumptions.targetAge', 'number'),
    targetEndingBalanceReal: requiredValue(draft.assumptions.targetEndingBalanceReal, 'assumptions.targetEndingBalanceReal', 'money'),
    additionalWorkAfterFireMonths: requiredValue(draft.assumptions.additionalWorkAfterFireMonths, 'assumptions.additionalWorkAfterFireMonths', 'number'),
  }
  const mortgage = draft.mortgage === null
    ? null
    : prepareMortgage(draft.mortgage, requiredValue)
  const activePeople = draft.people.slice(
    0,
    draft.relationshipStatus === 'single' ? 1 : 2,
  )
  const people = activePeople.map((person, index) =>
    preparePerson(person, index, draftErrors),
  )
  if (draftErrors.length > 0) return { valid: false, errors: draftErrors }

  const inputs: FireInputs = {
    ...baseInputs,
    asOfDate: draft.asOfDate,
    household: {
      relationshipStatus: draft.relationshipStatus,
      homeownership: draft.homeownership,
      assumeAgePensionResidenceEligible: true,
    },
    people,
    assumptions,
    nonSuper: { balance: nonSuperBalance },
    expenses: baseInputs.expenses.map((expense) => ({ ...expense })),
    debts: mortgage === null ? [] : [mortgage],
  }

  const validation = validateInputs(inputs)
  return validation.valid
    ? { valid: true, inputs }
    : { valid: false, errors: validation.errors }
}

function prepareMortgage(
  draft: MortgageDraft,
  requiredValue: (draftValue: string, path: string, kind: 'money' | 'percent' | 'number') => number,
): MortgageInput {
  const money = (field: keyof Pick<MortgageDraft, 'currentPrincipalBalance' | 'scheduledMonthlyRepaymentExcludingFees' | 'annualFees' | 'minimumRingfencedOffsetBalance'>, blankIsZero: boolean) => {
    const value = draft[field]
    if (blankIsZero && value.trim() === '') return 0
    return requiredValue(value, `debts[0].${field}`, 'money')
  }
  const annualInterestRate = requiredValue(
    draft.annualInterestRate,
    'debts[0].annualInterestRate',
    'percent',
  )
  return {
    id: draft.id,
    name: draft.name,
    type: 'mortgage',
    currentPrincipalBalance: money('currentPrincipalBalance', false),
    scheduledMonthlyRepaymentExcludingFees: money('scheduledMonthlyRepaymentExcludingFees', false),
    annualInterestRate,
    annualFees: money('annualFees', true),
    repaymentType: 'principalAndInterest',
    minimumRingfencedOffsetBalance: money('minimumRingfencedOffsetBalance', true),
    mortgageAtRetirement: draft.mortgageAtRetirement,
  }
}

function preparePerson(
  draft: PersonDraft,
  index: number,
  errors: InputValidationError[],
): PersonInputs {
  const prefix = `people[${index}]`
  const additiveMoney = (field: keyof PersonDraft): number => {
    if (String(draft[field]).trim() === '') return 0
    const parsed = parseMoneyDraft(String(draft[field]))
    if (parsed.valid) return parsed.value
    errors.push({
      code: 'NON_FINITE_NUMBER',
      path: `${prefix}.${field}`,
      message: 'Enter a number.',
    })
    return Number.NaN
  }
  const optionalPercent = (field: 'employerSuperRate' | 'realSalaryGrowth') => {
    if (draft[field].trim() === '') return undefined
    const parsed = parsePercentDraft(draft[field])
    if (parsed.valid) return parsed.value / 100
    errors.push({
      code: 'NON_FINITE_NUMBER',
      path: `${prefix}.${field}`,
      message: 'Enter a percentage or leave this blank.',
    })
    return undefined
  }

  return {
    id: draft.id,
    dateOfBirth: draft.dateOfBirth,
    superBalance: additiveMoney('superBalance'),
    annualSalaryExcludingSuper: additiveMoney('annualSalaryExcludingSuper'),
    annualBonus: additiveMoney('annualBonus'),
    annualSalarySacrifice: additiveMoney('annualSalarySacrifice'),
    annualTaxDeductions: additiveMoney('annualTaxDeductions'),
    employerSuperRate: optionalPercent('employerSuperRate'),
    bonusQualifiesForSuper: draft.bonusQualifiesForSuper,
    division293PaymentSource: draft.division293PaymentSource,
    realSalaryGrowth: optionalPercent('realSalaryGrowth') ?? 0,
  }
}
