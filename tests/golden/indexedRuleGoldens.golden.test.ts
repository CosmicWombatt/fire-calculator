import { describe, expect, it, vi } from 'vitest'

import { calculateFirePlan } from '../../src/model/calculateFirePlan'
import { australianFinancialYearEnding } from '../../src/model/progressiveInvestmentTax'
import * as pension from '../../src/pension/calculateAgePension'
import { createProjectedAustralianRuleRepository } from '../../src/rules/continuation'
import type { RuleResolution } from '../../src/rules/repository'
import * as contributions from '../../src/super/calculateContributions'
import * as retirementPhase from '../../src/super/retirementPhase'
import type { FireInputs, ISODate } from '../../src/types/inputs'

function inputs({
  dateOfBirth, superBalance, salary, balance, annualExpenses, targetAge,
  additionalWorkAfterFireMonths, assumeAgePensionResidenceEligible,
}: {
  dateOfBirth: ISODate
  superBalance: number
  salary: number
  balance: number
  annualExpenses: number
  targetAge: number
  additionalWorkAfterFireMonths: number
  assumeAgePensionResidenceEligible: boolean
}): FireInputs {
  return {
    asOfDate: '2026-08-01',
    household: { relationshipStatus: 'single', homeownership: 'homeowner', assumeAgePensionResidenceEligible },
    assumptions: {
      inflation: 0.03,
      nonSuperNominalReturnAfterFeesBeforeTax: 0,
      superNominalReturnAfterFeesBeforeTax: 0,
      incomeReturnShare: 0,
      frankingCreditRate: 0,
      targetAge,
      targetEndingBalanceReal: 0,
      retirementCashReserveMonths: 0,
      additionalWorkAfterFireMonths,
    },
    people: [{
      id: 'p',
      dateOfBirth,
      superBalance,
      annualSalaryExcludingSuper: salary,
      annualBonus: 0,
      annualSalarySacrifice: 0,
      annualTaxDeductions: 0,
      bonusQualifiesForSuper: false,
    }],
    nonSuper: {
      balance,
      ownershipShareByPerson: { p: 1 },
      futureAdditionsOwnershipShareByPerson: { p: 1 },
    },
    expenses: [{ id: 'living', name: 'Living', annualAmount: annualExpenses }],
    debts: [],
  }
}

function recordingRepository() {
  const base = createProjectedAustralianRuleRepository(0.03)
  const dates = new WeakMap<object, ISODate>()

  function record<T extends object>(resolve: (date: ISODate) => RuleResolution<T>) {
    const cache = new Map<ISODate, RuleResolution<T>>()
    return (date: ISODate): RuleResolution<T> => {
      const cached = cache.get(date)
      if (cached !== undefined) return cached

      const resolution = resolve(date)
      if (resolution.status === 'missing') {
        cache.set(date, resolution)
        return resolution
      }
      // Explicit rule objects can be shared across dates. Give each date its own identity.
      const recorded = { ...resolution, value: { ...resolution.value } }
      dates.set(recorded.value, date)
      cache.set(date, recorded)
      return recorded
    }
  }

  return {
    rules: {
      resolveTax: base.resolveTax,
      resolveMedicare: base.resolveMedicare,
      resolveSuper: record(base.resolveSuper),
      resolvePension: record(base.resolvePension),
    },
    dateOf(value: object, call: string): ISODate {
      const date = dates.get(value)
      if (date === undefined) throw new Error(`No recorded rule date for ${call}`)
      return date
    },
  }
}

