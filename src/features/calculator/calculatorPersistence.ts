import type { HouseholdDraft } from './householdDraft'

export const CALCULATOR_STORAGE_KEY = 'fire-calculator:scenario'
interface PersistedCalculatorStateV6 { version: 6; draft: Omit<HouseholdDraft, 'asOfDate'> }

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const isStringRecord = (value: unknown, keys: readonly string[]) => isRecord(value) && keys.every((key) => typeof value[key] === 'string')

function isPersistedDraftShape(value: unknown, requireStrategyState: boolean, requirePersonSource: boolean, requireLegacyBonusChoice: boolean): boolean {
  if (!isRecord(value) || !['single', 'couple'].includes(String(value.relationshipStatus)) || !['homeowner', 'nonHomeowner'].includes(String(value.homeownership)) || typeof value.nonSuperBalance !== 'string') return false
  if (requireStrategyState && (typeof value.extraSuperContributionsEnabled !== 'boolean' || typeof value.additionalWorkEnabled !== 'boolean')) return false
  if (!Array.isArray(value.people) || !value.people.every((person) => isStringRecord(person, ['id', 'dateOfBirth', 'superBalance', 'annualSalaryExcludingSuper', 'annualBonus', 'annualSalarySacrifice', 'annualTaxDeductions', 'employerSuperRate', 'realSalaryGrowth']) && (!requireLegacyBonusChoice || typeof person.bonusQualifiesForSuper === 'boolean') && (!requirePersonSource || ['cash', 'super'].includes(String(person.division293PaymentSource))))) return false
  if (!Array.isArray(value.expenses) || !value.expenses.every((expense) => isStringRecord(expense, ['id', 'name', 'category', 'amount', 'inflationMultiplier', 'retirementMultiplier', 'startDate', 'endDate']) && ['weekly', 'fortnightly', 'monthly', 'annual'].includes(String(expense.frequency)))) return false
  if (requireStrategyState && !value.expenses.every((expense) => isStringRecord(expense, ['customInflationPercent', 'retirementPercent']) && ['inflation', 'fixed', 'custom'].includes(String(expense.inflationBehaviour)))) return false
  if (!isStringRecord(value.assumptions, ['inflation', 'nonSuperNominalReturnAfterTaxFees', 'superAccumulationNominalReturnAfterTaxFees', 'superRetirementNominalReturnAfterTaxFees', 'targetAge', 'targetEndingBalanceReal', 'additionalWorkAfterFireMonths'])) return false
  const mortgage = value.mortgage
  if (mortgage === null) return true
  return isRecord(mortgage) && isStringRecord(mortgage, ['id', 'name', 'currentPrincipalBalance', 'scheduledMonthlyRepaymentExcludingFees', 'annualInterestRate', 'annualFees', 'currentOffsetBalance', 'minimumRingfencedOffsetBalance']) && ['continue_repayments', 'pay_off'].includes(String(mortgage.mortgageAtRetirement))
}

export function isPersistedDraft(value: unknown): value is Omit<HouseholdDraft, 'asOfDate'> {
  return isPersistedDraftShape(value, true, false, true) && isRecord(value) &&
    ['cash', 'super'].includes(String(value.division293PaymentSource)) &&
    (value.people as Array<Record<string, unknown>>).every(
      (person) => !('division293PaymentSource' in person),
    )
}

function migrateV5Draft(value: unknown): Omit<HouseholdDraft, 'asOfDate'> | null {
  if (!isPersistedDraftShape(value, true, false, false) || !isRecord(value)) return null
  const people = (value.people as Array<Record<string, unknown>>).map((person) => ({
    ...person,
    bonusQualifiesForSuper: true,
  }))
  const migrated = { ...value, people }
  return isPersistedDraft(migrated) ? migrated : null
}

function migrateV4Draft(value: unknown): Omit<HouseholdDraft, 'asOfDate'> | null {
  if (!isPersistedDraftShape(value, true, false, true) || !isRecord(value)) return null
  return isPersistedDraft(value) ? value : null
}

function migrateV3Draft(value: unknown): Omit<HouseholdDraft, 'asOfDate'> | null {
  if (!isPersistedDraftShape(value, true, false, false) || !isRecord(value)) return null
  const legacyPeople = value.people as Array<Record<string, unknown>>
  const activePeople = legacyPeople.slice(0, value.relationshipStatus === 'single' ? 1 : 2)
  const division293PaymentSource = activePeople.length > 0 && activePeople.every(
    ({ division293PaymentSource: source }) => source === 'super',
  ) ? 'super' : 'cash'
  const people = legacyPeople.map(({ division293PaymentSource: _source, ...person }) => person)
  const migrated = { ...value, people, division293PaymentSource }
  return migrateV5Draft(migrated)
}

function migrateV2Draft(value: unknown): Omit<HouseholdDraft, 'asOfDate'> | null {
  if (!isPersistedDraftShape(value, false, false, false) || !isRecord(value)) return null
  const people = value.people as Array<Record<string, unknown>>
  const assumptions = value.assumptions as Record<string, unknown>
  const migrated = {
    ...value,
    expenses: (value.expenses as Array<Record<string, unknown>>).map((expense) => {
      const inflationMultiplier = Number(expense.inflationMultiplier || 1)
      const retirementMultiplier = Number(expense.retirementMultiplier || 1)
      return {
        ...expense,
        inflationBehaviour: inflationMultiplier === 1
          ? 'inflation'
          : inflationMultiplier === 0
            ? 'fixed'
            : 'custom',
        customInflationPercent: String(inflationMultiplier * 100),
        retirementPercent: String(retirementMultiplier * 100),
      }
    }),
    extraSuperContributionsEnabled: people.some(
      ({ annualSalarySacrifice }) => Number(annualSalarySacrifice) > 0,
    ),
    additionalWorkEnabled:
      Number(assumptions.additionalWorkAfterFireMonths) > 0,
  }
  return migrateV3Draft(migrated)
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
  return migrateV2Draft(migrated)
}

export function serializeCalculatorDraft(draft: HouseholdDraft): string {
  const { asOfDate: _sessionDate, ...persistedDraft } = draft
  return JSON.stringify({ version: 6, draft: persistedDraft } satisfies PersistedCalculatorStateV6)
}

export function hydrateCalculatorDraft(serialized: string | null, defaults: HouseholdDraft): HouseholdDraft {
  if (serialized === null) return defaults
  try {
    const parsed: unknown = JSON.parse(serialized)
    if (!isRecord(parsed)) return defaults
    const draft = parsed.version === 6 && isPersistedDraft(parsed.draft)
      ? parsed.draft
      : parsed.version === 5
        ? migrateV5Draft(parsed.draft)
      : parsed.version === 4
        ? migrateV4Draft(parsed.draft)
      : parsed.version === 3
        ? migrateV3Draft(parsed.draft)
      : parsed.version === 2
        ? migrateV2Draft(parsed.draft)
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

export function hasSavedCalculatorDraft(): boolean {
  return typeof localStorage !== 'undefined' && localStorage.getItem(CALCULATOR_STORAGE_KEY) !== null
}

export function saveCalculatorDraft(draft: HouseholdDraft): void {
  localStorage.setItem(CALCULATOR_STORAGE_KEY, serializeCalculatorDraft(draft))
}

export function clearCalculatorDraft(): void { localStorage.removeItem(CALCULATOR_STORAGE_KEY) }
