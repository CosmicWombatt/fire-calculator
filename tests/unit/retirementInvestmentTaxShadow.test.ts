import { describe, expect, it } from 'vitest'
import { addCalendarMonths } from '../../src/model/dates'
import { calculateProgressiveInvestmentTaxYtd } from '../../src/model/progressiveInvestmentTax'
import {
  settleRetirementInvestmentTaxShadowMonth,
  type RetirementInvestmentTaxShadowMonth,
  type RetirementInvestmentTaxState,
} from '../../src/model/retirementInvestmentTaxShadow'
import {
  simulateRetirement,
  type RetirementSimulationOptions,
} from '../../src/model/retirementSimulation'
import { medicareRules2026_27 } from '../../src/rules/medicare/2026-27'
import { australianRuleRepository } from '../../src/rules/repository'
import { residentIncomeTaxRules2026_27 } from '../../src/rules/tax/2026-27'
import type { FireInputs, ISODate, PersonInputs } from '../../src/types/inputs'

const taxRules = residentIncomeTaxRules2026_27
const medicareRules = medicareRules2026_27

function annualReturnForMonthlyRate(monthlyRate: number): number {
  return (1 + monthlyRate) ** 12 - 1
}

function settle(args: {
  month: ISODate
  balances?: Readonly<Record<string, number>>
  personIds?: readonly string[]
  relationshipStatus?: 'single' | 'couple'
  monthlyGrossReturnRate?: number
  incomeReturnShare?: number
  frankingCreditRate?: number
  previousState?: RetirementInvestmentTaxState
}): RetirementInvestmentTaxShadowMonth {
  const personIds = args.personIds ?? ['owner']
  return settleRetirementInvestmentTaxShadowMonth({
    month: args.month,
    personIds,
    relationshipStatus: args.relationshipStatus ?? 'single',
    openingNonSuperBalanceByPersonNominal:
      args.balances ?? { owner: 100_000 },
    annualNominalReturnAfterFeesBeforeTax: annualReturnForMonthlyRate(
      args.monthlyGrossReturnRate ?? 0.01,
    ),
    incomeReturnShare: args.incomeReturnShare ?? 1,
    frankingCreditRate: args.frankingCreditRate ?? 0,
    previousState: args.previousState,
    taxRules,
    medicareRules,
  })
}

function runMonths(
  start: ISODate,
  count: number,
  args: Omit<Parameters<typeof settle>[0], 'month' | 'previousState'> = {},
): RetirementInvestmentTaxShadowMonth[] {
  const months: RetirementInvestmentTaxShadowMonth[] = []
  let previousState: RetirementInvestmentTaxState | undefined
  for (let index = 0; index < count; index += 1) {
    const result = settle({
      ...args,
      month: addCalendarMonths(start, index),
      previousState,
    })
    months.push(result)
    previousState = result.state
  }
  return months
}

