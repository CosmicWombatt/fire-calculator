import type { HouseholdDraft } from './householdDraft'

export const CALCULATOR_STORAGE_KEY = 'fire-calculator:scenario'
interface PersistedCalculatorStateV2 { version: 2; draft: Omit<HouseholdDraft, 'asOfDate'> }

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const isStringRecord = (value: unknown, keys: readonly string[]) => isRecord(value) && keys.every((key) => typeof value[key] === 'string')

export function isPersistedDraft(value: unknown): value is Omit<HouseholdDraft, 'asOfDate'> {
  if (!isRecord(value) || !['single', 'couple'].includes(String(value.relationshipStatus)) || !['homeowner', 'nonHomeowner'].includes(String(value.homeownership)) || typeof value.nonSuperBalance !== 'string') return false
  if (!Array.isArray(value.people) || !value.people.every((person) => isStringRecord(person, ['id', 'dateOfBirth', 'superBalance', 'annualSalaryExcludingSuper', 'annualBonus', 'annualSalarySacrifice', 'annualTaxDeductions', 'employerSuperRate', 'realSalaryGrowth']) && typeof person.bonusQualifiesForSuper === 'boolean' && ['cash', 'super'].includes(String(person.division293PaymentSource)))) return false
  if (!Array.isArray(value.expenses) || !value.expenses.every((expense) => isStringRecord(expense, ['id', 'name', 'category', 'amount', 'inflationMultiplier', 'retirementMultiplier', 'startDate', 'endDate']) && ['weekly', 'fortnightly', 'monthly', 'annual'].includes(String(expense.frequency)))) return false
  if (!isStringRecord(value.assumptions, ['inflation', 'nonSuperNominalReturnAfterTaxFees', 'superAccumulationNominalReturnAfterTaxFees', 'superRetirementNominalReturnAfterTaxFees', 'targetAge', 'targetEndingBalanceReal', 'additionalWorkAfterFireMonths'])) return false
  const mortgage = value.mortgage
  if (mortgage === null) return true
  return isRecord(mortgage) && isStringRecord(mortgage, ['id', 'name', 'currentPrincipalBalance', 'scheduledMonthlyRepaymentExcludingFees', 'annualInterestRate', 'annualFees', 'currentOffsetBalance', 'minimumRingfencedOffsetBalance']) && ['continue_repayments', 'pay_off'].includes(String(mortgage.mortgageAtRetirement))
}

function migrateV1Draft(value: unknown): Omit<HouseholdDraft, 'asOfDate'> | null {
  if (!isRecord(value)) return null
  const mortgage = value.mortgage
  const assumptions = value.assumptions
  if (!isRecord(assumptions)) return null
  const migratedAssumptions = {
    inflation: assumptions.inflation,
    nonSuperNominalReturnAfterTaxFees: assumptions.nonSuperNominalReturnAfterTaxFees,
    superAccumulationNominalReturnAfterTaxFees: assumptions.superAccumulationNominalReturnAfterTaxFees,
    superRetirementNominalReturnAfterTaxFees: assumptions.superRetirementNominalReturnAfterTaxFees,
    targetAge: assumptions.targetAge,
    targetEndingBalanceReal: assumptions.targetEndingBalanceReal,
    additionalWorkAfterFireMonths: assumptions.additionalWorkAfterFireMonths,
  }
  const migrated = {
    ...value,
    assumptions: migratedAssumptions,
    mortgage: mortgage === null || !isRecord(mortgage)
      ? mortgage
      : { ...mortgage, currentOffsetBalance: mortgage.minimumRingfencedOffsetBalance },
  }
  return isPersistedDraft(migrated) ? migrated : null
}

export function serializeCalculatorDraft(draft: HouseholdDraft): string {
  const { asOfDate: _sessionDate, ...persistedDraft } = draft
  return JSON.stringify({ version: 2, draft: persistedDraft } satisfies PersistedCalculatorStateV2)
}

export function hydrateCalculatorDraft(serialized: string | null, defaults: HouseholdDraft): HouseholdDraft {
  if (serialized === null) return defaults
  try {
    const parsed: unknown = JSON.parse(serialized)
    if (!isRecord(parsed)) return defaults
    const draft = parsed.version === 2 && isPersistedDraft(parsed.draft)
      ? parsed.draft
      : parsed.version === 1
        ? migrateV1Draft(parsed.draft)
        : null
    return draft === null ? defaults : { ...draft, asOfDate: defaults.asOfDate }
  } catch { return defaults }
}

export function loadCalculatorDraft(defaults: HouseholdDraft): HouseholdDraft {
  if (typeof localStorage === 'undefined') return defaults
  return hydrateCalculatorDraft(localStorage.getItem(CALCULATOR_STORAGE_KEY), defaults)
}

export function saveCalculatorDraft(draft: HouseholdDraft): void {
  localStorage.setItem(CALCULATOR_STORAGE_KEY, serializeCalculatorDraft(draft))
}

export function clearCalculatorDraft(): void { localStorage.removeItem(CALCULATOR_STORAGE_KEY) }