describe('MODEL §23.3 indexed rule goldens', () => {
  it('23.3.47: a working high earner uses the AWOTE-indexed caps and the CPI-indexed transfer balance cap', () => {
    const { rules, dateOf } = recordingRepository()
    const contribute = vi.spyOn(contributions, 'calculateContributions')
    const commence = vi.spyOn(retirementPhase, 'calculateRetirementPhaseCommencement')
    try {
      const plan = calculateFirePlan(inputs({
        dateOfBirth: '1966-02-01',
        superBalance: 2_400_000,
        salary: 500_000,
        balance: 600_000,
        annualExpenses: 100_000,
        targetAge: 64,
        additionalWorkAfterFireMonths: 36,
        assumeAgePensionResidenceEligible: false,
      }), { rules })
      expect(plan).toMatchObject({
        projectionEndDate: '2030-02-01',
        financialIndependenceDate: '2026-08-01',
        fireDate: '2029-08-01',
      })

      // From 30 June 2027, compound the $32,500 cap at 4.2% each July and
      // round down in $2,500 steps. Divide the rounded cap by 12% and round
      // down to $10 for the MCB. Employer SG is 12% of the MCB in these calls.
      const expectedByYear = new Map([
        [2027, { cap: 32_500, mcb: 270_830, employer: 32_499.6 }],
        [2028, { cap: 32_500, mcb: 270_830, employer: 32_499.6 }],
        [2029, { cap: 35_000, mcb: 291_660, employer: 34_999.2 }],
        [2030, { cap: 35_000, mcb: 291_660, employer: 34_999.2 }],
      ])
      const observedByYear = new Map<number, Array<{ date: ISODate; cap: number; mcb: number; employer: number }>>()
      for (const [index, [, superRules]] of contribute.mock.calls.entries()) {
        const date = dateOf(superRules, `calculateContributions call ${index}`)
        const run = contribute.mock.results[index]!
        expect(run.type, date).toBe('return')
        const result = run.value as contributions.SuperContributionResult
        if (result.qualifyingEarnings <= 291_660) continue

        const year = australianFinancialYearEnding(date)
        const observed = observedByYear.get(year) ?? []
        observed.push({
          date,
          cap: superRules.generalConcessionalCap.value,
          mcb: superRules.maximumContributionBase.value,
          employer: result.employerContribution,
        })
        observedByYear.set(year, observed)
        expect(result.capExcess, date).toBe(0)
      }
      expect(new Set(observedByYear.keys())).toEqual(new Set(expectedByYear.keys()))
      for (const [year, expected] of expectedByYear) {
        for (const { date, cap, mcb, employer } of observedByYear.get(year)!) {
          expect(cap, date).toBeCloseTo(expected.cap, 6)
          expect(mcb, date).toBeCloseTo(expected.mcb, 6)
          expect(employer, date).toBeCloseTo(expected.employer, 6)
        }
      }

      // $2,100,000 × 1.03³ rounds down to $2,200,000 in $100,000 steps.
      const commencedDates = new Set<ISODate>()
      let sawFullIndexedTransfer = false
      for (const [index, [input, superRules]] of commence.mock.calls.entries()) {
        const date = dateOf(superRules, `calculateRetirementPhaseCommencement call ${index}`)
        const retirementDate = input.householdRetirementDate
        if (retirementDate !== '2026-08-01' && retirementDate !== '2029-08-01') continue

        const run = commence.mock.results[index]!
        expect(run.type, date).toBe('return')
        const result = run.value as retirementPhase.RetirementPhaseCommencementResult
        expect(result.status, date).toBe('calculated')
        if (result.status !== 'calculated') throw new Error(`Retirement phase did not commence on ${date}`)

        commencedDates.add(retirementDate)
        const cap = retirementDate === '2029-08-01' ? 2_200_000 : 2_100_000
        if (retirementDate === '2029-08-01') {
          expect(superRules.generalTransferBalanceCap.value, date).toBeCloseTo(cap, 6)
        }
        expect(result.transferBalanceCapApplied, date).toBeCloseTo(cap, 6)

        // Funding-gap trials can start with less eligible super than the cap.
        const opening = Math.min(input.eligibleSuper, cap)
        const context = `${date} (eligible super ${input.eligibleSuper})`
        expect(result.retirementPhaseOpeningBalance, context).toBeCloseTo(opening, 6)
        expect(result.remainingAccumulationSuper, context).toBeCloseTo(input.eligibleSuper - opening, 6)
        if (retirementDate === '2029-08-01' && input.eligibleSuper > cap) {
          expect(result.remainingAccumulationSuper, context).toBeGreaterThan(0)
          sawFullIndexedTransfer = true
        }
      }
      expect(commencedDates).toEqual(new Set(['2026-08-01', '2029-08-01']))
      expect(sawFullIndexedTransfer, '2029-08-01 must include a full-cap transfer with super left in accumulation').toBe(true)

      const wage = { status: 'indexed', proxy: 'national_wage', adjustmentsApplied: 3 }
      const cpi = { status: 'indexed', proxy: 'cpi', adjustmentsApplied: 3 }
      const held = { status: 'held' }
      expect(plan.ruleSetSummary).toMatchObject({
        asOf: { super: { values: { generalTransferBalanceCap: { status: 'explicit' } } } },
        projectionEnd: {
          super: {
            values: {
              generalConcessionalCap: wage,
              maximumContributionBase: wage,
              generalTransferBalanceCap: cpi,
              division296LargeBalanceThreshold: cpi,
              division293Threshold: held,
              sgRate: held,
            },
          },
        },
      })
      const warningCodes = plan.warnings.map(({ code }) => code)
      expect(warningCodes).toContain('RULES_PROJECTED_BEYOND_KNOWN_HORIZON')
      expect(warningCodes).not.toContain('UNSUPPORTED_RULE_INDEXATION')
    } finally {
      commence.mockRestore()
      contribute.mockRestore()
    }
  })

  it('23.3.H1: an Age Pensioner over 8.5 years is paid on CPI-indexed thresholds and the approximated maximum rate', () => {
    const { rules, dateOf } = recordingRepository()
    const assess = vi.spyOn(pension, 'calculateAgePension')
    try {
      const plan = calculateFirePlan(inputs({
        dateOfBirth: '1960-02-01',
        superBalance: 0,
        salary: 0,
        balance: 500_000,
        annualExpenses: 40_000,
        targetAge: 75,
        additionalWorkAfterFireMonths: 0,
        assumeAgePensionResidenceEligible: true,
      }), { rules })
      expect(plan).toMatchObject({ projectionEndDate: '2035-02-01', fireDate: '2026-08-01' })

      // Thresholds compound at 3% for 0, 1, 5 or 8 July steps, then round
      // to the nearest $250, $2 and $200 respectively. The maximum compounds
      // from $1,237.70 at 3% per year, with 1, 10 or 16 half-year steps.
      const pensionByDate = new Map<ISODate, readonly [number, number, number, number]>([
        ['2027-02-28', [333_000, 226, 66_800, 1_237.70]],
        ['2027-03-31', [333_000, 226, 66_800, 1_256.1283090114641]],
        ['2027-08-31', [343_000, 232, 68_800, 1_256.1283090114641]],
        ['2031-10-31', [386_000, 262, 77_400, 1_434.8335217611102]],
        ['2035-01-31', [421_750, 286, 84_600, 1_567.881329733453]],
      ])
      const observedDates = new Set<ISODate>()
      for (const [index, [, pensionRules]] of assess.mock.calls.entries()) {
        const date = dateOf(pensionRules, `calculateAgePension call ${index}`)
        const run = assess.mock.results[index]!
        expect(run.type, date).toBe('return')
        const result = run.value as pension.AgePensionResult
        const expected = pensionByDate.get(date)
        if (result.eligiblePersonCount !== 1 || expected === undefined) continue

        observedDates.add(date)
        const [assetThreshold, incomeFreeArea, deemingThreshold, maximumRate] = expected
        expect(pensionRules.assetThresholds.value.homeowner.single, date).toBe(assetThreshold)
        expect(pensionRules.incomeFreeAreasPerFortnight.value.single, date).toBe(incomeFreeArea)
        expect(pensionRules.deemingThresholds.value.single, date).toBe(deemingThreshold)
        expect(pensionRules.maximumPensionPerFortnight.value.single, date).toBeCloseTo(maximumRate, 9)
        expect(result.assetThresholdNominal, date).toBe(assetThreshold)
        expect(result.incomeFreeAreaPerFortnightNominal, date).toBe(incomeFreeArea)
        expect(result.maximumPensionPerFortnightNominal, date).toBeCloseTo(maximumRate, 9)

        const assets = result.assessableAssets.totalAssessableAssetsNominal
        const deemed = Math.min(assets, deemingThreshold) * 0.0175
          + Math.max(0, assets - deemingThreshold) * 0.0375
        const incomeReduction = Math.max(0, deemed / 26 - incomeFreeArea) * 0.5
        const assetsReduction = Math.max(0, assets - assetThreshold) * 3 / 1_000
        const payable = Math.max(0, maximumRate - Math.max(incomeReduction, assetsReduction))
        expect(result.pensionPayablePerFortnightNominal, date).toBeCloseTo(payable, 6)
        expect(result.pensionPayablePerFortnightNominal, date).toBeGreaterThan(0)
      }
      expect(observedDates).toEqual(new Set(pensionByDate.keys()))

      expect(plan.warnings.map(({ code }) => code)).toContain('AGE_PENSION_RATE_INDEXATION_APPROXIMATED')
      const cpi = { status: 'indexed', proxy: 'cpi', adjustmentsApplied: 8 }
      const held = { status: 'held' }
      const indexed = { status: 'indexed', adjustmentsApplied: 8 }
      expect(plan.ruleSetSummary).toMatchObject({
        projectionEnd: {
          pension: {
            values: {
              assetThresholds: cpi,
              incomeFreeAreasPerFortnight: cpi,
              deemingThresholds: cpi,
              maximumPensionPerFortnight: { status: 'approximated', adjustmentsApplied: 16 },
              lowerDeemingRate: held,
              upperDeemingRate: held,
              incomeTaperPerDollarByEligiblePerson: held,
              assetTaperPerFortnightPerThousandByEligiblePerson: held,
              agePensionAge: held,
            },
          },
          super: {
            values: {
              generalConcessionalCap: indexed,
              generalTransferBalanceCap: indexed,
            },
          },
        },
      })

      // The rule summary resolves the projection-end month through the same
      // recording repository, so this is the cached resolution the plan used.
      // 8 July steps: $32,500 × 1.042⁸ = $45,167.40 rounds down to $45,000
      // ($375,000 MCB at 12%); $2,100,000 × 1.03⁸ = $2,660,217.17 rounds down
      // to $2,600,000.
      const endSuper = rules.resolveSuper(plan.projectionEndDate)
      if (endSuper.status === 'missing') throw new Error('No super rules at projection end')
      expect(endSuper.value.generalConcessionalCap.value).toBe(45_000)
      expect(endSuper.value.maximumContributionBase.value).toBe(375_000)
      expect(endSuper.value.generalTransferBalanceCap.value).toBe(2_600_000)
    } finally {
      assess.mockRestore()
    }
  })
})
