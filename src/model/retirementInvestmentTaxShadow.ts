import type {
  MedicareRuleSet,
  ResidentIncomeTaxRuleSet,
} from '../rules/repository'
import type { ISODate } from '../types/inputs'
import { annualEffectiveRateToMonthly } from './returns'
import {
  australianFinancialYearEnding,
  calculateProgressiveInvestmentTaxYtd,
} from './progressiveInvestmentTax'
import type { NonSuperBalanceByPersonNominal } from './nonSuperLedger'

export interface RetirementInvestmentTaxPersonState {
  grossedUpInvestmentIncomeYtd: number
  frankingCreditsYtd: number
  taxableNonInvestmentIncomeYtd: number
  deductibleInterestYtd: number
  cumulativeNetInvestmentTaxNominal: number
}

export interface RetirementInvestmentTaxState {
  financialYearEnding: number
  byPerson: Readonly<Record<string, RetirementInvestmentTaxPersonState>>
}

export interface RetirementInvestmentTaxPersonDiagnostic {
  openingNonSuperBalanceNominal: number
  cashOrdinaryInvestmentIncomeNominal: number
  frankingCreditsNominal: number
  grossedUpInvestmentIncomeNominal: number
  grossedUpInvestmentIncomeYtd: number
  frankingCreditsYtd: number
  taxableNonInvestmentIncomeYtd: number
  deductibleInterestYtd: number
  cumulativeNetInvestmentTaxNominal: number
  monthlyProgressiveTaxSettlementNominal: number
}

export interface RetirementInvestmentTaxShadowMonth {
  financialYearEnding: number
  monthlyGrossReturnRate: number
  monthlyOrdinaryIncomeRate: number
  monthlyCapitalReturnRate: number
  byPerson: Readonly<Record<string, RetirementInvestmentTaxPersonDiagnostic>>
  cashOrdinaryInvestmentIncomeNominal: number
  frankingCreditsNominal: number
  grossedUpInvestmentIncomeNominal: number
  cumulativeNetInvestmentTaxNominal: number
  monthlyProgressiveTaxSettlementNominal: number
  state: RetirementInvestmentTaxState
}

const ZERO_PERSON_STATE: RetirementInvestmentTaxPersonState = {
  grossedUpInvestmentIncomeYtd: 0,
  frankingCreditsYtd: 0,
  taxableNonInvestmentIncomeYtd: 0,
  deductibleInterestYtd: 0,
  cumulativeNetInvestmentTaxNominal: 0,
}

