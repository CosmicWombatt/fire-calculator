import { readSaved, removeSaved, writeSaved } from '../savedDraftStorage'
import { yourHomeFromHomeownership, type HouseholdDraft } from './householdDraft'

export const CALCULATOR_STORAGE_KEY = 'fire-calculator:scenario'
type PersistedDraft = Omit<HouseholdDraft, 'asOfDate'>
type PersistedDraftV10 = Omit<PersistedDraft, 'people'> & {
  people: Omit<PersistedDraft['people'][number], 'extraContributionMode'>[]
}
type LegacyPersistedDraft = Omit<PersistedDraftV10, 'yourHome' | 'nonSuperFutureAdditionsOwner'> & {
  homeownership: unknown
  nonSuperFutureAdditionsOwner?: unknown
}
interface PersistedCalculatorStateV11 { version: 11; draft: PersistedDraft; uiMeta?: { investmentReturnMigrationAcknowledged: boolean } }
export interface HydratedCalculatorDraft {
  draft: HouseholdDraft
  investmentReturnsMigrated: boolean
  fallbackReason?: 'pre-v6' | 'unreadable'
}

export interface CalculatorDraftLoadState extends HydratedCalculatorDraft {
  storage: 'available' | 'unavailable'
  saved: boolean
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const isStringRecord = (value: unknown, keys: readonly string[]) => isRecord(value) && keys.every((key) => typeof value[key] === 'string')
const isOptionalString = (record: Record<string, unknown>, key: string) => !(key in record) || typeof record[key] === 'string'

function isPersistedDraftShape(value: Record<string, unknown>, requireFireDrState: boolean): boolean {
  if (!['single', 'couple'].includes(String(value.relationshipStatus)) || typeof value.nonSuperBalance !== 'string') return false
  if (!isOptionalString(value, 'nonSuperOwnershipShareForPrimaryPerson')) return false
  if (requireFireDrState && typeof value.currentUnrealisedCapitalGain !== 'string') return false
  if (typeof value.extraSuperContributionsEnabled !== 'boolean' || typeof value.additionalWorkEnabled !== 'boolean') return false
  if (!Array.isArray(value.people) || !value.people.every((person) => isStringRecord(person, ['id', 'dateOfBirth', 'superBalance', 'annualSalaryExcludingSuper', 'annualBonus', 'annualSalarySacrifice', 'annualTaxDeductions', 'employerSuperRate', 'realSalaryGrowth']) && typeof person.bonusQualifiesForSuper === 'boolean')) return false
  if (!Array.isArray(value.expenses) || !value.expenses.every((expense) => isStringRecord(expense, ['id', 'name', 'category', 'amount', 'inflationMultiplier', 'retirementMultiplier', 'startDate', 'endDate']) && ['weekly', 'fortnightly', 'monthly', 'annual'].includes(String(expense.frequency)))) return false
  if (!value.expenses.every((expense) => isStringRecord(expense, ['customInflationPercent', 'retirementPercent']) && ['inflation', 'fixed', 'custom'].includes(String(expense.inflationBehaviour)))) return false
  if (!isStringRecord(value.assumptions, ['inflation', 'nonSuperNominalReturnAfterFeesBeforeTax', 'superNominalReturnAfterFeesBeforeTax', 'incomeReturnShare', 'frankingCreditRate', 'targetAge', 'targetEndingBalanceReal', 'additionalWorkAfterFireMonths'])) return false
  if (!isRecord(value.assumptions) || !isOptionalString(value.assumptions, 'retirementCashReserveMonths')) return false
  if (!['cash', 'super'].includes(String(value.division293PaymentSource)) || !value.people.every((person) => !('division293PaymentSource' in person))) return false
  const mortgage = value.mortgage
  if (mortgage === null) return true
  return isRecord(mortgage) && isStringRecord(mortgage, ['id', 'name', 'currentPrincipalBalance', 'scheduledMonthlyRepaymentExcludingFees', 'annualInterestRate', 'annualFees', 'currentOffsetBalance', 'minimumRingfencedOffsetBalance']) && ['continue_repayments', 'pay_off'].includes(String(mortgage.mortgageAtRetirement)) && (!requireFireDrState || (
    typeof mortgage.prioritiseOffsetDuringAccumulation === 'boolean' &&
    typeof mortgage.debtRecyclingEnabled === 'boolean' &&
    isStringRecord(mortgage, ['currentDeductibleDebt', 'currentDebtRecycledInvestmentsBalance']) &&
    ['primary', 'partner', 'joint'].includes(String(mortgage.debtRecyclingOwner))
  ))
}

function isFutureAdditionsOwner(value: unknown): value is HouseholdDraft['nonSuperFutureAdditionsOwner'] {
  return value === 'primary' || value === 'partner' || value === 'joint'
}

export function isPersistedDraft(value: unknown): value is PersistedDraft {
  return isPersistedDraftV10(value) && value.people.every(
    (person) => 'extraContributionMode' in person &&
      (person.extraContributionMode === 'amount' || person.extraContributionMode === 'maxSuper'),
  )
}

function isPersistedDraftV10(value: unknown): value is PersistedDraftV10 {
  return isRecord(value) && !('homeownership' in value) &&
    (value.yourHome === 'renting' || value.yourHome === 'ownOutright' ||
      (value.yourHome === 'ownWithMortgage' && value.mortgage !== null)) &&
    isFutureAdditionsOwner(value.nonSuperFutureAdditionsOwner) &&
    isPersistedDraftShape(value, true)
}

function isLegacyPersistedDraft(value: unknown, requireFireDrState = false): value is LegacyPersistedDraft {
  return isRecord(value) &&
    ['homeowner', 'nonHomeowner'].includes(String(value.homeownership)) &&
    isPersistedDraftShape(value, requireFireDrState)
}

function migrateLegacyHome(draft: LegacyPersistedDraft): PersistedDraftV10 {
  const { homeownership, nonSuperFutureAdditionsOwner, ...rest } = draft
  return {
    ...rest,
    yourHome: yourHomeFromHomeownership(
      String(homeownership) === 'nonHomeowner' ? 'nonHomeowner' : 'homeowner',
      draft.mortgage !== null,
    ),
    nonSuperFutureAdditionsOwner: isFutureAdditionsOwner(nonSuperFutureAdditionsOwner)
      ? nonSuperFutureAdditionsOwner
      : 'joint',
  }
}

export function serializeCalculatorDraft(draft: HouseholdDraft, investmentReturnMigrationPending = false): string {
  const { asOfDate: _sessionDate, ...persistedDraft } = draft
  return JSON.stringify({ version: 11, draft: persistedDraft, uiMeta: { investmentReturnMigrationAcknowledged: !investmentReturnMigrationPending } } satisfies PersistedCalculatorStateV11)
}

function migrateLegacyInvestmentReturns(value: unknown, defaults: HouseholdDraft): LegacyPersistedDraft | null {
  if (!isRecord(value) || !isRecord(value.assumptions)) return null
  if (!isOptionalString(value, 'nonSuperOwnershipShareForPrimaryPerson')) return null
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

function withFireDrDefaults(draft: PersistedDraft): PersistedDraft {
  const untypedDraft = draft as PersistedDraft & {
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
    const migratedInvestmentReturns = parsed.version === 6 || ([7, 8, 9, 10, 11].includes(Number(parsed.version)) && isRecord(parsed.uiMeta) && parsed.uiMeta.investmentReturnMigrationAcknowledged === false)
    const draft = readPersistedDraft(parsed, defaults)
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

function readPersistedDraft(parsed: Record<string, unknown>, defaults: HouseholdDraft): PersistedDraft | null {
  if (parsed.version === 11) return isPersistedDraft(parsed.draft) ? parsed.draft : null
  const olderDraft = readOlderPersistedDraft(parsed, defaults)
  return olderDraft === null ? null : {
    ...olderDraft,
    people: olderDraft.people.map((person) => ({ ...person, extraContributionMode: 'amount' })),
  }
}

function readOlderPersistedDraft(parsed: Record<string, unknown>, defaults: HouseholdDraft): PersistedDraftV10 | null {
  const { version, draft } = parsed
  if (version === 10) return isPersistedDraftV10(draft) ? draft : null
  if (version === 6) {
    const migrated = migrateLegacyInvestmentReturns(draft, defaults)
    return migrated === null ? null : migrateLegacyHome(migrated)
  }
  if ((version === 7 || version === 8 || version === 9) && isLegacyPersistedDraft(draft, version === 9)) {
    return migrateLegacyHome(draft)
  }
  return null
}

export function hydrateCalculatorDraft(serialized: string | null, defaults: HouseholdDraft): HouseholdDraft {
  return hydrateCalculatorDraftState(serialized, defaults).draft
}

export function loadCalculatorDraft(defaults: HouseholdDraft): HouseholdDraft {
  return loadCalculatorDraftState(defaults).draft
}

export function loadCalculatorDraftState(defaults: HouseholdDraft): HydratedCalculatorDraft {
  const { storage: _storage, saved: _saved, ...hydrated } = loadCalculatorDraftLoadState(defaults)
  return hydrated
}

export function loadCalculatorDraftLoadState(defaults: HouseholdDraft): CalculatorDraftLoadState {
  const read = readSaved(CALCULATOR_STORAGE_KEY)
  if (!read.ok) {
    return { draft: defaults, investmentReturnsMigrated: false, storage: 'unavailable', saved: false }
  }
  return {
    ...hydrateCalculatorDraftState(read.value, defaults),
    storage: 'available',
    saved: read.value !== null,
  }
}

export function hasSavedCalculatorDraft(): boolean {
  const read = readSaved(CALCULATOR_STORAGE_KEY)
  return read.ok && read.value !== null
}

export function saveCalculatorDraft(draft: HouseholdDraft, investmentReturnMigrationPending = false): boolean {
  return writeSaved(CALCULATOR_STORAGE_KEY, serializeCalculatorDraft(draft, investmentReturnMigrationPending))
}

export function clearCalculatorDraft(): boolean {
  return removeSaved(CALCULATOR_STORAGE_KEY)
}
