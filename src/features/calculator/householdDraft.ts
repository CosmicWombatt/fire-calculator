import {
  validateInputs,
  type FireInputs,
  type ExpenseItem,
  type HouseholdInputs,
  type InputValidationError,
  type MortgageInput,
  type PersonInputs,
  getMaxSuperContributionThisYear,
  getMaximumModelledExtraContribution,
} from '../../engine'
import { exampleInputs } from './exampleInputs'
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
  bonusQualifiesForSuper: boolean
  extraContributionMode: 'amount' | 'maxSuper'
  annualSalarySacrifice: string
  annualTaxDeductions: string
  employerSuperRate: string
  realSalaryGrowth: string
}

export interface AssumptionsDraft {
  inflation: string
  nonSuperNominalReturnAfterFeesBeforeTax: string
  superNominalReturnAfterFeesBeforeTax: string
  incomeReturnShare: string
  frankingCreditRate: string
  targetAge: string
  targetEndingBalanceReal: string
  additionalWorkAfterFireMonths: string
  retirementCashReserveMonths: string
}

export interface MortgageDraft {
  id: string
  name: string
  currentPrincipalBalance: string
  scheduledMonthlyRepaymentExcludingFees: string
  annualInterestRate: string
  annualFees: string
  currentOffsetBalance: string
  minimumRingfencedOffsetBalance: string
  prioritiseOffsetDuringAccumulation: boolean
  debtRecyclingEnabled: boolean
  currentDeductibleDebt: string
  currentDebtRecycledInvestmentsBalance: string
  debtRecyclingOwner: 'primary' | 'partner' | 'joint'
  mortgageAtRetirement: MortgageInput['mortgageAtRetirement']
}

export interface ExpenseDraft {
  id: string
  name: string
  category: string
  amount: string
  frequency: ExpenseFrequency
  inflationMultiplier: string
  retirementMultiplier: string
  inflationBehaviour: 'inflation' | 'fixed' | 'custom'
  customInflationPercent: string
  retirementPercent: string
  startDate: string
  endDate: string
}

export type ExpenseFrequency = 'weekly' | 'fortnightly' | 'monthly' | 'annual'

type InvestmentOwner = MortgageDraft['debtRecyclingOwner']

const expenseFrequencyMultipliers: Record<ExpenseFrequency, number> = {
  weekly: 52,
  fortnightly: 26,
  monthly: 12,
  annual: 1,
}

export function annualiseExpenseAmount(
  amountDraft: string,
  frequency: ExpenseFrequency,
): number | null {
  if (amountDraft.trim() === '') return 0
  const parsed = parseMoneyDraft(amountDraft)
  return parsed.valid
    ? parsed.value * expenseFrequencyMultipliers[frequency]
    : null
}

export interface HouseholdDraft {
  asOfDate: string
  relationshipStatus: HouseholdInputs['relationshipStatus']
  yourHome: 'renting' | 'ownWithMortgage' | 'ownOutright'
  people: PersonDraft[]
  nonSuperBalance: string
  currentUnrealisedCapitalGain: string
  nonSuperOwnershipShareForPrimaryPerson: string
  nonSuperFutureAdditionsOwner: InvestmentOwner
  expenses: ExpenseDraft[]
  assumptions: AssumptionsDraft
  mortgage: MortgageDraft | null
  extraSuperContributionsEnabled: boolean
  additionalWorkEnabled: boolean
  division293PaymentSource: 'cash' | 'super'
}

export type PreparedFireInputs =
  | { valid: true; inputs: FireInputs }
  | { valid: false; errors: InputValidationError[] }

export function yourHomeFromHomeownership(
  homeownership: HouseholdInputs['homeownership'],
  hasMortgage: boolean,
): HouseholdDraft['yourHome'] {
  if (homeownership === 'nonHomeowner') return 'renting'
  return hasMortgage ? 'ownWithMortgage' : 'ownOutright'
}

