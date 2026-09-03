import { describe, expect, it } from 'vitest'
import { hydrateCalculatorDraft, hydrateCalculatorDraftState, serializeCalculatorDraft } from '../../src/features/calculator/calculatorPersistence'
import { householdDraftFromInputs } from '../../src/features/calculator/householdDraft'
import { exampleInputs } from '../../src/features/calculator/exampleInputs'

const defaults = () => householdDraftFromInputs({ ...exampleInputs, asOfDate: '2026-08-19' })

describe('calculator persistence', () => {
  it('round-trips UI-only expense frequency and blank overrides', () => {
    const draft = defaults()
    draft.expenses[0]!.frequency = 'fortnightly'
    draft.people[0]!.employerSuperRate = ''
    draft.people[0]!.bonusQualifiesForSuper = true
    draft.mortgage!.currentOffsetBalance = '75000'
    const hydrated = hydrateCalculatorDraft(serializeCalculatorDraft(draft), defaults())
    expect(hydrated.expenses[0]!.frequency).toBe('fortnightly')
    expect(hydrated.people[0]!.employerSuperRate).toBe('')
    expect(hydrated.people[0]!.bonusQualifiesForSuper).toBe(true)
    expect(hydrated.mortgage!.currentOffsetBalance).toBe('75000')
    const persisted = JSON.parse(serializeCalculatorDraft(draft))
    expect(persisted).toMatchObject({ version: 9, draft: { division293PaymentSource: 'cash', assumptions: { retirementCashReserveMonths: '0' } } })
    expect(persisted.draft.people.every((person: Record<string, unknown>) => !('division293PaymentSource' in person))).toBe(true)
    expect(persisted.draft.people[0].bonusQualifiesForSuper).toBe(true)
  })

  it('migrates a v7 draft without a retirement reserve to zero without changing Emergency cash', () => {
    const draft = defaults()
    draft.mortgage!.minimumRingfencedOffsetBalance = '43210'
    const legacy = JSON.parse(serializeCalculatorDraft(draft))
    legacy.version = 7
    delete legacy.draft.assumptions.retirementCashReserveMonths
    const hydrated = hydrateCalculatorDraft(JSON.stringify(legacy), defaults())
    expect(hydrated.assumptions.retirementCashReserveMonths).toBe('0')
    expect(hydrated.mortgage!.minimumRingfencedOffsetBalance).toBe('43210')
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
    const legacy = JSON.parse(serializeCalculatorDraft(draft))
    legacy.version = 8
    delete legacy.draft.currentUnrealisedCapitalGain
    delete legacy.draft.mortgage.prioritiseOffsetDuringAccumulation
    delete legacy.draft.mortgage.debtRecyclingEnabled
    delete legacy.draft.mortgage.currentDeductibleDebt
    delete legacy.draft.mortgage.currentDebtRecycledInvestmentsBalance
    delete legacy.draft.mortgage.debtRecyclingOwner

    const hydrated = hydrateCalculatorDraft(JSON.stringify(legacy), defaults())
    expect(hydrated.currentUnrealisedCapitalGain).toBe('')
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

  it('falls back safely for invalid JSON and unsupported schemas', () => {
    expect(hydrateCalculatorDraft('{bad', defaults())).toEqual(defaults())
    expect(hydrateCalculatorDraft('{"version":2,"draft":{}}', defaults())).toEqual(defaults())
  })

  it('migrates v1 current offset to the Emergency fund and keeps only supported assumptions', () => {
    const draft = defaults()
    const { currentOffsetBalance: _offset, ...legacyMortgage } = draft.mortgage!
    const legacy = JSON.stringify({
      version: 1,
      draft: {
        ...draft,
        mortgage: legacyMortgage,
        assumptions: { ...draft.assumptions, removedLegacyField: '10' },
      },
    })
    const hydrated = hydrateCalculatorDraft(legacy, defaults())
    expect(hydrated.mortgage!.currentOffsetBalance).toBe(hydrated.mortgage!.minimumRingfencedOffsetBalance)
    expect(hydrated.assumptions).not.toHaveProperty('removedLegacyField')
  })

  it('migrates v2 strategy state without disabling retained values', () => {
    const draft = defaults()
    const {
      extraSuperContributionsEnabled: _extraEnabled,
      additionalWorkEnabled: _workEnabled,
      ...legacyDraft
    } = draft
    const legacyExpenses = legacyDraft.expenses.map(({
      inflationBehaviour: _behaviour,
      customInflationPercent: _custom,
      retirementPercent: _retirement,
      ...expense
    }) => expense)
    const nonZero = JSON.stringify({ version: 2, draft: { ...legacyDraft, expenses: legacyExpenses } })
    const hydrated = hydrateCalculatorDraft(nonZero, defaults())
    expect(hydrated.extraSuperContributionsEnabled).toBe(true)
    expect(hydrated.additionalWorkEnabled).toBe(false)
    expect(hydrated.expenses[0]).toMatchObject({
      inflationBehaviour: 'inflation',
      customInflationPercent: '100',
      retirementPercent: '100',
    })

    const zeroPeople = legacyDraft.people.map((person) => ({ ...person, annualSalarySacrifice: '0' }))
    const zero = JSON.stringify({ version: 2, draft: { ...legacyDraft, people: zeroPeople, expenses: legacyExpenses } })
    expect(hydrateCalculatorDraft(zero, defaults()).extraSuperContributionsEnabled).toBe(false)
  })

  it.each([
    ['single person source', 'single', ['super', 'cash'], 'super'],
    ['matching couple sources', 'couple', ['super', 'super'], 'super'],
    ['mixed couple sources', 'couple', ['super', 'cash'], 'cash'],
    ['missing legacy source', 'couple', [undefined, undefined], 'cash'],
  ] as const)('migrates v3 %s to one household Division 293 source', (_name, relationshipStatus, sources, expected) => {
    const draft = defaults()
    const { division293PaymentSource: _shared, ...legacyDraft } = draft
    const people = legacyDraft.people.map((person, index) => ({
      ...person,
      ...(sources[index] === undefined ? {} : { division293PaymentSource: sources[index] }),
    }))
    const serialized = JSON.stringify({ version: 3, draft: { ...legacyDraft, relationshipStatus, people } })
    const hydrated = hydrateCalculatorDraft(serialized, defaults())
    expect(hydrated.division293PaymentSource).toBe(expected)
    expect(hydrated.people.every((person) => !('division293PaymentSource' in person))).toBe(true)
  })

  it('migrates v4 while preserving the former bonus-super choice', () => {
    const draft = defaults()
    const legacyPeople = draft.people.map((person, index) => ({
      ...person,
      bonusQualifiesForSuper: index !== 0,
    }))
    const serialized = JSON.stringify({ version: 4, draft: { ...draft, people: legacyPeople } })
    const hydrated = hydrateCalculatorDraft(serialized, defaults())
    expect(hydrated.people.map((person) => person.bonusQualifiesForSuper)).toEqual([false, true])
    expect(JSON.parse(serializeCalculatorDraft(hydrated)).draft.people.map(
      (person: Record<string, unknown>) => person.bonusQualifiesForSuper,
    )).toEqual([false, true])
  })

  it('migrates v5 with the previous always-qualifying bonus behaviour', () => {
    const draft = defaults()
    const people = draft.people.map(({ bonusQualifiesForSuper: _choice, ...person }) => person)
    const serialized = JSON.stringify({ version: 5, draft: { ...draft, people } })

    expect(hydrateCalculatorDraft(serialized, defaults()).people.map(
      (person) => person.bonusQualifiesForSuper,
    )).toEqual([true, true])
  })

  it('migrates legacy after-tax returns to current defaults while preserving unrelated fields', () => {
    const draft = defaults()
    draft.nonSuperBalance = '987654'
    draft.people[0]!.annualSalaryExcludingSuper = '123456'
    const legacy = {
      ...draft,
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
    expect(hydrated.investmentReturnsMigrated).toBe(true)
    expect(hydrated.draft.nonSuperBalance).toBe('987654')
    expect(hydrated.draft.people[0]!.annualSalaryExcludingSuper).toBe('123456')
    expect(hydrated.draft.assumptions).toEqual(defaults().assumptions)
    expect(hydrated.draft.nonSuperOwnershipShareForPrimaryPerson).toBe('50')
    expect(hydrated.draft.assumptions).not.toHaveProperty('nonSuperNominalReturnAfterTaxFees')

    const autosaved = serializeCalculatorDraft(hydrated.draft, hydrated.investmentReturnsMigrated)
    expect(hydrateCalculatorDraftState(autosaved, defaults()).investmentReturnsMigrated).toBe(true)
    const acknowledged = serializeCalculatorDraft(hydrated.draft, false)
    expect(hydrateCalculatorDraftState(acknowledged, defaults()).investmentReturnsMigrated).toBe(false)
  })
})