describe('retirement progressive investment-tax shadow', () => {
  it('generates owner income and franking from actual owner opening balances', () => {
    const result = settle({
      month: '2026-08-01',
      personIds: ['high', 'low'],
      balances: { high: 900_000, low: 100_000 },
      relationshipStatus: 'couple',
      monthlyGrossReturnRate: 0.01,
      incomeReturnShare: 0.4,
      frankingCreditRate: 0.25,
    })

    expect(result.byPerson.high!.cashOrdinaryInvestmentIncomeNominal).toBeCloseTo(3_600, 10)
    expect(result.byPerson.low!.cashOrdinaryInvestmentIncomeNominal).toBeCloseTo(400, 10)
    expect(result.byPerson.high!.frankingCreditsNominal).toBeCloseTo(900, 10)
    expect(result.byPerson.low!.frankingCreditsNominal).toBeCloseTo(100, 10)
    expect(result.grossedUpInvestmentIncomeNominal).toBeCloseTo(5_000, 10)
    expect(result.monthlyOrdinaryIncomeRate).toBeCloseTo(0.004, 14)
    expect(result.monthlyCapitalReturnRate).toBeCloseTo(0.006, 14)
    expect(result.monthlyOrdinaryIncomeRate + result.monthlyCapitalReturnRate).toBeCloseTo(
      result.monthlyGrossReturnRate,
      14,
    )
  })

  it('floors ordinary income and franking at zero for a negative normal return', () => {
    const result = settle({
      month: '2026-08-01',
      monthlyGrossReturnRate: -0.01,
      incomeReturnShare: 0.35,
      frankingCreditRate: 0.3,
    })

    expect(result.monthlyGrossReturnRate).toBeCloseTo(-0.01, 14)
    expect(result.monthlyOrdinaryIncomeRate).toBe(0)
    expect(result.monthlyCapitalReturnRate).toBeCloseTo(-0.01, 14)
    expect(result.cashOrdinaryInvestmentIncomeNominal).toBe(0)
    expect(result.frankingCreditsNominal).toBe(0)
    expect(result.grossedUpInvestmentIncomeNominal).toBe(0)
    expect(result.monthlyProgressiveTaxSettlementNominal).toBe(0)
  })

  it('settles cumulatively and changes monthly tax when YTD income crosses thresholds', () => {
    const monthlyRate = 0.01
    const balance = 2_000 / monthlyRate
    const months = runMonths('2026-07-01', 12, {
      balances: { owner: balance },
      monthlyGrossReturnRate: monthlyRate,
      frankingCreditRate: 0.25,
    })

    expect(months[0]!.grossedUpInvestmentIncomeNominal).toBeCloseTo(2_500, 10)
    expect(months[0]!.monthlyProgressiveTaxSettlementNominal).toBeCloseTo(-500, 10)
    expect(months[9]!.monthlyProgressiveTaxSettlementNominal).not.toBeCloseTo(-500, 10)
    expect(months[11]!.byPerson.owner!.grossedUpInvestmentIncomeYtd).toBeCloseTo(30_000, 8)
    expect(months[11]!.byPerson.owner!.frankingCreditsYtd).toBeCloseTo(6_000, 8)
    expect(months[11]!.cumulativeNetInvestmentTaxNominal).toBeCloseTo(-4_731.1, 8)
    const annual = calculateProgressiveInvestmentTaxYtd({
      people: [{ personId: 'owner', taxableNonInvestmentIncomeYtd: 0, grossedUpInvestmentIncomeYtd: 30_000, frankingCreditsYtd: 6_000, deductibleInterestYtd: 0 }],
      relationshipStatus: 'single',
      taxRules,
      medicareRules,
    })
    expect(months[11]!.cumulativeNetInvestmentTaxNominal).toBeCloseTo(
      annual.cumulativeNetInvestmentTaxNominal,
      8,
    )
    expect(months.reduce((sum, month) => sum + month.monthlyProgressiveTaxSettlementNominal, 0)).toBeCloseTo(
      months[11]!.cumulativeNetInvestmentTaxNominal,
      10,
    )
    console.log('RETIREMENT_TAX_FULL_FY_TRACE', JSON.stringify(months.map((month, index) => ({
      month: addCalendarMonths('2026-07-01', index),
      monthlyGrossedIncome: month.grossedUpInvestmentIncomeNominal,
      ytdGrossedIncome: month.byPerson.owner!.grossedUpInvestmentIncomeYtd,
      ytdFranking: month.byPerson.owner!.frankingCreditsYtd,
      monthlySettlement: month.monthlyProgressiveTaxSettlementNominal,
      cumulativeTax: month.cumulativeNetInvestmentTaxNominal,
    }))))
  })

  it.each([
    ['August', '2026-08-01', 12, 11],
    ['January', '2027-01-01', 7, 6],
    ['May', '2027-05-01', 3, 2],
  ] as const)('starts %s retirement with zero YTD history and resets in July', (_label, start, count, julyIndex) => {
    const months = runMonths(start, count)
    const first = months[0]!
    const july = months[julyIndex]!

    expect(first.byPerson.owner!.grossedUpInvestmentIncomeYtd).toBeCloseTo(
      first.grossedUpInvestmentIncomeNominal,
      12,
    )
    expect(july.financialYearEnding).toBe(2028)
    expect(july.byPerson.owner!.grossedUpInvestmentIncomeYtd).toBeCloseTo(
      july.grossedUpInvestmentIncomeNominal,
      12,
    )
    expect(july.byPerson.owner!.frankingCreditsYtd).toBeCloseTo(
      july.frankingCreditsNominal,
      12,
    )
    expect(july.byPerson.owner!.deductibleInterestYtd).toBe(0)
  })

  it('taxes asymmetric couples independently and supports a 50/50 ledger', () => {
    const asymmetric = runMonths('2026-07-01', 12, {
      personIds: ['high', 'low'],
      balances: { high: 400_000, low: 50_000 },
      relationshipStatus: 'couple',
      monthlyGrossReturnRate: 0.01,
    }).at(-1)!
    const equal = settle({
      month: '2026-08-01',
      personIds: ['a', 'b'],
      balances: { a: 100_000, b: 100_000 },
      relationshipStatus: 'couple',
      monthlyGrossReturnRate: 0.01,
    })

    expect(asymmetric.byPerson.high!.grossedUpInvestmentIncomeYtd).toBeCloseTo(48_000, 8)
    expect(asymmetric.byPerson.low!.grossedUpInvestmentIncomeYtd).toBeCloseTo(6_000, 8)
    expect(asymmetric.byPerson.high!.cumulativeNetInvestmentTaxNominal).toBeGreaterThan(0)
    expect(asymmetric.byPerson.low!.cumulativeNetInvestmentTaxNominal).toBe(0)
    expect(asymmetric.cumulativeNetInvestmentTaxNominal).toBeCloseTo(
      asymmetric.byPerson.high!.cumulativeNetInvestmentTaxNominal +
        asymmetric.byPerson.low!.cumulativeNetInvestmentTaxNominal,
      12,
    )
    expect(equal.byPerson.a).toEqual(equal.byPerson.b)
  })

  it('isolates repeated and sequential candidate tax state', () => {
    const firstA = runMonths('2026-08-01', 4)
    const secondA = runMonths('2026-08-01', 4)
    const candidateB = runMonths('2027-01-01', 1)
    const freshB = settle({ month: '2027-01-01' })

    expect(secondA).toEqual(firstA)
    expect(candidateB[0]).toEqual(freshB)
    expect(candidateB[0]!.byPerson.owner!.grossedUpInvestmentIncomeYtd).toBeCloseTo(
      candidateB[0]!.grossedUpInvestmentIncomeNominal,
      12,
    )
  })
})