export function withYourHome(
  draft: HouseholdDraft,
  yourHome: HouseholdDraft['yourHome'],
): HouseholdDraft {
  if (yourHome !== 'ownWithMortgage' || draft.mortgage !== null) {
    return { ...draft, yourHome }
  }
  const { id, name, mortgageAtRetirement } = exampleInputs.debts[0]!
  return {
    ...draft,
    yourHome,
    mortgage: {
      id,
      name,
      currentPrincipalBalance: '',
      scheduledMonthlyRepaymentExcludingFees: '',
      annualInterestRate: '',
      annualFees: '',
      currentOffsetBalance: '',
      minimumRingfencedOffsetBalance: '',
      prioritiseOffsetDuringAccumulation: false,
      debtRecyclingEnabled: false,
      currentDeductibleDebt: '',
      currentDebtRecycledInvestmentsBalance: '',
      debtRecyclingOwner: 'primary',
      mortgageAtRetirement,
    },
  }
}

function futureAdditionsOwnerFromInputs(inputs: FireInputs): InvestmentOwner {
  const [primary, partner] = inputs.people
  if (inputs.household.relationshipStatus === 'single' || !primary || !partner) return 'joint'
  const shares = inputs.nonSuper.futureAdditionsOwnershipShareByPerson
  if (shares[primary.id] === 1 && shares[partner.id] === 0) return 'primary'
  if (shares[primary.id] === 0 && shares[partner.id] === 1) return 'partner'
  return 'joint'
}

export function householdDraftFromInputs(inputs: FireInputs): HouseholdDraft {
  return {
    asOfDate: inputs.asOfDate,
    relationshipStatus: inputs.household.relationshipStatus,
    yourHome: yourHomeFromHomeownership(inputs.household.homeownership, inputs.debts.length > 0),
    people: inputs.people.map(personDraftFromInputs),
    nonSuperBalance: editableMoney(inputs.nonSuper.balance),
    currentUnrealisedCapitalGain:
      inputs.nonSuper.currentUnrealisedCapitalGain === undefined
        ? ''
        : editableMoney(inputs.nonSuper.currentUnrealisedCapitalGain),
    nonSuperOwnershipShareForPrimaryPerson: editablePercent(
      inputs.nonSuper.ownershipShareByPerson[inputs.people[0]!.id] ?? 1,
    ),
    nonSuperFutureAdditionsOwner: futureAdditionsOwnerFromInputs(inputs),
    expenses: inputs.expenses.map(expenseDraftFromInput),
    assumptions: {
      inflation: editablePercent(inputs.assumptions.inflation),
      nonSuperNominalReturnAfterFeesBeforeTax: editablePercent(inputs.assumptions.nonSuperNominalReturnAfterFeesBeforeTax),
      superNominalReturnAfterFeesBeforeTax: editablePercent(inputs.assumptions.superNominalReturnAfterFeesBeforeTax),
      incomeReturnShare: editablePercent(inputs.assumptions.incomeReturnShare),
      frankingCreditRate: editablePercent(inputs.assumptions.frankingCreditRate),
      targetAge: editableNumber(inputs.assumptions.targetAge),
      targetEndingBalanceReal: editableMoney(inputs.assumptions.targetEndingBalanceReal),
      additionalWorkAfterFireMonths: editableNumber(inputs.assumptions.additionalWorkAfterFireMonths),
      retirementCashReserveMonths: editableNumber(inputs.assumptions.retirementCashReserveMonths ?? 0),
    },
    mortgage: inputs.debts[0] === undefined
      ? null
      : mortgageDraftFromInput(inputs.debts[0], inputs.people.map(({ id }) => id)),
    extraSuperContributionsEnabled: inputs.people.some(
      ({ annualSalarySacrifice, extraContributionMode }) =>
        extraContributionMode === 'max_super' || annualSalarySacrifice > 0,
    ),
    additionalWorkEnabled:
      inputs.assumptions.additionalWorkAfterFireMonths > 0,
    division293PaymentSource: sharedDivision293PaymentSource(inputs.people),
  }
}

function expenseDraftFromInput(expense: ExpenseItem): ExpenseDraft {
  const inflationMultiplier = expense.inflationMultiplier ?? 1
  const retirementMultiplier = expense.retirementMultiplier ?? 1
  return {
    id: expense.id,
    name: expense.name,
    category: expense.category ?? '',
    amount: editableMoney(expense.annualAmount),
    frequency: 'annual',
    inflationMultiplier: editableNumber(inflationMultiplier),
    retirementMultiplier: editableNumber(retirementMultiplier),
    inflationBehaviour: inflationMultiplier === 1
      ? 'inflation'
      : inflationMultiplier === 0
        ? 'fixed'
        : 'custom',
    customInflationPercent: editablePercent(inflationMultiplier),
    retirementPercent: editablePercent(retirementMultiplier),
    startDate: expense.startDate ?? '',
    endDate: expense.endDate ?? '',
  }
}

