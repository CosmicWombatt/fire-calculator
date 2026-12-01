import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'

import { AssumptionsSection } from '../../src/features/calculator/AssumptionsSection'
import { exampleInputs } from '../../src/features/calculator/exampleInputs'
import { householdDraftFromInputs } from '../../src/features/calculator/householdDraft'
import { defaultDebtRecyclingDraft } from '../../src/features/debt-recycling/debtRecyclingDraft'
import { DebtRecyclingPage } from '../../src/features/debt-recycling/DebtRecyclingPage'
import { currentReturnAssumptions } from '../../src/rules/returnAssumptions'

function expectExampleFigures(html: string, expected: string[]) {
  const disclosure = html.replaceAll('&#x27;', "'").replaceAll('&amp;', '&')
    .match(/<details([^>]*)><summary[^>]*>About the example figures<\/summary>(.*?)<\/details>/)
  expect(disclosure?.[1]).toBeDefined()
  expect(disclosure?.[1]).not.toMatch(/\bopen=/)
  expect(disclosure?.[2]).toBe('<ul>' + expected.map((line) => '<li>' + line + '</li>').join('') +
    '</ul><p>Every example figure can be changed.</p>')
}

it('pins the exact defaults explained by the example figures copy', () => {
  const { defaults } = currentReturnAssumptions
  expect(exampleInputs.assumptions).toMatchObject({
    nonSuperNominalReturnAfterFeesBeforeTax: defaults.nonSuperNominalReturnAfterFeesBeforeTax,
    superNominalReturnAfterFeesBeforeTax: defaults.superNominalReturnAfterFeesBeforeTax,
    incomeReturnShare: defaults.incomeReturnShare,
    frankingCreditRate: defaults.frankingCreditRate,
  })
  expect(Number(defaultDebtRecyclingDraft.expectedInvestmentReturnPercent) / 100).toBe(defaults.debtRecyclingExpectedReturn)
  expect(exampleInputs.assumptions).toMatchObject({
    inflation: 0.025,
    nonSuperNominalReturnAfterFeesBeforeTax: 0.08,
    superNominalReturnAfterFeesBeforeTax: 0.08,
    incomeReturnShare: 0.35,
    frankingCreditRate: 0.17,
    targetAge: 92,
    targetEndingBalanceReal: 100_000,
  })
  expect(defaultDebtRecyclingDraft).toMatchObject({
    inflationPercent: '2.5',
    expectedInvestmentReturnPercent: '8',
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
    `<strong>Investment returns of 8.0% a year outside super and in super</strong> are based on index returns over the 30 years to 30 June 2026: Australian shares 9.0% a year and international shares 8.6%, before fees, while inflation averaged 2.7%. A mix of 40% Australian and 60% international shares, rebalanced each year, returned about 6.1% a year above inflation. Adding the 2.5% Inflation assumption and allowing 0.3% a year for fees gives about 8.4%, rounded down to the nearest 0.5%. Both returns are before tax: the calculator works out tax inside and outside super itself. Past returns aren't a forecast. <strong>35%</strong> paid as income and franking credits of <strong>17%</strong> of income are estimates for the same mix. They don't describe any particular fund or product.`,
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
    `<strong>Investment return of 8.0% a year</strong> is based on index returns over the 30 years to 30 June 2026: Australian shares 9.0% a year and international shares 8.6%, before fees, while inflation averaged 2.7%. A mix of 40% Australian and 60% international shares, rebalanced each year, returned about 6.1% a year above inflation. Adding the 2.5% Inflation assumption and allowing 0.3% a year for fees gives about 8.4%, rounded down to the nearest 0.5%. Past returns aren't a forecast. <strong>35%</strong> paid as income and franking credits of <strong>17%</strong> of income are estimates for the same mix. They don't describe any particular fund or product.`,
    `<strong>Interest rate 6.20%</strong> is the Reserve Bank's average variable rate on owner-occupier home loans for September 2026 (RBA Table F6, published 6 November 2026). Your own rate may differ; replace it with your own. The repayment is an example.`,
    `Tax rates and the Medicare levy come from the official sources listed under <strong>Government values used</strong>, current to 25 November 2026.`,
    `The incomes, loan balance, offset cash and monthly excess cash are made up to show how the calculator works. Replace them with your own figures.`,
  ])
})

it('shows the example returns help directly between the shared returns guidance and Inflation', () => {
  const html = renderToStaticMarkup(
    <AssumptionsSection draft={householdDraftFromInputs(exampleInputs)} onChange={() => undefined} validationErrors={[]} />,
  )
  const guidance = html.match(/Returns are entered after investment fees and before investment tax\.<\/p><p[^>]*>(.*?)<\/p><div[^>]*><label[^>]*>Inflation<\/label>/)
  expect(guidance?.[1]?.replace(/<[^>]+>/g, '')).toBe(
    'The example returns are based on share index returns over the 30 years to 30 June 2026. See About the example figures.',
  )
})