export function settleRetirementInvestmentTaxShadowMonth(args: {
  month: ISODate
  personIds: readonly string[]
  relationshipStatus: 'single' | 'couple'
  openingNonSuperBalanceByPersonNominal: NonSuperBalanceByPersonNominal
  annualNominalReturnAfterFeesBeforeTax: number
  incomeReturnShare: number
  frankingCreditRate: number
  previousState?: RetirementInvestmentTaxState
  taxRules: ResidentIncomeTaxRuleSet
  medicareRules: MedicareRuleSet
}): RetirementInvestmentTaxShadowMonth {
  if (args.incomeReturnShare < 0 || args.incomeReturnShare > 1) {
    throw new RangeError('incomeReturnShare must be between 0 and 1')
  }
  if (args.frankingCreditRate < 0 || args.frankingCreditRate > 1) {
    throw new RangeError('frankingCreditRate must be between 0 and 1')
  }
  const financialYearEnding = australianFinancialYearEnding(args.month)
  const previousByPerson =
    args.previousState?.financialYearEnding === financialYearEnding
      ? args.previousState.byPerson
      : {}
  const monthlyGrossReturnRate = annualEffectiveRateToMonthly(
    args.annualNominalReturnAfterFeesBeforeTax,
  )
  const monthlyOrdinaryIncomeRate = Math.max(
    0,
    monthlyGrossReturnRate * args.incomeReturnShare,
  )
  const monthlyCapitalReturnRate =
    monthlyGrossReturnRate - monthlyOrdinaryIncomeRate

  const generatedByPerson = Object.fromEntries(args.personIds.map((personId) => {
    const openingBalance =
      args.openingNonSuperBalanceByPersonNominal[personId] ?? 0
    if (!Number.isFinite(openingBalance) || openingBalance < 0) {
      throw new RangeError(`${personId} opening non-super balance must be finite and non-negative`)
    }
    const cashOrdinaryInvestmentIncomeNominal =
      openingBalance * monthlyOrdinaryIncomeRate
    const frankingCreditsNominal =
      cashOrdinaryInvestmentIncomeNominal * args.frankingCreditRate
    return [personId, {
      openingBalance,
      cashOrdinaryInvestmentIncomeNominal,
      frankingCreditsNominal,
      grossedUpInvestmentIncomeNominal:
        cashOrdinaryInvestmentIncomeNominal + frankingCreditsNominal,
    }]
  }))

  const progressive = calculateProgressiveInvestmentTaxYtd({
    people: args.personIds.map((personId) => {
      const previous = previousByPerson[personId] ?? ZERO_PERSON_STATE
      const generated = generatedByPerson[personId]!
      return {
        personId,
        taxableNonInvestmentIncomeYtd:
          previous.taxableNonInvestmentIncomeYtd,
        grossedUpInvestmentIncomeYtd:
          previous.grossedUpInvestmentIncomeYtd +
          generated.grossedUpInvestmentIncomeNominal,
        frankingCreditsYtd:
          previous.frankingCreditsYtd + generated.frankingCreditsNominal,
        deductibleInterestYtd: previous.deductibleInterestYtd,
      }
    }),
    relationshipStatus: args.relationshipStatus,
    taxRules: args.taxRules,
    medicareRules: args.medicareRules,
  })

  const stateByPerson: Record<string, RetirementInvestmentTaxPersonState> = {}
  const byPerson: Record<string, RetirementInvestmentTaxPersonDiagnostic> = {}
  for (const personId of args.personIds) {
    const previous = previousByPerson[personId] ?? ZERO_PERSON_STATE
    const generated = generatedByPerson[personId]!
    const calculated = progressive.byPerson[personId]!
    const state: RetirementInvestmentTaxPersonState = {
      grossedUpInvestmentIncomeYtd:
        previous.grossedUpInvestmentIncomeYtd +
        generated.grossedUpInvestmentIncomeNominal,
      frankingCreditsYtd:
        previous.frankingCreditsYtd + generated.frankingCreditsNominal,
      taxableNonInvestmentIncomeYtd:
        previous.taxableNonInvestmentIncomeYtd,
      deductibleInterestYtd: previous.deductibleInterestYtd,
      cumulativeNetInvestmentTaxNominal:
        calculated.cumulativeNetInvestmentTaxNominal,
    }
    stateByPerson[personId] = state
    byPerson[personId] = {
      openingNonSuperBalanceNominal: generated.openingBalance,
      cashOrdinaryInvestmentIncomeNominal:
        generated.cashOrdinaryInvestmentIncomeNominal,
      frankingCreditsNominal: generated.frankingCreditsNominal,
      grossedUpInvestmentIncomeNominal:
        generated.grossedUpInvestmentIncomeNominal,
      ...state,
      monthlyProgressiveTaxSettlementNominal:
        state.cumulativeNetInvestmentTaxNominal -
        previous.cumulativeNetInvestmentTaxNominal,
    }
  }

  const sum = (select: (person: RetirementInvestmentTaxPersonDiagnostic) => number) =>
    Object.values(byPerson).reduce((total, person) => total + select(person), 0)
  return {
    financialYearEnding,
    monthlyGrossReturnRate,
    monthlyOrdinaryIncomeRate,
    monthlyCapitalReturnRate,
    byPerson,
    cashOrdinaryInvestmentIncomeNominal: sum(
      (person) => person.cashOrdinaryInvestmentIncomeNominal,
    ),
    frankingCreditsNominal: sum((person) => person.frankingCreditsNominal),
    grossedUpInvestmentIncomeNominal: sum(
      (person) => person.grossedUpInvestmentIncomeNominal,
    ),
    cumulativeNetInvestmentTaxNominal: sum(
      (person) => person.cumulativeNetInvestmentTaxNominal,
    ),
    monthlyProgressiveTaxSettlementNominal: sum(
      (person) => person.monthlyProgressiveTaxSettlementNominal,
    ),
    state: { financialYearEnding, byPerson: stateByPerson },
  }
}