export function createExpenseDraft(id: string): ExpenseDraft {
  return {
    id,
    name: '',
    category: '',
    amount: '',
    frequency: 'annual',
    inflationMultiplier: '',
    retirementMultiplier: '',
    inflationBehaviour: 'inflation',
    customInflationPercent: '100',
    retirementPercent: '100',
    startDate: '',
    endDate: '',
  }
}

export function nextExpenseId(expenses: readonly ExpenseDraft[]): string {
  const ids = new Set(expenses.map(({ id }) => id))
  let sequence = expenses.length + 1
  while (ids.has(`expense-${sequence}`)) sequence += 1
  return `expense-${sequence}`
}

function mortgageDraftFromInput(
  mortgage: MortgageInput,
  people: readonly string[],
): MortgageDraft {
  const primaryShare = mortgage.debtRecycling
    ?.ownershipShareByPerson[people[0] ?? ''] ?? 1
  const partnerShare = mortgage.debtRecycling
    ?.ownershipShareByPerson[people[1] ?? ''] ?? 0
  return {
    id: mortgage.id,
    name: mortgage.name,
    currentPrincipalBalance: editableMoney(mortgage.currentPrincipalBalance),
    scheduledMonthlyRepaymentExcludingFees: editableMoney(mortgage.scheduledMonthlyRepaymentExcludingFees),
    annualInterestRate: editablePercent(mortgage.annualInterestRate),
    annualFees: editableMoney(mortgage.annualFees),
    currentOffsetBalance: editableMoney(mortgage.currentOffsetBalance ?? mortgage.minimumRingfencedOffsetBalance),
    minimumRingfencedOffsetBalance: editableMoney(mortgage.minimumRingfencedOffsetBalance),
    prioritiseOffsetDuringAccumulation:
      mortgage.prioritiseOffsetDuringAccumulation === true,
    debtRecyclingEnabled: mortgage.debtRecycling?.enabled === true,
    currentDeductibleDebt: mortgage.debtRecycling === undefined
      ? ''
      : editableMoney(mortgage.debtRecycling.currentDeductibleDebt),
    currentDebtRecycledInvestmentsBalance:
      mortgage.debtRecycling === undefined
        ? ''
        : editableMoney(
            mortgage.debtRecycling.currentDebtRecycledInvestmentsBalance,
          ),
    debtRecyclingOwner: primaryShare === 0.5 && partnerShare === 0.5
      ? 'joint'
      : partnerShare === 1
        ? 'partner'
        : 'primary',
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
    bonusQualifiesForSuper: person.bonusQualifiesForSuper,
    extraContributionMode: person.extraContributionMode === 'max_super' ? 'maxSuper' : 'amount',
    annualSalarySacrifice: editableMoney(person.annualSalarySacrifice),
    annualTaxDeductions: editableMoney(person.annualTaxDeductions),
    employerSuperRate:
      person.employerSuperRate === undefined
        ? ''
        : editablePercent(person.employerSuperRate),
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
  const currentUnrealisedCapitalGain =
    draft.currentUnrealisedCapitalGain.trim() === ''
      ? 0
      : requiredValue(
          draft.currentUnrealisedCapitalGain,
          'nonSuper.currentUnrealisedCapitalGain',
          'money',
        )
  const primaryOwnershipShare = draft.relationshipStatus === 'single'
    ? 1
    : requiredValue(
        draft.nonSuperOwnershipShareForPrimaryPerson,
        'nonSuperOwnershipShareForPrimaryPerson',
        'percent',
      )
  if (
    draft.relationshipStatus === 'couple' &&
    Number.isFinite(primaryOwnershipShare) &&
    (primaryOwnershipShare < 0 || primaryOwnershipShare > 1)
  ) {
    draftErrors.push({
      code: 'INVALID_NON_SUPER_OWNERSHIP',
      path: 'nonSuperOwnershipShareForPrimaryPerson',
      message: 'Enter a percentage from 0% to 100%.',
    })
  }
  const assumptions = {
    inflation: requiredValue(draft.assumptions.inflation, 'assumptions.inflation', 'percent'),
    nonSuperNominalReturnAfterFeesBeforeTax: requiredValue(draft.assumptions.nonSuperNominalReturnAfterFeesBeforeTax, 'assumptions.nonSuperNominalReturnAfterFeesBeforeTax', 'percent'),
    superNominalReturnAfterFeesBeforeTax: requiredValue(draft.assumptions.superNominalReturnAfterFeesBeforeTax, 'assumptions.superNominalReturnAfterFeesBeforeTax', 'percent'),
    incomeReturnShare: requiredValue(draft.assumptions.incomeReturnShare, 'assumptions.incomeReturnShare', 'percent'),
    frankingCreditRate: requiredValue(draft.assumptions.frankingCreditRate, 'assumptions.frankingCreditRate', 'percent'),
    targetAge: requiredValue(draft.assumptions.targetAge, 'assumptions.targetAge', 'number'),
    targetEndingBalanceReal: requiredValue(draft.assumptions.targetEndingBalanceReal, 'assumptions.targetEndingBalanceReal', 'money'),
    additionalWorkAfterFireMonths: draft.additionalWorkEnabled
      ? requiredValue(draft.assumptions.additionalWorkAfterFireMonths, 'assumptions.additionalWorkAfterFireMonths', 'number')
      : 0,
    retirementCashReserveMonths: requiredValue(
      draft.assumptions.retirementCashReserveMonths,
      'assumptions.retirementCashReserveMonths',
      'number',
    ),
  }
  if (
    Number.isFinite(assumptions.retirementCashReserveMonths) &&
    (!Number.isInteger(assumptions.retirementCashReserveMonths) ||
      assumptions.retirementCashReserveMonths < 0)
  ) {
    draftErrors.push({
      code: 'INVALID_RETIREMENT_CASH_RESERVE_MONTHS',
      path: 'assumptions.retirementCashReserveMonths',
      message: 'Enter a whole number of months, from 0 upwards.',
    })
  }
  const expenses = draft.expenses.map((expense, index) =>
    prepareExpense(expense, index, draftErrors),
  )
  const activePeople = draft.people.slice(
    0,
    draft.relationshipStatus === 'single' ? 1 : 2,
  )
  const mortgage = draft.yourHome === 'ownWithMortgage' && draft.mortgage !== null
    ? prepareMortgage(draft.mortgage, activePeople, requiredValue)
    : null
  const people = activePeople.map((person, index) =>
    preparePerson(
      person,
      index,
      draftErrors,
      draft.extraSuperContributionsEnabled,
      draft.division293PaymentSource,
    ),
  )
  if (
    draft.extraSuperContributionsEnabled &&
    Number.isFinite(assumptions.inflation)
  ) {
    people.forEach((person, index) => {
      if (person.extraContributionMode !== 'amount' || !Number.isFinite(person.annualSalarySacrifice)) return
      try {
        const maximum = getMaximumModelledExtraContribution({
          asOfDate: draft.asOfDate,
          inflation: assumptions.inflation,
          person,
        })
        if (person.annualSalarySacrifice > maximum) {
          draftErrors.push({
            code: 'CONCESSIONAL_CONTRIBUTION_EXCEEDS_MODELLED_MAXIMUM',
            path: `people[${index}].annualSalarySacrifice`,
            message: `Enter up to ${formatContributionMaximum(maximum)} per year. Carry-forward concessional cap amounts are not included.`,
          })
        }
      } catch {
        // Existing date/rule validation reports unsupported dates separately.
      }
    })
  }
  if (draftErrors.length > 0) return { valid: false, errors: draftErrors }

  const inputs: FireInputs = {
    ...baseInputs,
    asOfDate: draft.asOfDate,
    household: {
      relationshipStatus: draft.relationshipStatus,
      homeownership: draft.yourHome === 'renting' ? 'nonHomeowner' : 'homeowner',
      assumeAgePensionResidenceEligible: true,
    },
    people,
    assumptions,
    nonSuper: {
      balance: nonSuperBalance,
      currentUnrealisedCapitalGain,
      ownershipShareByPerson: Object.fromEntries(
        people.map((person) => [
          person.id,
          people.length === 1
            ? 1
            : person.id === people[0]!.id
              ? primaryOwnershipShare
              : 1 - primaryOwnershipShare,
        ]),
      ),
      futureAdditionsOwnershipShareByPerson: ownershipSharesForChoice(
        draft.nonSuperFutureAdditionsOwner,
        people[0]?.id,
        people[1]?.id,
      ),
    },
    expenses,
    debts: mortgage === null ? [] : [mortgage],
  }

  const validation = validateInputs(inputs)
  return validation.valid
    ? { valid: true, inputs }
    : { valid: false, errors: validation.errors }
}

function prepareExpense(
  draft: ExpenseDraft,
  index: number,
  errors: InputValidationError[],
): ExpenseItem {
  const prefix = `expenses[${index}]`
  const annualAmount = annualiseExpenseAmount(draft.amount, draft.frequency)
  if (annualAmount === null) {
    errors.push({
      code: 'NON_FINITE_NUMBER',
      path: `${prefix}.annualAmount`,
      message: 'Enter an amount.',
    })
  }
  const customInflation = parsePercentDraft(draft.customInflationPercent)
  const retirementPercent = parsePercentDraft(draft.retirementPercent)
  if (draft.inflationBehaviour === 'custom' && !customInflation.valid) {
    errors.push({
      code: 'NON_FINITE_NUMBER',
      path: `${prefix}.inflationMultiplier`,
      message: 'Enter a percentage.',
    })
  }
  if (!retirementPercent.valid) {
    errors.push({
      code: 'NON_FINITE_NUMBER',
      path: `${prefix}.retirementMultiplier`,
      message: 'Enter a percentage.',
    })
  }
  const inflationMultiplier = draft.inflationBehaviour === 'inflation'
    ? 1
    : draft.inflationBehaviour === 'fixed'
      ? 0
      : customInflation.valid
        ? customInflation.value / 100
        : Number.NaN
  const retirementMultiplier = retirementPercent.valid
    ? retirementPercent.value / 100
    : Number.NaN
  return {
    id: draft.id,
    name: draft.name,
    ...(draft.category.trim() === '' ? {} : { category: draft.category }),
    annualAmount: annualAmount ?? Number.NaN,
    inflationMultiplier,
    retirementMultiplier,
    ...(draft.startDate.trim() === '' ? {} : { startDate: draft.startDate }),
    ...(draft.endDate.trim() === '' ? {} : { endDate: draft.endDate }),
  }
}

function ownershipSharesForChoice(
  owner: InvestmentOwner,
  primaryId: string | undefined,
  partnerId: string | undefined,
): Record<string, number> {
  if (primaryId === undefined) return {}
  if (partnerId === undefined) return { [primaryId]: 1 }
  if (owner === 'joint') return { [primaryId]: 0.5, [partnerId]: 0.5 }
  if (owner === 'partner') return { [primaryId]: 0, [partnerId]: 1 }
  return { [primaryId]: 1, [partnerId]: 0 }
}

function prepareMortgage(
  draft: MortgageDraft,
  activePeople: readonly PersonDraft[],
  requiredValue: (draftValue: string, path: string, kind: 'money' | 'percent' | 'number') => number,
): MortgageInput {
  const money = (
    field: keyof Pick<MortgageDraft, 'currentPrincipalBalance' | 'scheduledMonthlyRepaymentExcludingFees' | 'annualFees' | 'currentOffsetBalance' | 'minimumRingfencedOffsetBalance' | 'currentDeductibleDebt' | 'currentDebtRecycledInvestmentsBalance'>,
    blankIsZero: boolean,
    path = `debts[0].${field}`,
  ) => {
    const value = draft[field]
    if (blankIsZero && value.trim() === '') return 0
    return requiredValue(value, path, 'money')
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
    currentOffsetBalance: money('currentOffsetBalance', true),
    minimumRingfencedOffsetBalance: money('minimumRingfencedOffsetBalance', true),
    prioritiseOffsetDuringAccumulation:
      draft.prioritiseOffsetDuringAccumulation,
    mortgageAtRetirement: draft.mortgageAtRetirement,
    debtRecycling: {
      enabled: draft.debtRecyclingEnabled,
      currentDeductibleDebt: draft.debtRecyclingEnabled
        ? money('currentDeductibleDebt', true, 'debts[0].debtRecycling.currentDeductibleDebt')
        : 0,
      currentDebtRecycledInvestmentsBalance: draft.debtRecyclingEnabled
        ? money('currentDebtRecycledInvestmentsBalance', true, 'debts[0].debtRecycling.currentDebtRecycledInvestmentsBalance')
        : 0,
      ownershipShareByPerson: ownershipSharesForChoice(
        draft.debtRecyclingOwner,
        activePeople[0]?.id ?? 'you',
        activePeople[1]?.id,
      ),
    },
  }
}

function preparePerson(
  draft: PersonDraft,
  index: number,
  errors: InputValidationError[],
  extraSuperContributionsEnabled: boolean,
  division293PaymentSource: 'cash' | 'super',
): PersonInputs {
  const prefix = `people[${index}]`
  const maxSuper = extraSuperContributionsEnabled && draft.extraContributionMode === 'maxSuper'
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
    extraContributionMode: maxSuper ? 'max_super' : 'amount',
    annualSalarySacrifice: extraSuperContributionsEnabled && !maxSuper
      ? additiveMoney('annualSalarySacrifice')
      : 0,
    annualTaxDeductions: additiveMoney('annualTaxDeductions'),
    employerSuperRate: optionalPercent('employerSuperRate'),
    bonusQualifiesForSuper: draft.bonusQualifiesForSuper,
    division293PaymentSource,
    realSalaryGrowth: optionalPercent('realSalaryGrowth') ?? 0,
  }
}

