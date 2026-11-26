import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  CALCULATOR_STORAGE_KEY,
  clearCalculatorDraft,
  hasSavedCalculatorDraft,
  hydrateCalculatorDraft,
  hydrateCalculatorDraftState,
  loadCalculatorDraft,
  loadCalculatorDraftLoadState,
  loadCalculatorDraftState,
  saveCalculatorDraft,
  serializeCalculatorDraft,
} from '../../src/features/calculator/calculatorPersistence'
import { householdDraftFromInputs } from '../../src/features/calculator/householdDraft'
import { exampleInputs } from '../../src/features/calculator/exampleInputs'
import { productReturnDefaults } from '../../src/features/calculator/returnDefaults'

const defaults = () => householdDraftFromInputs({ ...exampleInputs, asOfDate: '2026-08-19' })

function legacyDraft(draft = defaults(), homeownership = 'homeowner') {
  const {
    asOfDate: _asOfDate,
    yourHome: _yourHome,
    nonSuperFutureAdditionsOwner: _owner,
    ...legacy
  } = draft
  return { ...legacy, homeownership }
}

describe('calculator draft storage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('loads the example when reading the storage global throws', () => {
    vi.stubGlobal('localStorage', undefined)
    Object.defineProperty(globalThis, 'localStorage', {
      get() { throw new DOMException('blocked', 'SecurityError') },
      configurable: true,
    })
    const draft = defaults()
    expect(loadCalculatorDraftLoadState(draft)).toStrictEqual({
      draft, investmentReturnsMigrated: false, storage: 'unavailable', saved: false,
    })
    expect(loadCalculatorDraftState(draft)).toStrictEqual({ draft, investmentReturnsMigrated: false })
    expect(loadCalculatorDraft(draft)).toBe(draft)
    expect(hasSavedCalculatorDraft()).toBe(false)
  })

  it('loads the example when getItem throws', () => {
    vi.stubGlobal('localStorage', {
      getItem() { throw new DOMException('blocked', 'SecurityError') },
    })
    const draft = defaults()
    expect(loadCalculatorDraftLoadState(draft)).toStrictEqual({
      draft, investmentReturnsMigrated: false, storage: 'unavailable', saved: false,
    })
  })

  it('reports an absent value with one read', () => {
    const getItem = vi.fn(() => null)
    vi.stubGlobal('localStorage', { getItem })
    const draft = defaults()
    expect(loadCalculatorDraftLoadState(draft)).toStrictEqual({
      draft, investmentReturnsMigrated: false, storage: 'available', saved: false,
    })
    expect(getItem).toHaveBeenCalledExactlyOnceWith(CALCULATOR_STORAGE_KEY)
  })

  it.each(['{bad', ''])('reports an unreadable saved value (%j) with one read', (value) => {
    const getItem = vi.fn(() => value)
    vi.stubGlobal('localStorage', { getItem })
    const draft = defaults()
    expect(loadCalculatorDraftLoadState(draft)).toStrictEqual({
      draft, investmentReturnsMigrated: false, fallbackReason: 'unreadable', storage: 'available', saved: true,
    })
    expect(getItem).toHaveBeenCalledExactlyOnceWith(CALCULATOR_STORAGE_KEY)
  })

  it('restores a saved v10 draft with one read', () => {
    const draft = { ...defaults(), nonSuperBalance: '123456' }
    const getItem = vi.fn(() => serializeCalculatorDraft(draft))
    vi.stubGlobal('localStorage', { getItem })
    expect(loadCalculatorDraftLoadState(defaults())).toStrictEqual({
      draft, investmentReturnsMigrated: false, storage: 'available', saved: true,
    })
    expect(getItem).toHaveBeenCalledExactlyOnceWith(CALCULATOR_STORAGE_KEY)
  })

  it('reports successful saves and clears', () => {
    const setItem = vi.fn()
    const removeItem = vi.fn()
    vi.stubGlobal('localStorage', { setItem, removeItem })
    const draft = defaults()
    expect(saveCalculatorDraft(draft)).toBe(true)
    expect(setItem).toHaveBeenCalledExactlyOnceWith(CALCULATOR_STORAGE_KEY, serializeCalculatorDraft(draft))
    expect(clearCalculatorDraft()).toBe(true)
    expect(removeItem).toHaveBeenCalledExactlyOnceWith(CALCULATOR_STORAGE_KEY)
  })

  it('reports failed saves and clears', () => {
    vi.stubGlobal('localStorage', {
      setItem() { throw new DOMException('full', 'QuotaExceededError') },
      removeItem() { throw new DOMException('blocked', 'SecurityError') },
    })
    expect(saveCalculatorDraft(defaults())).toBe(false)
    expect(clearCalculatorDraft()).toBe(false)
  })
})

