import { RULE_REFRESH } from '../engine'
import { exampleInputs } from './calculator/exampleInputs'
import { formatNumericDraft } from './calculator/numericDraft'
import { defaultDebtRecyclingDraft } from './debt-recycling/debtRecyclingDraft'
import { formatMoney } from './displayMoney'
import { formatPercentage } from './displayPercent'
import { focusAfterRender } from './focusAfterRender'
import { formatDate } from './formatDate'

type Calculator = 'fire' | 'debt-recycling'

function summaryId(calculator: Calculator) {
  return `${calculator}-example-figures-summary`
}

export function ExampleFiguresLink({ calculator, onOpenSection }: {
  calculator: Calculator
  onOpenSection?: () => void
}) {
  const id = summaryId(calculator)
  return <a className="estimate-link example-figures-link" href={`#${id}`} onClick={(event) => {
    event.preventDefault()
    onOpenSection?.()
    requestAnimationFrame(() => {
      const disclosure = document.getElementById(id)?.closest('details')
      if (!disclosure) return
      const section = disclosure.parentElement?.closest('details')
      if (section) section.open = true
      disclosure.open = true
      focusAfterRender(id)
    })
  }}>About the example figures</a>
}

export function AboutTheExampleFigures({ calculator }: { calculator: Calculator }) {
  const date = formatDate(RULE_REFRESH.lastConfirmedRefresh, true, 'long')
  const fire = exampleInputs.assumptions
  const debtRecycling = defaultDebtRecyclingDraft

  return <details className="inline-detail example-figures">
    <summary id={summaryId(calculator)}>About the example figures</summary>
    {calculator === 'fire' ? <ul>
      <li><strong>Inflation {formatPercentage(fire.inflation)}</strong> is the middle of the Reserve Bank of Australia's 2–3% inflation target.</li>
      <li><strong>Investment returns of {formatPercentage(fire.nonSuperNominalReturnAfterFeesBeforeTax)} a year outside super and {formatPercentage(fire.superNominalReturnAfterFeesBeforeTax)} in super</strong>, with <strong>{formatPercentage(fire.incomeReturnShare)}</strong> paid as income and franking credits of <strong>{formatPercentage(fire.frankingCreditRate)}</strong> of income, are example long-run assumptions for a diversified portfolio invested mostly in shares, after fees and before tax. Both returns are before tax: the calculator works out tax inside and outside super itself. The super figure is an example rate; replace it with your own. They aren't a forecast and don't describe any particular fund or product.</li>
      <li><strong>Plan runs until age {fire.targetAge}.</strong> This is longer than the age 92 ASIC uses for super calculators, so the plan allows for a longer than average life.</li>
      <li>Tax, Medicare, super and Age Pension values come from the official sources listed under <strong>Government values used</strong>, current to {date}.</li>
      <li>The household's ages, incomes, super, investments, spending, mortgage and the <strong>{formatMoney(fire.targetEndingBalanceReal)}</strong> to leave at the end are made up to show how the calculator works. Replace them with your own figures.</li>
    </ul> : <ul>
      <li><strong>Inflation {debtRecycling.inflationPercent}%</strong> is the middle of the Reserve Bank of Australia's 2–3% inflation target. It is also the default inflation rate ASIC sets for financial calculators.</li>
      <li><strong>Expected annual investment return {debtRecycling.expectedInvestmentReturnPercent}%</strong>, with <strong>{debtRecycling.incomeReturnSharePercent}%</strong> paid as income and franking credits of <strong>{debtRecycling.frankingCreditRatePercent}%</strong> of distributions, are long-run assumptions for a diversified portfolio invested mostly in shares, after fees and before tax. They aren't a forecast and don't describe any particular fund or product.</li>
      <li><strong>Interest rate {formatNumericDraft(debtRecycling.annualInterestRatePercent, 2, 'percent', 2)}%</strong> is the Reserve Bank's average variable rate on owner-occupier home loans for September 2026 (RBA Table F6, published 6 November 2026). Your own rate may differ; replace it with your own. The repayment is an example.</li>
      <li>Tax rates and the Medicare levy come from the official sources listed under <strong>Government values used</strong>, current to {date}.</li>
      <li>The incomes, loan balance, offset cash and monthly excess cash are made up to show how the calculator works. Replace them with your own figures.</li>
    </ul>}
    <p>Every example figure can be changed.</p>
  </details>
}