function sharedDivision293PaymentSource(
  people: readonly PersonInputs[],
): 'cash' | 'super' {
  if (people.length === 1) return people[0]?.division293PaymentSource ?? 'cash'
  return people.length > 1 && people.every(
    ({ division293PaymentSource }) => division293PaymentSource === 'super',
  )
    ? 'super'
    : 'cash'
}

export function maximumModelledExtraContributionForDraftPerson(
  draft: HouseholdDraft,
  personIndex: number,
): number | null {
  return contributionEstimateForDraftPerson(draft, personIndex, getMaximumModelledExtraContribution)
}

export function maxSuperContributionThisYearForDraftPerson(
  draft: HouseholdDraft,
  personIndex: number,
): number | null {
  return contributionEstimateForDraftPerson(draft, personIndex, getMaxSuperContributionThisYear)
}

function contributionEstimateForDraftPerson(
  draft: HouseholdDraft,
  personIndex: number,
  estimate: typeof getMaximumModelledExtraContribution,
): number | null {
  const person = draft.people[personIndex]
  if (person === undefined || draft.asOfDate.trim() === '') return null
  const salary = parseMoneyDraft(person.annualSalaryExcludingSuper)
  const bonus = parseMoneyDraft(person.annualBonus)
  const inflation = parsePercentDraft(draft.assumptions.inflation)
  const employerRate = person.employerSuperRate.trim() === ''
    ? null
    : parsePercentDraft(person.employerSuperRate)
  if (
    !salary.valid ||
    !bonus.valid ||
    !inflation.valid ||
    (employerRate !== null && !employerRate.valid)
  ) return null
  try {
    return estimate({
      asOfDate: draft.asOfDate,
      inflation: inflation.value / 100,
      person: {
        annualSalaryExcludingSuper: salary.value,
        annualBonus: bonus.value,
        annualSalarySacrifice: 0,
        ...(employerRate === null ? {} : { employerSuperRate: employerRate.value / 100 }),
        bonusQualifiesForSuper: person.bonusQualifiesForSuper,
      },
    })
  } catch {
    return null
  }
}

/** The maximum rounded down to whole cents, as a draft string, so it never exceeds the limit. */
export function contributionDraftAtMaximum(maximum: number): string {
  // Round first (0.29 * 100 is 28.999...), then step down if that overshoots.
  let cents = Math.round(maximum * 100)
  if (cents / 100 > maximum) cents -= 1
  return editableMoney(cents / 100)
}

export function formatContributionMaximum(value: number): string {
  return formatWholeDollars(Math.floor(value))
}

function formatWholeDollars(value: number): string {
  return new Intl.NumberFormat('en-AU', {
    style: 'currency',
    currency: 'AUD',
    maximumFractionDigits: 0,
  }).format(value)
}
