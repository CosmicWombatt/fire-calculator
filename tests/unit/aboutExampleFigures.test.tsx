import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'

import { AssumptionsSection } from '../../src/features/calculator/AssumptionsSection'
import { exampleInputs } from '../../src/features/calculator/exampleInputs'
import { householdDraftFromInputs } from '../../src/features/calculator/householdDraft'
import { defaultDebtRecyclingDraft } from '../../src/features/debt-recycling/debtRecyclingDraft'
import { DebtRecyclingPage } from '../../src/features/debt-recycling/DebtRecyclingPage'

function expectExampleFigures(html: string, expected: string[]) {
  const disclosure = html.replaceAll('&#x27;', "'").replaceAll('&amp;', '&')
    .match(/<details([^>]*)><summary[^>]*>About the example figures<\/summary>(.*?)<\/details>/)
  expect(disclosure?.[1]).toBeDefined()
  expect(disclosure?.[1]).not.toMatch(/\bopen=/)
  expect(disclosure?.[2]).toBe('<ul>' + expected.map((line) => '<li>' + line + '</li>').join('') +
    '</ul><p>Every example figure can be changed.</p>')
}

it('pins the exact defaults explained by the example figures copy', () => {
  expect(exampleInputs.assumptions).toMatchObject({
    inflation: 0.025,
    nonSuperNominalReturnAfterFeesBeforeTax: 0.055,
    superNominalReturnAfterFeesBeforeTax: 0.065,
    incomeReturnShare: 0.35,
    frankingCreditRate: 0.17,
    targetAge: 95,
    targetEndingBalanceReal: 100_000,
  })
  expect(defaultDebtRecyclingDraft).toMatchObject({
    inflationPercent: '2.5',
    expectedInvestmentReturnPercent: '5.5',
    incomeReturnSharePercent: '35',
    frankingCreditRatePercent: '17',
    annualInterestRatePercent: '6.2',
  })
})

it('shows the verbatim FIRE example figures for the shipped defaults before a result', () => {
  const html = renderToStaticMarkup(
    <AssumptionsSection draft={householdDraftFromInputs(exampleInputs)} onChange={() => undefined} validationErrors={[]} />,
  )
  expectExampleFigures(html, [
    `<strong>Inflation 2.5%</strong> is the middle of the Reserve Bank of Australia's 2–3% inflation target.`,
    `<strong>Investment returns of 5.5% a year outside super and 6.5% in super</strong>, with <strong>35%</strong> paid as income and franking credits of <strong>17%</strong> of income, are example long-run assumptions for a diversified portfolio invested mostly in shares, after fees and before tax. Both returns are before tax: the calculator works out tax inside and outside super itself. The super figure is an example rate; replace it with your own. They aren't a forecast and don't describe any particular fund or product.`,
    `<strong>Plan runs until age 95.</strong> This is longer than the age 92 ASIC uses for super calculators, so the plan allows for a longer than average life.`,
    `Tax, Medicare, super and Age Pension values come from the official sources listed under <strong>Government values used</strong>, current to 25 November 2026.`,
    `The household's ages, incomes, super, investments, spending, mortgage and the <strong>$100,000</strong> to leave at the end are made up to show how the calculator works. Replace them with your own figures.`,
  ])
})

it('shows the verbatim Debt Recycling example figures for the shipped defaults before a result', () => {
  const html = renderToStaticMarkup(
    <DebtRecyclingPage onOpenChecks={() => undefined} />,
  )
  expectExampleFigures(html, [
    `<strong>Inflation 2.5%</strong> is the middle of the Reserve Bank of Australia's 2–3% inflation target. It is also the default inflation rate ASIC sets for financial calculators.`,
    `<strong>Expected annual investment return 5.5%</strong>, with <strong>35%</strong> paid as income and franking credits of <strong>17%</strong> of distributions, are long-run assumptions for a diversified portfolio invested mostly in shares, after fees and before tax. They aren't a forecast and don't describe any particular fund or product.`,
    `<strong>Interest rate 6.20%</strong> is the Reserve Bank's average variable rate on owner-occupier home loans for September 2026 (RBA Table F6, published 6 November 2026). Your own rate may differ; replace it with your own. The repayment is an example.`,
    `Tax rates and the Medicare levy come from the official sources listed under <strong>Government values used</strong>, current to 25 November 2026.`,
    `The incomes, loan balance, offset cash and monthly excess cash are made up to show how the calculator works. Replace them with your own figures.`,
  ])
})
