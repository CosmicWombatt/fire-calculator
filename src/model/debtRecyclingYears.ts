import type {
  DebtRecyclingStrategyWealthSeries,
  DebtRecyclingYearRow,
} from '../types/debtRecycling'

export function buildDebtRecyclingYears(
  series: DebtRecyclingStrategyWealthSeries,
  basis: DebtRecyclingYearRow['basis'],
): DebtRecyclingYearRow[] {
  const rows: DebtRecyclingYearRow[] = []
  const real = basis === 'today'
  for (let index = 1; index < series.snapshots.length; index += 1) {
    const opening = series.snapshots[index - 1]!
    const closing = series.snapshots[index]!
    const flows = real ? closing.flowsReal : closing.flowsNominal
    if (flows === undefined) continue

    const openingAfterTaxWealth = real ? opening.afterTaxWealthReal : opening.afterTaxWealthNominal
    const closingAfterTaxWealth = real ? closing.afterTaxWealthReal : closing.afterTaxWealthNominal
    const inflationAdjustment = real
      ? (closingAfterTaxWealth - openingAfterTaxWealth) - (
        flows.cashPutIn + flows.investmentReturnBeforeTax + flows.investmentIncomeTax +
        flows.deductibleInterestTaxBenefit + flows.interestCharged + flows.realisedCgt +
        flows.changeInEmbeddedCgt
      )
      : 0

    rows.push({
      periodStart: opening.date,
      periodEnd: closing.date,
      basis,
      openingAfterTaxWealth,
      flows,
      inflationAdjustment,
      closing: {
        cashOffset: real ? closing.cashOffsetReal! : (closing.cashOffsetNominal ?? closing.recyclingPoolNominal!),
        investmentMarketValue: real ? closing.investmentMarketValueReal! : closing.investmentMarketValueNominal!,
        embeddedCgt: real ? closing.embeddedCgtTaxReal! : closing.embeddedCgtTaxNominal!,
        privateDebt: real ? closing.privateDebtReal! : (closing.privateDebtNominal ?? closing.mortgageDebtNominal!),
        deductibleDebt: real ? closing.deductibleDebtReal! : (closing.deductibleDebtNominal ?? 0),
        afterTaxWealth: closingAfterTaxWealth,
      },
      todayDollarFactorAtPeriodEnd: closing.todayDollarFactorAtPeriodEnd!,
    })
  }
  return rows
}