describe('calculator persistence', () => {
  it.each([6, 7, 8, 9, 10])('rejects a numeric ownership share in v%i', (version) => {
    const draft = { ...(version === 10 ? defaults() : legacyDraft()), nonSuperOwnershipShareForPrimaryPerson: 50 }
    expect(hydrateCalculatorDraftState(JSON.stringify({ version, draft }), defaults()).fallbackReason).toBe('unreadable')
  })

  it.each([6, 7, 8, 9, 10])('rejects numeric retirement cash reserve months in v%i', (version) => {
    const base = version === 10 ? defaults() : legacyDraft()
    const draft = { ...base, assumptions: { ...base.assumptions, retirementCashReserveMonths: 6 } }
    expect(hydrateCalculatorDraftState(JSON.stringify({ version, draft }), defaults()).fallbackReason).toBe('unreadable')
  })

  it('defaults the ownership split and retirement cash reserve when both are absent in v7', () => {
    const { nonSuperOwnershipShareForPrimaryPerson: _split, assumptions, ...legacy } = legacyDraft()
    const { retirementCashReserveMonths: _reserve, ...legacyAssumptions } = assumptions
    const draft = { ...legacy, assumptions: legacyAssumptions }
    const example = defaults()
    const hydrated = hydrateCalculatorDraftState(JSON.stringify({ version: 7, draft }), example)
    expect(hydrated.fallbackReason).toBeUndefined()
    expect(hydrated.draft.nonSuperOwnershipShareForPrimaryPerson).toBe(example.nonSuperOwnershipShareForPrimaryPerson)
    expect(hydrated.draft.assumptions.retirementCashReserveMonths).toBe('0')
  })

  it('round-trips UI-only expense frequency and blank overrides', () => {
    const draft = defaults()
    draft.expenses[0]!.frequency = 'fortnightly'
    draft.people[0]!.employerSuperRate = ''
    draft.people[0]!.bonusQualifiesForSuper = true
    draft.mortgage!.currentOffsetBalance = '75000'
    const { draft: hydrated, fallbackReason } = hydrateCalculatorDraftState(serializeCalculatorDraft(draft), defaults())
    expect(fallbackReason).toBeUndefined()
    expect(hydrated.expenses[0]!.frequency).toBe('fortnightly')
    expect(hydrated.people[0]!.employerSuperRate).toBe('')
    expect(hydrated.people[0]!.bonusQualifiesForSuper).toBe(true)
    expect(hydrated.mortgage!.currentOffsetBalance).toBe('75000')
    const persisted = JSON.parse(serializeCalculatorDraft(draft))
    expect(persisted).toMatchObject({ version: 10, draft: { division293PaymentSource: 'cash', assumptions: { retirementCashReserveMonths: '0' } } })
    expect(persisted.draft.people.every((person: Record<string, unknown>) => !('division293PaymentSource' in person))).toBe(true)
    expect(persisted.draft.people[0].bonusQualifiesForSuper).toBe(true)
  })

  it('round-trips v10 Your home and future-investments ownership with a retained mortgage', () => {
    const draft = { ...defaults(), yourHome: 'renting', nonSuperFutureAdditionsOwner: 'partner' } as const
    const serialized = serializeCalculatorDraft(draft)
    const persisted = JSON.parse(serialized)
    expect(persisted).toMatchObject({
      version: 10,
      draft: { yourHome: 'renting', nonSuperFutureAdditionsOwner: 'partner' },
    })
    expect(persisted.draft).not.toHaveProperty('homeownership')
    expect(hydrateCalculatorDraftState(serialized, defaults())).toEqual({
      draft,
      investmentReturnsMigrated: false,
    })
  })

  it.each([
    ['homeowner', true, 'ownWithMortgage'],
    ['homeowner', false, 'ownOutright'],
    ['nonHomeowner', true, 'renting'],
    ['nonHomeowner', false, 'renting'],
  ] as const)('maps a v9 %s with mortgage present=%s to %s', (homeownership, hasMortgage, yourHome) => {
    const draft = legacyDraft(defaults(), homeownership)
    draft.nonSuperOwnershipShareForPrimaryPerson = '70'
    draft.mortgage = hasMortgage ? draft.mortgage : null
    const hydrated = hydrateCalculatorDraftState(JSON.stringify({ version: 9, draft }), defaults())
    expect(hydrated.fallbackReason).toBeUndefined()
    expect(hydrated.draft).toMatchObject({
      yourHome,
      nonSuperFutureAdditionsOwner: 'joint',
      nonSuperOwnershipShareForPrimaryPerson: '70',
      mortgage: draft.mortgage,
    })
    expect(hydrated.draft).not.toHaveProperty('homeownership')
  })

  it.each([
    { yourHome: 'ownWithMortgage', mortgage: null },
    { yourHome: 'unknown' },
    { homeownership: 'homeowner' },
    { nonSuperFutureAdditionsOwner: 'unknown' },
    { nonSuperFutureAdditionsOwner: undefined },
  ])('rejects invalid v10 fields %j', (fields) => {
    const draft = { ...defaults(), nonSuperBalance: '123456', ...fields }
    expect(hydrateCalculatorDraftState(JSON.stringify({ version: 10, draft }), defaults())).toEqual({
      draft: defaults(),
      investmentReturnsMigrated: false,
      fallbackReason: 'unreadable',
    })
  })

  it('migrates a v7 draft without a retirement reserve to zero without changing Emergency cash', () => {
    const draft = defaults()
    draft.mortgage!.minimumRingfencedOffsetBalance = '43210'
    const legacy = JSON.parse(JSON.stringify({ version: 7, draft: legacyDraft(draft, 'nonHomeowner') }))
    delete legacy.draft.assumptions.retirementCashReserveMonths
    const { draft: hydrated, fallbackReason } = hydrateCalculatorDraftState(JSON.stringify(legacy), defaults())
    expect(fallbackReason).toBeUndefined()
    expect(hydrated.assumptions.retirementCashReserveMonths).toBe('0')
    expect(hydrated.mortgage!.minimumRingfencedOffsetBalance).toBe('43210')
    expect(hydrated).toMatchObject({ yourHome: 'renting', nonSuperFutureAdditionsOwner: 'joint' })
    expect(hydrated).not.toHaveProperty('homeownership')
  })

  it('migrates v8 drafts with FIRE DR off and does not reinterpret retirement payoff as offset priority', () => {
    const draft = defaults()
    draft.currentUnrealisedCapitalGain = '12345'
    draft.mortgage = {
      ...draft.mortgage!,
      mortgageAtRetirement: 'pay_off',
      prioritiseOffsetDuringAccumulation: true,
      debtRecyclingEnabled: true,
      currentDeductibleDebt: '90000',
      currentDebtRecycledInvestmentsBalance: '110000',
      debtRecyclingOwner: 'joint',
    }
    const legacy = JSON.parse(JSON.stringify({ version: 8, draft: legacyDraft(draft) }))
    delete legacy.draft.currentUnrealisedCapitalGain
    delete legacy.draft.mortgage.prioritiseOffsetDuringAccumulation
    delete legacy.draft.mortgage.debtRecyclingEnabled
    delete legacy.draft.mortgage.currentDeductibleDebt
    delete legacy.draft.mortgage.currentDebtRecycledInvestmentsBalance
    delete legacy.draft.mortgage.debtRecyclingOwner

    const { draft: hydrated, fallbackReason } = hydrateCalculatorDraftState(JSON.stringify(legacy), defaults())
    expect(fallbackReason).toBeUndefined()
    expect(hydrated.currentUnrealisedCapitalGain).toBe('')
    expect(hydrated).toMatchObject({ yourHome: 'ownWithMortgage', nonSuperFutureAdditionsOwner: 'joint' })
    expect(hydrated).not.toHaveProperty('homeownership')
    expect(hydrated.mortgage).toMatchObject({
      mortgageAtRetirement: 'pay_off',
      prioritiseOffsetDuringAccumulation: false,
      debtRecyclingEnabled: false,
      currentDeductibleDebt: '',
      currentDebtRecycledInvestmentsBalance: '',
      debtRecyclingOwner: 'primary',
    })
  })

  it('always uses the current session as-of date', () => {
    const old = defaults()
    old.asOfDate = '2020-01-01'
    const current = defaults()
    current.asOfDate = '2027-02-03'
    expect(hydrateCalculatorDraft(serializeCalculatorDraft(old), current).asOfDate).toBe('2027-02-03')
    expect(serializeCalculatorDraft(old)).not.toContain('2020-01-01')
  })

  it.each(['{bad', '[]', '{"version":11,"draft":{}}', '{"version":9,"draft":{}}'])(
    'falls back to the example for an unreadable draft (%s)',
    (serialized) => {
      expect(hydrateCalculatorDraftState(serialized, defaults())).toEqual({
        draft: defaults(),
        investmentReturnsMigrated: false,
        fallbackReason: 'unreadable',
      })
    },
  )

  it('uses the example without a fallback reason when nothing is saved', () => {
    expect(hydrateCalculatorDraftState(null, defaults())).toStrictEqual({
      draft: defaults(),
      investmentReturnsMigrated: false,
    })
  })

  it.each([1, 2, 3, 4, 5] as const)('falls back to the example for a v%i draft', (version) => {
    const draft = legacyDraft()
    draft.nonSuperBalance = '987654'
    const { currentOffsetBalance: _offset, ...v1Mortgage } = draft.mortgage!
    const {
      extraSuperContributionsEnabled: _extraEnabled,
      additionalWorkEnabled: _workEnabled,
      ...v2Draft
    } = draft
    const v2Expenses = draft.expenses.map(({
      inflationBehaviour: _behaviour,
      customInflationPercent: _custom,
      retirementPercent: _retirement,
      ...expense
    }) => expense)
    const { division293PaymentSource: _shared, ...v3Draft } = draft
    const fixtures = {
      1: { ...draft, mortgage: v1Mortgage, assumptions: { ...draft.assumptions, removedLegacyField: '10' } },
      2: { ...v2Draft, expenses: v2Expenses },
      3: { ...v3Draft, people: draft.people.map((person) => ({ ...person, division293PaymentSource: 'super' })) },
      4: { ...draft, people: draft.people.map((person, index) => ({ ...person, bonusQualifiesForSuper: index !== 0 })) },
      5: { ...draft, people: draft.people.map(({ bonusQualifiesForSuper: _choice, ...person }) => person) },
    }
    const serialized = JSON.stringify({ version, draft: fixtures[version] })

    expect(hydrateCalculatorDraftState(serialized, defaults())).toEqual({
      draft: defaults(),
      investmentReturnsMigrated: false,
      fallbackReason: 'pre-v6',
    })
  })

  it('uses the versioned product return values for the example', () => {
    expect(productReturnDefaults.values).toEqual({
      nonSuperNominalReturnAfterFeesBeforeTax: 0.055,
      superNominalReturnAfterFeesBeforeTax: 0.065,
      incomeReturnShare: 0.35,
      frankingCreditRate: 0.17,
    })
    expect(exampleInputs.assumptions).toMatchObject(productReturnDefaults.values)
  })

  it('migrates legacy after-tax returns to current defaults while preserving unrelated fields', () => {
    const draft = defaults()
    draft.nonSuperBalance = '987654'
    draft.people[0]!.annualSalaryExcludingSuper = '123456'
    const legacy = {
      ...legacyDraft(draft),
      mortgage: null,
      assumptions: {
        inflation: draft.assumptions.inflation,
        nonSuperNominalReturnAfterTaxFees: '99',
        superAccumulationNominalReturnAfterTaxFees: '88',
        superRetirementNominalReturnAfterTaxFees: '77',
        targetAge: draft.assumptions.targetAge,
        targetEndingBalanceReal: draft.assumptions.targetEndingBalanceReal,
        additionalWorkAfterFireMonths: draft.assumptions.additionalWorkAfterFireMonths,
      },
    }
    const hydrated = hydrateCalculatorDraftState(JSON.stringify({ version: 6, draft: legacy }), defaults())
    expect(hydrated.fallbackReason).toBeUndefined()
    expect(hydrated.investmentReturnsMigrated).toBe(true)
    expect(hydrated.draft.nonSuperBalance).toBe('987654')
    expect(hydrated.draft.people[0]!.annualSalaryExcludingSuper).toBe('123456')
    expect(hydrated.draft.assumptions).toEqual(defaults().assumptions)
    expect(hydrated.draft.nonSuperOwnershipShareForPrimaryPerson).toBe('50')
    expect(hydrated.draft).toMatchObject({ yourHome: 'ownOutright', mortgage: null, nonSuperFutureAdditionsOwner: 'joint' })
    expect(hydrated.draft).not.toHaveProperty('homeownership')
    expect(hydrated.draft.assumptions).not.toHaveProperty('nonSuperNominalReturnAfterTaxFees')

    const autosaved = serializeCalculatorDraft(hydrated.draft, hydrated.investmentReturnsMigrated)
    expect(hydrateCalculatorDraftState(autosaved, defaults()).investmentReturnsMigrated).toBe(true)
    const acknowledged = serializeCalculatorDraft(hydrated.draft, false)
    expect(hydrateCalculatorDraftState(acknowledged, defaults()).investmentReturnsMigrated).toBe(false)
  })
})