function person(id: string): PersonInputs {
  return {
    id,
    dateOfBirth: '1960-01-01',
    superBalance: 0,
    annualSalaryExcludingSuper: 0,
    annualBonus: 0,
    annualSalarySacrifice: 0,
    annualTaxDeductions: 0,
    bonusQualifiesForSuper: false,
  }
}

function simulationOptions(
  balances: Readonly<Record<string, number>> = { owner: 100_000 },
): RetirementSimulationOptions {
  const people = Object.keys(balances).map(person)
  const total = Object.values(balances).reduce((sum, balance) => sum + balance, 0)
  const inputs: FireInputs = {
    asOfDate: '2026-08-01',
    household: { relationshipStatus: people.length === 1 ? 'single' : 'couple', homeownership: 'homeowner', assumeAgePensionResidenceEligible: false },
    assumptions: { inflation: 0.025, nonSuperNominalReturnAfterFeesBeforeTax: 0.08, superNominalReturnAfterFeesBeforeTax: 0.06, incomeReturnShare: 0.5, frankingCreditRate: 0.3, targetAge: 70, targetEndingBalanceReal: 0, retirementCashReserveMonths: 0, additionalWorkAfterFireMonths: 0 },
    people,
    nonSuper: {
      balance: total,
      ownershipShareByPerson: Object.fromEntries(people.map(({ id }) => [id, 1 / people.length])),
      futureAdditionsOwnershipShareByPerson: Object.fromEntries(people.map(({ id }) => [id, 1 / people.length])),
    },
    expenses: [],
    debts: [],
  }
  return {
    inputs,
    retirementStartDate: '2026-08-01',
    projectionEndDate: '2026-08-01',
    startingState: {
      nonSuperInvestmentsBalanceNominal: total,
      nonSuperBalanceByPersonNominal: balances,
      people: people.map(({ id }) => ({ personId: id, accumulationSuperBalanceNominal: 0, retirementPhaseSuperBalanceNominal: 0, retirementPhaseCommenced: false })),
      debts: [],
    },
    rules: australianRuleRepository,
  }
}

