import type { RuleCurrency } from '../engine'
import { focusAfterRender } from './focusAfterRender'
import { formatDate } from './formatDate'

export const presentValueSentence = "Amounts are in today's dollars: future amounts converted back to today's value using your Inflation assumption."

const calculatorCopy = {
  fire: {
    limits: "The estimate uses the same investment return every year, but real returns rise and fall, so actual results will differ. It doesn't model HELP/HECS, the Medicare Levy Surcharge, one partner retiring before the other, or minimum pension drawdowns from super.",
    changedRules: 'Tax, super or Age Pension rules',
  },
  debt_recycling: {
    limits: "The estimate uses the same investment return and interest rate every year, but real returns and rates change, so actual results will differ. It doesn't include lender or split fees, and it doesn't decide whether interest on your loan is tax deductible.",
    changedRules: 'Tax or Medicare rules',
  },
}

export function RelianceStatement({ lastConfirmedRefresh }: Pick<RuleCurrency, 'lastConfirmedRefresh'>) {
  return <p>These results are estimates based only on the figures and assumptions you enter. They don't consider your wider objectives, financial situation or needs, and they aren't a recommendation of any strategy or financial product. This calculator isn't intended to be relied on when making a decision about a financial product. Before making a financial decision, consider getting advice from a licensed financial adviser (an Australian financial services licensee), and for tax, a registered tax agent. For Australian residents for tax purposes. Government rules current to {formatDate(lastConfirmedRefresh, true, 'long')}.</p>
}

export function MoneysmartLink() {
  return <p><InlineMoneysmartLink /></p>
}

function InlineMoneysmartLink() {
  return <a className="estimate-link" href="https://moneysmart.gov.au/financial-advice/choosing-a-financial-adviser" target="_blank" rel="noopener noreferrer">
    Choosing a financial adviser (Moneysmart)<span className="sr-only"> (opens in a new tab)</span>
  </a>
}

export function AboutTheseEstimates({ calculator, ruleCurrency, focusId, showPresentValue = false }: {
  calculator: keyof typeof calculatorCopy
  ruleCurrency: RuleCurrency
  focusId: string
  showPresentValue?: boolean
}) {
  const { limits, changedRules } = calculatorCopy[calculator]
  const { lastConfirmedRefresh, overdue } = ruleCurrency

  return <section className="about-estimates" aria-labelledby="about-estimates-heading">
    <h3 id="about-estimates-heading">About these estimates</h3>
    {showPresentValue && <p>{presentValueSentence}</p>}
    <RelianceStatement lastConfirmedRefresh={lastConfirmedRefresh} />
    <p className="about-estimates__limits"><strong>Main limits:</strong> {limits}{' '}
      <a className="estimate-link" href={`#${focusId}`} onClick={(event) => {
        event.preventDefault()
        const disclosure = document.getElementById(focusId)?.closest('details')
        if (disclosure) {
          disclosure.open = true
          focusAfterRender(focusId)
        }
      }}>All assumptions and limits</a>{' · '}<InlineMoneysmartLink />
    </p>
    {overdue && <div className="rule-currency-notice">
      <strong>Government rules may be out of date</strong>
      <p>The government rules were last checked on {formatDate(lastConfirmedRefresh, true, 'long')}. {changedRules} may have changed since then, so these results may not match the rules now in force.</p>
    </div>}
  </section>
}
