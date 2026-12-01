import type { FireInputs } from '../../engine'

export function importantAssumptionLines(inputs: FireInputs | null): string[] {
  const hasRetirementReserve = (inputs?.assumptions.retirementCashReserveMonths ?? 0) > 0
  const hasMortgage = inputs?.household.homeownership === 'homeowner' && inputs.debts.length > 0
  const hasDebtRecycling = inputs?.debts.some((debt) => debt.debtRecycling?.enabled === true)

  return [
    "The main retirement estimate uses your return assumptions. Sequence risk uses fixed stress scenarios and is not a probability estimate.",
    "Sequence risk scenarios keep the tax built into their returns and are not taxed again under the progressive retirement tax.",
    ...(hasRetirementReserve ? [
      "Core financial independence is calculated separately from the selected retirement cash reserve. A reserve may delay the estimated retirement date, while Sequence risk outcomes do not move it. Once used, the reserve is not topped up again.",
    ] : []),
    ...(hasMortgage ? [
      "Emergency cash is kept aside and is never used for retirement spending or the retirement cash reserve.",
    ] : []),
    "Amounts are in today's dollars, meaning future amounts converted back to today's value using your Inflation assumption, and are rounded for display.",
    "Investment tax uses simplified franking and future capital gains estimates, not tax-lot accounting. Gains already in your current investments count only through Current unrealised capital gain, if entered, and the benefit of deferring capital gains tax is not captured.",
    "The first part-year of retirement counts only investment income earned after you retire. It does not rebuild tax on salary earned earlier that year.",
    "Your deductions are one yearly total. The minimum work deduction and the Working Australians Tax Offset (WATO) are applied to it as an approximation.",
    "Income tax covers the Low Income Tax Offset (LITO), WATO, the minimum work deduction and the ordinary Medicare levy. It does not cover Medicare dependant or special exemptions, SAPTO, private health adjustments, foreign, business or rental income, or other specialist offsets, so it is not a tax-return estimate.",
    "Division 293 tax uses an approximation of the income it applies to. Tax on large super balances (Division 296) is not calculated, so very large super balances may be overstated.",
    "The transfer balance cap assumes none of it has been used before.",
    "Minimum yearly pension drawdowns from super are not modelled. They can require withdrawals above your modelled spending.",
    "Legislated values are used where known. Later, CPI-linked values are projected with Inflation and wage-linked caps with a national wage-growth proxy; other values are held at their last known amount. Published future values may differ.",
    "Not modelled: HELP/HECS, Medicare Levy Surcharge, the private health insurance rebate, Family Tax Benefit and childcare subsidy, Rent Assistance, DVA pensions, the Home Equity Access Scheme, Age Pension transitional rates and overseas agreements, defined-benefit super, transition to retirement, one partner retiring before the other, early release of super, non-concessional, downsizer and carry-forward contributions, investment property, other debts, carrying forward capital losses, tax-loss harvesting, foreign tax offsets, estate outcomes, and spending cuts after market falls.",
    "Tax on Age Pension payments is simplified, and future maximum Age Pension rates are estimated using Inflation.",
    ...(hasDebtRecycling ? [
      "Debt recycling assumes the recycled borrowing is kept in separate loan splits used only for the modelled investments. The offset reduces interest on private debt first, and on deductible debt only once private debt is fully offset.",
    ] : []),
  ]
}

export const fixedFireAssumptions = [
  ["National wage growth:", " wage-linked caps, such as the concessional cap, are projected to rise with Inflation plus 1.2% a year."],
  ["Sequence risk scenarios:", " Early downturn is −10% then 0%; Market crash is −40%; Extended downturn is −13%, −17% then −20%. Each starts in the first year of retirement, later returns bring the first 10 years back to the normal average, and the normal return applies after that."],
  ["Super access:", " stopping work is assumed to meet the retirement condition of release once a person reaches preservation age, and super is available to everyone from age 65."],
  ["Age Pension residence:", " each person is assumed to meet the Age Pension residence requirements."],
] as const