describe('retirement simulation shadow integration', () => {
  it.each(['legacy_effective_return', 'person_progressive_ytd'] as const)(
    'applies a negative return without investment tax in %s mode',
    (nonSuperTaxation) => {
      const options = simulationOptions()
      options.inputs.assumptions.nonSuperNominalReturnAfterFeesBeforeTax = -0.10
      options.nonSuperTaxation = nonSuperTaxation
      const month = simulateRetirement(options).months[0]!
      const settlement = month.progressiveInvestmentTax ?? month.progressiveInvestmentTaxShadow

      expect(settlement).not.toBeNull()
      expect(settlement?.monthlyCapitalReturnRate).toBe(0.9 ** (1 / 12) - 1)
      expect(settlement?.cashOrdinaryInvestmentIncomeNominal).toBe(0)
      expect(settlement?.frankingCreditsNominal).toBe(0)
      expect(settlement?.monthlyProgressiveTaxSettlementNominal).toBe(0)
      expect(month.nonSuperInvestmentTaxDragNominal).toBe(0)
      expect(month.nonSuperInvestmentReturnNominal).toBeCloseTo(100_000 * (0.9 ** (1 / 12) - 1), 10)
    },
  )

  it('exposes diagnostics without applying the settlement to production balances', () => {
    const options = simulationOptions({ high: 900_000, low: 100_000 })
    const first = simulateRetirement(options)
    const second = simulateRetirement(options)
    const month = first.months[0]!

    expect(month.progressiveInvestmentTaxShadow).not.toBeNull()
    expect(month.progressiveInvestmentTaxShadow!.byPerson.high!.openingNonSuperBalanceNominal).toBe(900_000)
    expect(month.progressiveInvestmentTaxShadow!.byPerson.low!.openingNonSuperBalanceNominal).toBe(100_000)
    expect(first).toEqual(second)
    expect(month.closingNonSuperBalanceNominal).toBeCloseTo(
      month.openingNonSuperBalanceNominal + month.nonSuperInvestmentReturnNominal,
      10,
    )
  })

  it('does not share FY state between sequential candidate simulations', () => {
    const candidateA = simulationOptions()
    candidateA.projectionEndDate = '2026-11-01'
    simulateRetirement(candidateA)

    const candidateB = simulationOptions()
    candidateB.retirementStartDate = '2027-01-01'
    candidateB.projectionEndDate = '2027-01-01'
    const afterA = simulateRetirement(candidateB)
    const fresh = simulateRetirement(candidateB)
    const shadow = afterA.months[0]!.progressiveInvestmentTaxShadow!

    expect(afterA).toEqual(fresh)
    expect(shadow.byPerson.owner!.grossedUpInvestmentIncomeYtd).toBeCloseTo(
      shadow.grossedUpInvestmentIncomeNominal,
      12,
    )
  })

  it('disables shadow settlement for every effective-return SOR rerun', () => {
    for (const scenario of ['expected', 'early_downturn', 'market_crash', 'extended_downturn'] as const) {
      const options = simulationOptions()
      options.sequenceOfReturnsScenario = scenario
      expect(simulateRetirement(options).months[0]!.progressiveInvestmentTaxShadow).toBeNull()
    }
  })

  it('quantifies shadow-versus-legacy tax without changing any closing balance', () => {
    const cases = [
      { name: 'small', balances: { owner: 50_000 }, franking: 0.3 },
      { name: 'large', balances: { owner: 5_000_000 }, franking: 0.3 },
      { name: 'asymmetric-couple', balances: { high: 900_000, low: 100_000 }, franking: 0.3 },
      { name: 'high-franking', balances: { owner: 100_000 }, franking: 0.8 },
    ] as const
    const audit = cases.map(({ name, balances, franking }) => {
      const options = simulationOptions(balances)
      options.inputs.assumptions.frankingCreditRate = franking
      options.projectionEndDate = '2027-06-01'
      const months = simulateRetirement(options).months
      const finalMonth = months.at(-1)!
      return {
        name,
        opening: months[0]!.openingNonSuperBalanceNominal,
        legacyTaxDrag: months.reduce(
          (sum, month) => sum + month.nonSuperInvestmentTaxDragNominal,
          0,
        ),
        progressiveShadowSettlement:
          finalMonth.progressiveInvestmentTaxShadow!.cumulativeNetInvestmentTaxNominal,
        closing: finalMonth.closingNonSuperBalanceNominal,
        balancesPreserved: months.every((month) =>
          Math.abs(
            month.closingNonSuperBalanceNominal -
              month.openingNonSuperBalanceNominal -
              month.nonSuperInvestmentReturnNominal,
          ) < 1e-8 * Math.max(1, month.closingNonSuperBalanceNominal),
        ),
      }
    })

    expect(audit.every(({ balancesPreserved }) => balancesPreserved)).toBe(true)
    expect(audit[0]!.progressiveShadowSettlement).not.toBeCloseTo(audit[0]!.legacyTaxDrag, 10)
    expect(Math.abs(audit[1]!.progressiveShadowSettlement)).toBeGreaterThan(
      Math.abs(audit[0]!.progressiveShadowSettlement),
    )
    expect(audit[3]!.progressiveShadowSettlement).toBeLessThan(0)
    console.log('RETIREMENT_TAX_SHADOW_AUDIT', JSON.stringify(audit))
  })
})
