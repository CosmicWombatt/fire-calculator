import { describe, expect, it } from 'vitest'

import { exampleInputs } from '../../src/features/calculator/exampleInputs'
import {
  householdDraftFromInputs,
  contributionDraftAtMaximum,
  maximumModelledExtraContributionForDraftPerson,
  prepareFireInputs,
  withYourHome,
} from '../../src/features/calculator/householdDraft'

describe('Household draft conversion', () => {
  it('creates an editable draft from the example domain inputs', () => {
    expect(householdDraftFromInputs(exampleInputs)).toMatchObject({
      asOfDate: '2026-08-01',
      relationshipStatus: 'couple',
      yourHome: 'ownWithMortgage',
      nonSuperFutureAdditionsOwner: 'joint',
      people: [
        { id: 'you', superBalance: '310000', employerSuperRate: '' },
        { id: 'partner', superBalance: '220000', employerSuperRate: '' },
      ],
    })
  })

  it('keeps the example engine inputs with the existing explicit adapter defaults', () => {
    const prepared = prepareFireInputs(exampleInputs, householdDraftFromInputs(exampleInputs))
    expect(prepared.valid).toBe(true)
    if (!prepared.valid) return
    expect(prepared.inputs.household).toEqual(exampleInputs.household)
    expect(prepared.inputs.debts).toEqual(exampleInputs.debts.map((debt) => ({
      ...debt,
      annualInterestRate: expect.closeTo(debt.annualInterestRate, 15),
      debtRecycling: {
        enabled: false,
        currentDeductibleDebt: 0,
        currentDebtRecycledInvestmentsBalance: 0,
        ownershipShareByPerson: { you: 1, partner: 0 },
      },
    })))
    expect(prepared.inputs.nonSuper).toEqual({
      ...exampleInputs.nonSuper,
      currentUnrealisedCapitalGain: 0,
    })
  })

  it.each([
    ['renting', 'nonHomeowner'],
    ['ownOutright', 'homeowner'],
  ] as const)('excludes an invalid retained mortgage when %s', (yourHome, homeownership) => {
    const draft = householdDraftFromInputs(exampleInputs)
    draft.mortgage!.currentPrincipalBalance = 'abc'
    const prepared = prepareFireInputs(exampleInputs, { ...draft, yourHome })
    expect(prepared.valid).toBe(true)
    if (!prepared.valid) return
    expect(prepared.inputs.household.homeownership).toBe(homeownership)
    expect(prepared.inputs.debts).toEqual([])
  })

  it.each([
    ['homeowner', [], 'ownOutright'],
    ['nonHomeowner', exampleInputs.debts, 'renting'],
    ['nonHomeowner', [], 'renting'],
  ] as const)('derives Your home from %s and debts %j', (homeownership, debts, yourHome) => {
    expect(householdDraftFromInputs({
      ...exampleInputs,
      household: { ...exampleInputs.household, homeownership },
      debts: [...debts],
    }).yourHome).toBe(yourHome)
  })

  it.each([
    ['primary', { you: 1, partner: 0 }],
    ['partner', { you: 0, partner: 1 }],
    ['joint', { you: 0.5, partner: 0.5 }],
  ] as const)('maps future investments for %s in a couple and single household', (owner, shares) => {
    const draft = householdDraftFromInputs({
      ...exampleInputs,
      nonSuper: { ...exampleInputs.nonSuper, futureAdditionsOwnershipShareByPerson: shares },
    })
    expect(draft.nonSuperFutureAdditionsOwner).toBe(owner)
    for (const relationshipStatus of ['couple', 'single'] as const) {
      const prepared = prepareFireInputs(exampleInputs, { ...draft, relationshipStatus })
      expect(prepared.valid).toBe(true)
      if (!prepared.valid) continue
      expect(prepared.inputs.nonSuper.futureAdditionsOwnershipShareByPerson).toEqual(
        relationshipStatus === 'single' ? { you: 1 } : shares,
      )
    }
  })

  it('defaults the future-investments owner to joint for single people and other input splits', () => {
    const single = householdDraftFromInputs({
      ...exampleInputs,
      household: { ...exampleInputs.household, relationshipStatus: 'single' },
      people: [exampleInputs.people[0]!],
      nonSuper: {
        ...exampleInputs.nonSuper,
        ownershipShareByPerson: { you: 1 },
        futureAdditionsOwnershipShareByPerson: { you: 1 },
      },
    })
    const otherSplit = householdDraftFromInputs({
      ...exampleInputs,
      nonSuper: { ...exampleInputs.nonSuper, futureAdditionsOwnershipShareByPerson: { you: 0.7, partner: 0.3 } },
    })
    expect(single.nonSuperFutureAdditionsOwner).toBe('joint')
    expect(otherSplit.nonSuperFutureAdditionsOwner).toBe('joint')
  })

  it('keeps the mortgage when switching to renting and back', () => {
    const draft = householdDraftFromInputs(exampleInputs)
    const renting = withYourHome(draft, 'renting')
    expect(renting.yourHome).toBe('renting')
    expect(renting.mortgage).toEqual(draft.mortgage)
    const ownWithMortgage = withYourHome(renting, 'ownWithMortgage')
    expect(ownWithMortgage.yourHome).toBe('ownWithMortgage')
    expect(ownWithMortgage.mortgage).toEqual(draft.mortgage)
  })

  it('creates a blank mortgage and requires a balance when no mortgage is held', () => {
    const draft = householdDraftFromInputs({ ...exampleInputs, debts: [] })
    const ownWithMortgage = withYourHome(draft, 'ownWithMortgage')
    expect(ownWithMortgage.yourHome).toBe('ownWithMortgage')
    expect(ownWithMortgage.mortgage).toEqual({
      id: exampleInputs.debts[0]!.id,
      name: exampleInputs.debts[0]!.name,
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
      mortgageAtRetirement: exampleInputs.debts[0]!.mortgageAtRetirement,
    })
    expect(prepareFireInputs(exampleInputs, ownWithMortgage)).toMatchObject({
      valid: false,
      errors: expect.arrayContaining([
        expect.objectContaining({ path: 'debts[0].currentPrincipalBalance' }),
      ]),
    })
  })

  it('maps Household edits while retaining unexposed assumptions', () => {
    const prepared = prepareFireInputs(exampleInputs, {
      ...householdDraftFromInputs(exampleInputs),
      asOfDate: '2027-01-15',
      relationshipStatus: 'single',
      yourHome: 'renting',
    })

    expect(prepared.valid).toBe(true)
    if (!prepared.valid) return
    expect(prepared.inputs).toMatchObject({
      asOfDate: '2027-01-15',
      household: {
        relationshipStatus: 'single',
        homeownership: 'nonHomeowner',
        assumeAgePensionResidenceEligible: true,
      },
      assumptions: exampleInputs.assumptions,
      nonSuper: {
        balance: exampleInputs.nonSuper.balance,
        ownershipShareByPerson: { you: 1 },
        futureAdditionsOwnershipShareByPerson: { you: 1 },
      },
    })
    expect(prepared.inputs.people.map(({ id }) => id)).toEqual(['you'])
    expect(exampleInputs.people.map(({ id }) => id)).toEqual(['you', 'partner'])
  })

  it('maps future additions to Joint 50/50 for a couple with a 70/30 current split', () => {
    const draft = householdDraftFromInputs(exampleInputs)
    draft.nonSuperOwnershipShareForPrimaryPerson = '70'
    const prepared = prepareFireInputs(exampleInputs, draft)

    expect(prepared.valid).toBe(true)
    if (!prepared.valid) return
    expect(prepared.inputs.nonSuper.ownershipShareByPerson.you).toBe(0.7)
    expect(prepared.inputs.nonSuper.ownershipShareByPerson.partner).toBeCloseTo(0.3, 15)
    expect(prepared.inputs.nonSuper.futureAdditionsOwnershipShareByPerson).toEqual({ you: 0.5, partner: 0.5 })
  })

  it('represents an incomplete date as draft validation rather than domain data', () => {
    const prepared = prepareFireInputs(exampleInputs, {
      ...householdDraftFromInputs(exampleInputs),
      asOfDate: '',
    })

    expect(prepared).toEqual({
      valid: false,
      errors: [
        {
          code: 'INVALID_DATE',
          path: 'asOfDate',
          message: 'Enter an as-of date.',
        },
      ],
    })
  })

  it('returns structured engine validation errors for a complete invalid date', () => {
    const prepared = prepareFireInputs(exampleInputs, {
      ...householdDraftFromInputs(exampleInputs),
      asOfDate: '1980-01-01',
    })

    expect(prepared.valid).toBe(false)
    if (prepared.valid) return
    expect(prepared.errors.map(({ code }) => code)).toContain(
      'DOB_AFTER_AS_OF_DATE',
    )
  })

  it('retains dormant strategy values while passing zero when strategies are off', () => {
    const draft = householdDraftFromInputs(exampleInputs)
    draft.extraSuperContributionsEnabled = false
    draft.additionalWorkEnabled = false
    draft.assumptions.additionalWorkAfterFireMonths = '12'
    const prepared = prepareFireInputs(exampleInputs, draft)
    expect(prepared.valid).toBe(true)
    if (!prepared.valid) return
    expect(draft.people.map(({ annualSalarySacrifice }) => annualSalarySacrifice)).toEqual(['10000', '5000'])
    expect(prepared.inputs.people.map(({ annualSalarySacrifice }) => annualSalarySacrifice)).toEqual([0, 0])
    expect(prepared.inputs.assumptions.additionalWorkAfterFireMonths).toBe(0)
  })

  it('restores retained strategy values when enabled', () => {
    const draft = householdDraftFromInputs(exampleInputs)
    draft.additionalWorkEnabled = true
    draft.assumptions.additionalWorkAfterFireMonths = '12'
    const prepared = prepareFireInputs(exampleInputs, draft)
    expect(prepared.valid).toBe(true)
    if (!prepared.valid) return
    expect(prepared.inputs.people.map(({ annualSalarySacrifice }) => annualSalarySacrifice)).toEqual([10_000, 5_000])
    expect(prepared.inputs.assumptions.additionalWorkAfterFireMonths).toBe(12)
  })

  it('maps the shared Division 293 source to every active person', () => {
    const draft = householdDraftFromInputs(exampleInputs)
    draft.division293PaymentSource = 'super'
    const prepared = prepareFireInputs(exampleInputs, draft)
    expect(prepared.valid).toBe(true)
    if (!prepared.valid) return
    expect(prepared.inputs.people.map(({ division293PaymentSource }) => division293PaymentSource)).toEqual(['super', 'super'])
  })

  it('uses the per-person bonus super choice for current-year headroom', () => {
    const draft = householdDraftFromInputs(exampleInputs)
    draft.people[0]!.annualSalaryExcludingSuper = '221000'
    draft.people[0]!.annualBonus = '39865'
    draft.people[0]!.annualSalarySacrifice = '0'
    draft.people[0]!.bonusQualifiesForSuper = false
    expect(maximumModelledExtraContributionForDraftPerson(draft, 0)).toBe(5_980)

    const prepared = prepareFireInputs(exampleInputs, draft)
    expect(prepared.valid).toBe(true)
    if (!prepared.valid) return
    expect(prepared.inputs.people[0]!.bonusQualifiesForSuper).toBe(false)

    draft.people[0]!.bonusQualifiesForSuper = true
    expect(maximumModelledExtraContributionForDraftPerson(draft, 0)).toBeCloseTo(1_196.2, 10)
  })

  it('rejects an enabled contribution above the maximum without clamping the draft', () => {
    const draft = householdDraftFromInputs(exampleInputs)
    draft.people[0]!.annualSalarySacrifice = '20000'
    const prepared = prepareFireInputs(exampleInputs, draft)
    expect(prepared.valid).toBe(false)
    if (prepared.valid) return
    expect(prepared.errors).toContainEqual(expect.objectContaining({
      code: 'CONCESSIONAL_CONTRIBUTION_EXCEEDS_MODELLED_MAXIMUM',
      path: 'people[0].annualSalarySacrifice',
      message: 'Enter up to $15,100 per year. Carry-forward concessional cap amounts are not included.',
    }))
    expect(draft.people[0]!.annualSalarySacrifice).toBe('20000')
  })

  it('accepts a fractional maximum contribution rounded down to cents', () => {
    const draft = householdDraftFromInputs(exampleInputs)
    const person = draft.people[0]!
    person.annualSalaryExcludingSuper = '86882.72'
    person.employerSuperRate = '20'
    const maximum = maximumModelledExtraContributionForDraftPerson(draft, 0)!
    expect(maximum).toBeCloseTo(15_123.456, 8)

    person.annualSalarySacrifice = contributionDraftAtMaximum(maximum)
    expect(person.annualSalarySacrifice).toBe('15123.45')
    expect(prepareFireInputs(exampleInputs, draft)).toMatchObject({ valid: true })
    expect(contributionDraftAtMaximum(100)).toBe('100')
    expect(contributionDraftAtMaximum(0.29)).toBe('0.29')
  })

  it('rounds down the maximum in the above-limit contribution error', () => {
    const draft = householdDraftFromInputs(exampleInputs)
    const person = draft.people[0]!
    person.annualSalaryExcludingSuper = '86880.05'
    person.employerSuperRate = '20'
    person.annualSalarySacrifice = '20000'
    expect(maximumModelledExtraContributionForDraftPerson(draft, 0)).toBeCloseTo(15_123.99, 8)

    expect(prepareFireInputs(exampleInputs, draft)).toMatchObject({
      valid: false,
      errors: [expect.objectContaining({
        code: 'CONCESSIONAL_CONTRIBUTION_EXCEEDS_MODELLED_MAXIMUM',
        path: 'people[0].annualSalarySacrifice',
        message: 'Enter up to $15,123 per year. Carry-forward concessional cap amounts are not included.',
      })],
    })
  })
})
