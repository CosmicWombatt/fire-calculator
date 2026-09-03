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
  realisedOpeningCapitalGainYtd?: number
  cumulativeOpeningCapitalGainsTaxNominal?: number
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
  realisedOpeningCapitalGainYtd?: number
  cumulativeOpeningCapitalGainsTaxNominal?: number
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
  realisedOpeningCapitalGainYtd: 0,
  cumulativeOpeningCapitalGainsTaxNominal: 0,
  cumulativeNetInvestmentTaxNominal: 0,
}

export function settleRetirementInvestmentTaxShadowMonth(args: {
  month: ISODate
  personIds: readonly string[]
  relationshipStatus: 'single' | 'couple'
  openingNonSuperBalanceByPersonNominal: NonSuperBalanceByPersonNominal
  deductibleInterestByPersonNominal?: Readonly<Record<string, number>>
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

  const generatedByPerson: Record<string, {
    openingBalance: number
    cashOrdinaryInvestmentIncomeNominal: number
    frankingCreditsNominal: number
    grossedUpInvestmentIncomeNominal: number
  }> = {}
  const progressivePeople = []
  for (const personId of args.personIds) {
    const openingBalance =
      args.openingNonSuperBalanceByPersonNominal[personId] ?? 0
    if (!Number.isFinite(openingBalance) || openingBalance < 0) {
      throw new RangeError(`${personId} opening non-super balance must be finite and non-negative`)
    }
    const cashOrdinaryInvestmentIncomeNominal =
      openingBalance * monthlyOrdinaryIncomeRate
    const frankingCreditsNominal =
      cashOrdinaryInvestmentIncomeNominal * args.frankingCreditRate
    const generated = {
      openingBalance,
      cashOrdinaryInvestmentIncomeNominal,
      frankingCreditsNominal,
      grossedUpInvestmentIncomeNominal:
        cashOrdinaryInvestmentIncomeNominal + frankingCreditsNominal,
    }
    generatedByPerson[personId] = generated
    const previous = previousByPerson[personId] ?? ZERO_PERSON_STATE
    progressivePeople.push({
      personId,
      taxableNonInvestmentIncomeYtd:
        previous.taxableNonInvestmentIncomeYtd,
      grossedUpInvestmentIncomeYtd:
        previous.grossedUpInvestmentIncomeYtd +
        generated.grossedUpInvestmentIncomeNominal,
      frankingCreditsYtd:
        previous.frankingCreditsYtd + generated.frankingCreditsNominal,
      deductibleInterestYtd:
        previous.deductibleInterestYtd +
        (args.deductibleInterestByPersonNominal?.[personId] ?? 0),
      realisedOpeningCapitalGainYtd:
        previous.realisedOpeningCapitalGainYtd ?? 0,
    })
  }

  const progressive = calculateProgressiveInvestmentTaxYtd({
    people: progressivePeople,
    relationshipStatus: args.relationshipStatus,
    taxRules: args.taxRules,
    medicareRules: args.medicareRules,
  })

  const stateByPerson: Record<string, RetirementInvestmentTaxPersonState> = {}
  const byPerson: Record<string, RetirementInvestmentTaxPersonDiagnostic> = {}
  let totalCashOrdinaryInvestmentIncomeNominal = 0
  let totalFrankingCreditsNominal = 0
  let totalGrossedUpInvestmentIncomeNominal = 0
  let totalCumulativeNetInvestmentTaxNominal = 0
  let totalMonthlyProgressiveTaxSettlementNominal = 0
  for (const personId of args.personIds) {
    const previous = previousByPerson[personId] ?? ZERO_PERSON_STATE
    const generated = generatedByPerson[personId]!
    const calculated = progressive.byPerson[personId]!
    const cumulativeOrdinaryNetInvestmentTaxNominal =
      calculated.cumulativeInvestmentIncomeTaxNominal -
      calculated.cumulativeDeductibleInterestTaxBenefitNominal
    const cumulativeOpeningCapitalGainsTaxNominal =
      previous.cumulativeOpeningCapitalGainsTaxNominal ?? 0
    const previousCumulativeOrdinaryNetInvestmentTaxNominal =
      previous.cumulativeNetInvestmentTaxNominal -
      (previous.cumulativeOpeningCapitalGainsTaxNominal ?? 0)
    const state: RetirementInvestmentTaxPersonState = {
      grossedUpInvestmentIncomeYtd:
        previous.grossedUpInvestmentIncomeYtd +
        generated.grossedUpInvestmentIncomeNominal,
      frankingCreditsYtd:
        previous.frankingCreditsYtd + generated.frankingCreditsNominal,
      taxableNonInvestmentIncomeYtd:
        previous.taxableNonInvestmentIncomeYtd,
      deductibleInterestYtd:
        previous.deductibleInterestYtd +
        (args.deductibleInterestByPersonNominal?.[personId] ?? 0),
      realisedOpeningCapitalGainYtd:
        previous.realisedOpeningCapitalGainYtd ?? 0,
      cumulativeOpeningCapitalGainsTaxNominal:
        cumulativeOpeningCapitalGainsTaxNominal,
      cumulativeNetInvestmentTaxNominal:
        cumulativeOrdinaryNetInvestmentTaxNominal +
        cumulativeOpeningCapitalGainsTaxNominal,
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
        cumulativeOrdinaryNetInvestmentTaxNominal -
        previousCumulativeOrdinaryNetInvestmentTaxNominal,
    }
    totalCashOrdinaryInvestmentIncomeNominal +=
      generated.cashOrdinaryInvestmentIncomeNominal
    totalFrankingCreditsNominal += generated.frankingCreditsNominal
    totalGrossedUpInvestmentIncomeNominal +=
      generated.grossedUpInvestmentIncomeNominal
    totalCumulativeNetInvestmentTaxNominal +=
      state.cumulativeNetInvestmentTaxNominal
    totalMonthlyProgressiveTaxSettlementNominal +=
      byPerson[personId]!.monthlyProgressiveTaxSettlementNominal
  }

  return {
    financialYearEnding,
    monthlyGrossReturnRate,
    monthlyOrdinaryIncomeRate,
    monthlyCapitalReturnRate,
    byPerson,
    cashOrdinaryInvestmentIncomeNominal:
      totalCashOrdinaryInvestmentIncomeNominal,
    frankingCreditsNominal: totalFrankingCreditsNominal,
    grossedUpInvestmentIncomeNominal:
      totalGrossedUpInvestmentIncomeNominal,
    cumulativeNetInvestmentTaxNominal:
      totalCumulativeNetInvestmentTaxNominal,
    monthlyProgressiveTaxSettlementNominal:
      totalMonthlyProgressiveTaxSettlementNominal,
    state: { financialYearEnding, byPerson: stateByPerson },
  }
}

export interface RetirementOpeningGainTaxEvaluation {
  incrementalTaxNominal: number
  incrementalTaxByPersonNominal: Readonly<Record<string, number>>
  closingState: RetirementInvestmentTaxState
}

/** Purely evaluates one sale against the current person/FY tax context. */
export function evaluateRetirementOpeningGainTax(args: {
  month: ISODate
  personIds: readonly string[]
  relationshipStatus: 'single' | 'couple'
  realisedGainByPersonNominal: Readonly<Record<string, number>>
  previousState?: RetirementInvestmentTaxState
  taxRules: ResidentIncomeTaxRuleSet
  medicareRules: MedicareRuleSet
}): RetirementOpeningGainTaxEvaluation {
  const financialYearEnding = australianFinancialYearEnding(args.month)
  const previousByPerson =
    args.previousState?.financialYearEnding === financialYearEnding
      ? args.previousState.byPerson
      : {}
  const progressive = calculateProgressiveInvestmentTaxYtd({
    people: args.personIds.map((personId) => {
      const previous = previousByPerson[personId] ?? ZERO_PERSON_STATE
      return {
        personId,
        taxableNonInvestmentIncomeYtd: previous.taxableNonInvestmentIncomeYtd,
        grossedUpInvestmentIncomeYtd: previous.grossedUpInvestmentIncomeYtd,
        frankingCreditsYtd: previous.frankingCreditsYtd,
        deductibleInterestYtd: previous.deductibleInterestYtd,
        realisedOpeningCapitalGainYtd:
          (previous.realisedOpeningCapitalGainYtd ?? 0) +
          (args.realisedGainByPersonNominal[personId] ?? 0),
      }
    }),
    relationshipStatus: args.relationshipStatus,
    taxRules: args.taxRules,
    medicareRules: args.medicareRules,
  })
  const closingByPerson: Record<string, RetirementInvestmentTaxPersonState> = {}
  const incrementalTaxByPersonNominal: Record<string, number> = {}
  for (const personId of args.personIds) {
    const previous = previousByPerson[personId] ?? ZERO_PERSON_STATE
    const calculated = progressive.byPerson[personId]!
    const realisedOpeningCapitalGainYtd =
      (previous.realisedOpeningCapitalGainYtd ?? 0) +
      (args.realisedGainByPersonNominal[personId] ?? 0)
    const previousOpeningCapitalGainsTaxNominal =
      previous.cumulativeOpeningCapitalGainsTaxNominal ?? 0
    const cumulativeOpeningCapitalGainsTaxNominal = Math.max(
      previousOpeningCapitalGainsTaxNominal,
      calculated.cumulativeOpeningCapitalGainsTaxNominal,
    )
    const cumulativeOrdinaryNetInvestmentTaxNominal =
      previous.cumulativeNetInvestmentTaxNominal -
      previousOpeningCapitalGainsTaxNominal
    closingByPerson[personId] = {
      ...previous,
      realisedOpeningCapitalGainYtd,
      cumulativeOpeningCapitalGainsTaxNominal:
        cumulativeOpeningCapitalGainsTaxNominal,
      cumulativeNetInvestmentTaxNominal:
        cumulativeOrdinaryNetInvestmentTaxNominal +
        cumulativeOpeningCapitalGainsTaxNominal,
    }
    incrementalTaxByPersonNominal[personId] =
      cumulativeOpeningCapitalGainsTaxNominal -
      previousOpeningCapitalGainsTaxNominal
  }
  return {
    incrementalTaxNominal: Object.values(
      incrementalTaxByPersonNominal,
    ).reduce((sum, value) => sum + value, 0),
    incrementalTaxByPersonNominal,
    closingState: { financialYearEnding, byPerson: closingByPerson },
  }
}
