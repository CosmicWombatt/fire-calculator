import type { HouseholdDraft } from './householdDraft'

export const CALCULATOR_STORAGE_KEY = 'fire-calculator:scenario'
interface PersistedCalculatorStateV9 { version: 9; draft: Omit<HouseholdDraft, 'asOfDate'>; uiMeta?: { investmentReturnMigrationAcknowledged: boolean } }
export interface HydratedCalculatorDraft {
  draft: HouseholdDraft
  investmentReturnsMigrated: boolean
  fallbackReason?: 'pre-v6' | 'unreadable'
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const isStringRecord = (value: unknown, keys: readonly string[]) => isRecord(value) && keys.every((key) => typeof value[key] === 'string')

function isPersistedDraftShape(value: unknown, requireFireDrState = false): boolean {
  if (!isRecord(value) || !['single', 'couple'].includes(String(value.relationshipStatus)) || !['homeowner', 'nonHomeowner'].includes(String(value.homeownership)) || typeof value.nonSuperBalance !== 'string') return false
  if (requireFireDrState && typeof value.currentUnrealisedCapitalGain !== 'string') return false
  if (typeof value.extraSuperContributionsEnabled !== 'boolean' || typeof value.additionalWorkEnabled !== 'boolean') return false
  if (!Array.isArray(value.people) || !value.people.every((person) => isStringRecord(person, ['id', 'dateOfBirth', 'superBalance', 'annualSalaryExcludingSuper', 'annualBonus', 'annualSalarySacrifice', 'annualTaxDeductions', 'employerSuperRate', 'realSalaryGrowth']) && typeof person.bonusQualifiesForSuper === 'boolean')) return false
  if (!Array.isArray(value.expenses) || !value.expenses.every((expense) => isStringRecord(expense, ['id', 'name', 'category', 'amount', 'inflationMultiplier', 'retirementMultiplier', 'startDate', 'endDate']) && ['weekly', 'fortnightly', 'monthly', 'annual'].includes(String(expense.frequency)))) return false
  if (!value.expenses.every((expense) => isStringRecord(expense, ['customInflationPercent', 'retirementPercent']) && ['inflation', 'fixed', 'custom'].includes(String(expense.inflationBehaviour)))) return false
  if (!isStringRecord(value.assumptions, ['inflation', 'nonSuperNominalReturnAfterFeesBeforeTax', 'superNominalReturnAfterFeesBeforeTax', 'incomeReturnShare', 'frankingCreditRate', 'targetAge', 'targetEndingBalanceReal', 'additionalWorkAfterFireMonths'])) return false
  const mortgage = value.mortgage
  if (mortgage === null) return true
  return isRecord(mortgage) && isStringRecord(mortgage, ['id', 'name', 'currentPrincipalBalance', 'scheduledMonthlyRepaymentExcludingFees', 'annualInterestRate', 'annualFees', 'currentOffsetBalance', 'minimumRingfencedOffsetBalance']) && ['continue_repayments', 'pay_off'].includes(String(mortgage.mortgageAtRetirement)) && (!requireFireDrState || (
    typeof mortgage.prioritiseOffsetDuringAccumulation === 'boolean' &&
    typeof mortgage.debtRecyclingEnabled === 'boolean' &&
    isStringRecord(mortgage, ['currentDeductibleDebt', 'currentDebtRecycledInvestmentsBalance']) &&
    ['primary', 'partner', 'joint'].includes(String(mortgage.debtRecyclingOwner))
  ))
}

export function isPersistedDraft(value: unknown): value is Omit<HouseholdDraft, 'asOfDate'> {
  return isPersistedDraftShape(value, true) && isRecord(value) &&
    ['cash', 'super'].includes(String(value.division293PaymentSource)) &&
    (value.people as Array<Record<string, unknown>>).every(
      (person) => !('division293PaymentSource' in person),
    )
}

function isLegacyPersistedDraft(value: unknown): value is Omit<HouseholdDraft, 'asOfDate'> {
  return isPersistedDraftShape(value) && isRecord(value) &&
    ['cash', 'super'].includes(String(value.division293PaymentSource)) &&
    (value.people as Array<Record<string, unknown>>).every(
      (person) => !('division293PaymentSource' in person),
    )
}

export function serializeCalculatorDraft(draft: HouseholdDraft, investmentReturnMigrationPending = false): string {
  const { asOfDate: _sessionDate, ...persistedDraft } = draft
  return JSON.stringify({ version: 9, draft: persistedDraft, uiMeta: { investmentReturnMigrationAcknowledged: !investmentReturnMigrationPending } } satisfies PersistedCalculatorStateV9)
}

function migrateLegacyInvestmentReturns(value: unknown, defaults: HouseholdDraft): Omit<HouseholdDraft, 'asOfDate'> | null {
  if (!isRecord(value) || !isRecord(value.assumptions)) return null
  const { asOfDate: _asOfDate, ...defaultDraft } = defaults
  const {
    nonSuperNominalReturnAfterTaxFees: _oldNonSuperReturn,
    superAccumulationNominalReturnAfterTaxFees: _oldSuperAccumulationReturn,
    superRetirementNominalReturnAfterTaxFees: _oldSuperRetirementReturn,
    ...compatibleAssumptions
  } = value.assumptions
  const migrated = {
    ...value,
    assumptions: {
      ...compatibleAssumptions,
      nonSuperNominalReturnAfterFeesBeforeTax: defaultDraft.assumptions.nonSuperNominalReturnAfterFeesBeforeTax,
      superNominalReturnAfterFeesBeforeTax: defaultDraft.assumptions.superNominalReturnAfterFeesBeforeTax,
      incomeReturnShare: defaultDraft.assumptions.incomeReturnShare,
      frankingCreditRate: defaultDraft.assumptions.frankingCreditRate,
    },
    nonSuperOwnershipShareForPrimaryPerson:
      value.relationshipStatus === 'single' ? '100' : defaultDraft.nonSuperOwnershipShareForPrimaryPerson,
  }
  return isLegacyPersistedDraft(migrated) ? migrated : null
}

function withFireDrDefaults(
  draft: Omit<HouseholdDraft, 'asOfDate'>,
): Omit<HouseholdDraft, 'asOfDate'> {
  const untypedDraft = draft as Omit<HouseholdDraft, 'asOfDate'> & {
    currentUnrealisedCapitalGain?: unknown
  }
  const untypedMortgage = draft.mortgage as (typeof draft.mortgage & {
    prioritiseOffsetDuringAccumulation?: unknown
    debtRecyclingEnabled?: unknown
    currentDeductibleDebt?: unknown
    currentDebtRecycledInvestmentsBalance?: unknown
    debtRecyclingOwner?: unknown
  })
  return {
    ...draft,
    currentUnrealisedCapitalGain:
      typeof untypedDraft.currentUnrealisedCapitalGain === 'string'
        ? untypedDraft.currentUnrealisedCapitalGain
        : '',
    mortgage: untypedMortgage === null
      ? null
      : {
          ...untypedMortgage,
          prioritiseOffsetDuringAccumulation:
            typeof untypedMortgage.prioritiseOffsetDuringAccumulation === 'boolean'
              ? untypedMortgage.prioritiseOffsetDuringAccumulation
              : false,
          debtRecyclingEnabled:
            typeof untypedMortgage.debtRecyclingEnabled === 'boolean'
              ? untypedMortgage.debtRecyclingEnabled
              : false,
          currentDeductibleDebt:
            typeof untypedMortgage.currentDeductibleDebt === 'string'
              ? untypedMortgage.currentDeductibleDebt
              : '',
          currentDebtRecycledInvestmentsBalance:
            typeof untypedMortgage.currentDebtRecycledInvestmentsBalance === 'string'
              ? untypedMortgage.currentDebtRecycledInvestmentsBalance
              : '',
          debtRecyclingOwner:
            ['primary', 'partner', 'joint'].includes(
              String(untypedMortgage.debtRecyclingOwner),
            )
              ? untypedMortgage.debtRecyclingOwner as 'primary' | 'partner' | 'joint'
              : 'primary',
        },
  }
}

export function hydrateCalculatorDraftState(serialized: string | null, defaults: HouseholdDraft): HydratedCalculatorDraft {
  if (serialized === null) return { draft: defaults, investmentReturnsMigrated: false }
  const unreadable: HydratedCalculatorDraft = {
    draft: defaults,
    investmentReturnsMigrated: false,
    fallbackReason: 'unreadable',
  }
  try {
    const parsed: unknown = JSON.parse(serialized)
    if (!isRecord(parsed)) return unreadable
    if (typeof parsed.version === 'number' && Number.isInteger(parsed.version) && parsed.version >= 1 && parsed.version <= 5) {
      return { draft: defaults, investmentReturnsMigrated: false, fallbackReason: 'pre-v6' }
    }
    const migratedInvestmentReturns = parsed.version === 6 || ([7, 8, 9].includes(Number(parsed.version)) && isRecord(parsed.uiMeta) && parsed.uiMeta.investmentReturnMigrationAcknowledged === false)
    const draft = parsed.version === 9 && isPersistedDraft(parsed.draft)
      ? parsed.draft
      : (parsed.version === 8 || parsed.version === 7) && isLegacyPersistedDraft(parsed.draft)
        ? parsed.draft
        : parsed.version === 6
          ? migrateLegacyInvestmentReturns(parsed.draft, defaults)
          : null
    return draft === null ? unreadable : { draft: {
      ...withFireDrDefaults(draft),
      assumptions: {
        ...draft.assumptions,
        retirementCashReserveMonths:
          draft.assumptions.retirementCashReserveMonths ?? '0',
      },
      nonSuperOwnershipShareForPrimaryPerson:
        draft.nonSuperOwnershipShareForPrimaryPerson ?? defaults.nonSuperOwnershipShareForPrimaryPerson,
      asOfDate: defaults.asOfDate,
    }, investmentReturnsMigrated: migratedInvestmentReturns }
  } catch { return unreadable }
}

export function hydrateCalculatorDraft(serialized: string | null, defaults: HouseholdDraft): HouseholdDraft {
  return hydrateCalculatorDraftState(serialized, defaults).draft
}

export function loadCalculatorDraft(defaults: HouseholdDraft): HouseholdDraft {
  if (typeof localStorage === 'undefined') return defaults
  return hydrateCalculatorDraft(localStorage.getItem(CALCULATOR_STORAGE_KEY), defaults)
}

export function loadCalculatorDraftState(defaults: HouseholdDraft): HydratedCalculatorDraft {
  if (typeof localStorage === 'undefined') return { draft: defaults, investmentReturnsMigrated: false }
  return hydrateCalculatorDraftState(localStorage.getItem(CALCULATOR_STORAGE_KEY), defaults)
}

export function hasSavedCalculatorDraft(): boolean {
  return typeof localStorage !== 'undefined' && localStorage.getItem(CALCULATOR_STORAGE_KEY) !== null
}

export function saveCalculatorDraft(draft: HouseholdDraft, investmentReturnMigrationPending = false): void {
  localStorage.setItem(CALCULATOR_STORAGE_KEY, serializeCalculatorDraft(draft, investmentReturnMigrationPending))
}

export function clearCalculatorDraft(): void { localStorage.removeItem(CALCULATOR_STORAGE_KEY) }
