import type { HouseholdDraft } from './householdDraft'

export const CALCULATOR_STORAGE_KEY = 'fire-calculator:scenario'
interface PersistedCalculatorStateV9 { version: 9; draft: Omit<HouseholdDraft, 'asOfDate'>; uiMeta?: { investmentReturnMigrationAcknowledged: boolean } }
export interface HydratedCalculatorDraft {
  draft: HouseholdDraft
  investmentReturnsMigrated: boolean
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const isStringRecord = (value: unknown, keys: readonly string[]) => isRecord(value) && keys.every((key) => typeof value[key] === 'string')

function isPersistedDraftShape(value: unknown, requireStrategyState: boolean, requirePersonSource: boolean, requireLegacyBonusChoice: boolean, requireFireDrState = false): boolean {
  if (!isRecord(value) || !['single', 'couple'].includes(String(value.relationshipStatus)) || !['homeowner', 'nonHomeowner'].includes(String(value.homeownership)) || typeof value.nonSuperBalance !== 'string') return false
  if (requireFireDrState && typeof value.currentUnrealisedCapitalGain !== 'string') return false
  if (requireStrategyState && (typeof value.extraSuperContributionsEnabled !== 'boolean' || typeof value.additionalWorkEnabled !== 'boolean')) return false
  if (!Array.isArray(value.people) || !value.people.every((person) => isStringRecord(person, ['id', 'dateOfBirth', 'superBalance', 'annualSalaryExcludingSuper', 'annualBonus', 'annualSalarySacrifice', 'annualTaxDeductions', 'employerSuperRate', 'realSalaryGrowth']) && (!requireLegacyBonusChoice || typeof person.bonusQualifiesForSuper === 'boolean') && (!requirePersonSource || ['cash', 'super'].includes(String(person.division293PaymentSource))))) return false
  if (!Array.isArray(value.expenses) || !value.expenses.every((expense) => isStringRecord(expense, ['id', 'name', 'category', 'amount', 'inflationMultiplier', 'retirementMultiplier', 'startDate', 'endDate']) && ['weekly', 'fortnightly', 'monthly', 'annual'].includes(String(expense.frequency)))) return false
  if (requireStrategyState && !value.expenses.every((expense) => isStringRecord(expense, ['customInflationPercent', 'retirementPercent']) && ['inflation', 'fixed', 'custom'].includes(String(expense.inflationBehaviour)))) return false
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
  return isPersistedDraftShape(value, true, false, true, true) && isRecord(value) &&
    ['cash', 'super'].includes(String(value.division293PaymentSource)) &&
    (value.people as Array<Record<string, unknown>>).every(
      (person) => !('division293PaymentSource' in person),
    )
}

function isLegacyPersistedDraft(value: unknown): value is Omit<HouseholdDraft, 'asOfDate'> {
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
  return isLegacyPersistedDraft(migrated) ? migrated : null
}

function migrateV4Draft(value: unknown): Omit<HouseholdDraft, 'asOfDate'> | null {
  if (!isPersistedDraftShape(value, true, false, true) || !isRecord(value)) return null
  return isLegacyPersistedDraft(value) ? value : null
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
    nonSuperNominalReturnAfterFeesBeforeTax: assumptions.nonSuperNominalReturnAfterFeesBeforeTax,
    superNominalReturnAfterFeesBeforeTax: assumptions.superNominalReturnAfterFeesBeforeTax,
    incomeReturnShare: assumptions.incomeReturnShare,
    frankingCreditRate: assumptions.frankingCreditRate,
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
  try {
    const parsed: unknown = JSON.parse(serialized)
    if (!isRecord(parsed)) return { draft: defaults, investmentReturnsMigrated: false }
    const migratedInvestmentReturns = parsed.version === 6 || ([7, 8, 9].includes(Number(parsed.version)) && isRecord(parsed.uiMeta) && parsed.uiMeta.investmentReturnMigrationAcknowledged === false)
    const draft = parsed.version === 9 && isPersistedDraft(parsed.draft)
      ? parsed.draft
      : parsed.version === 8 && isLegacyPersistedDraft(parsed.draft)
        ? parsed.draft
      : parsed.version === 7 && isLegacyPersistedDraft(parsed.draft)
        ? parsed.draft
      : parsed.version === 6
        ? migrateLegacyInvestmentReturns(parsed.draft, defaults)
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
    return draft === null ? { draft: defaults, investmentReturnsMigrated: false } : { draft: {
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
  } catch { return { draft: defaults, investmentReturnsMigrated: false } }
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
