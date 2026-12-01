import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { SequenceRisk } from '../../src/features/calculator/SequenceRisk'
import { YourPlanSection } from '../../src/features/calculator/YourPlanSection'
import { AboutView, FireOutcome } from '../../src/App'
import { exampleInputs } from '../../src/features/calculator/exampleInputs'
import { householdDraftFromInputs, prepareFireInputs } from '../../src/features/calculator/householdDraft'
import { assessRuleCurrency, calculateFirePlan, MODEL_VERSION } from '../../src/engine'
import type {
  FireResult,
  ProjectionMonth,
  SequenceOfReturnsResult,
  SequenceOfReturnsScenarioResult,
} from '../../src/engine'
import { ledgerAccount } from '../../src/model/workingProjectionLedger'
import { emptyRuleSetSummary } from '../helpers/emptyRuleSetSummary'
import { presentValueSentence, relianceStatement } from '../helpers/estimateCopy'

const solverWarning = { code: 'SOLVER_FAILED_TO_BRACKET', message: 'Solver diagnostic.' } as const
const planningHelper = 'Core accessible investments required if retirement began today, before any selected retirement cash reserve.'
const capitalRowHelpers = [
  'Covers your living costs from your retirement date until super can be withdrawn. It includes the effect of tax, investment returns, timing, any Age Pension and the amount to leave at the end, from the full month-by-month projection.',
  'Covers your mortgage repayments, or paying off the loan, from your retirement date until super can be withdrawn.',
  'Super isn&#x27;t projected to cover all later spending on its own, so this extra amount is needed at retirement for those later years.',
]
const superPositionHelper = 'Once super can be withdrawn, it adds to your other investments to pay for retirement. This shows whether the projection has more than the later years need, or needs extra at retirement.'

const capitalIntro = 'Super generally can&#x27;t be withdrawn until age 60. Retiring before then means living mostly on money held outside super until super can be withdrawn. This is how much of that money the plan needs on your retirement date.'
const capitalNote = presentValueSentence

function fireResultFixture(overrides: Partial<FireResult> = {}): FireResult {
  return {
    modelVersion: MODEL_VERSION,
    asOfDate: '2026-01-01',
    projectionStartDate: '2026-01-01',
    projectionEndDate: '2080-01-01',
    financialIndependenceDate: '2040-01-01',
    strategyReadyDate: '2041-01-01',
    fireDate: '2042-01-01',
    fireAgeByPerson: { you: 58 },
    yearsToFire: 16,
    fireNumberTodayReal: 900_000,
    capitalRequirementAtFire: {
      preSuperLivingCapitalAtFireReal: 300_000,
      preSuperMortgageCapitalAtFireReal: 0,
      postSuperFundingGapAtFirstAccessReal: 400_000,
      positivePostSuperGapCapitalAtFireReal: 350_000,
      analyticalTotalRequiredAccessibleCapitalAtFireReal: 650_000,
      simulationAdjustmentReal: 0,
      totalRequiredAccessibleCapitalAtFireReal: 650_000,
    },
    accessibleNonSuperAtFireReal: 700_000,
    ringfencedOffsetEmergencyCashAtFireReal: 40_000,
    mortgageExcessOffsetAtFireReal: 0,
    mortgageOffsetBalanceAtFireReal: 40_000,
    capitalSurplusAtFireReal: 50_000,
    additionalWorkAfterFireMonths: 0,
    targetAge: 95,
    targetEndingBalanceReal: 100_000,
    projectedEndingBalanceAtFireReal: 150_000,
    additionalProjectedLegacyFromAdditionalWorkReal: 0,
    concessionalCapHeadroomRealByPerson: { you: 0 },
    superAccessByPerson: {
      you: { accessDate: '2047-01-01', projectedBalanceAtAccessReal: 500_000 },
    },
    sequenceOfReturns: null,
    validation: { authoritativeRetirementSimulationValidated: true },
    ruleSetSummary: emptyRuleSetSummary('2026-01-01', '2080-01-01'),
    ruleCurrency: assessRuleCurrency('2026-01-01'),
    assumptionsSummary: { retirementCashReserveMonths: 24 },
    warnings: [],
    firstUnfundedMonthInProjection: null,
    projection: [],
    ...overrides,
  }
}

function noFireResultFixture(overrides: Partial<FireResult> = {}): FireResult {
  return fireResultFixture({
    fireDate: null,
    fireAgeByPerson: null,
    yearsToFire: null,
    capitalRequirementAtFire: null,
    accessibleNonSuperAtFireReal: null,
    capitalSurplusAtFireReal: null,
    projectedEndingBalanceAtFireReal: null,
    additionalProjectedLegacyFromAdditionalWorkReal: null,
    validation: { authoritativeRetirementSimulationValidated: null },
    ...overrides,
  })
}

function renderFireOutcome(result: FireResult, assumptionLines: readonly string[] = []): string {
  return renderToStaticMarkup(
    <FireOutcome result={result} resultInputs={exampleInputs} assumptionLines={assumptionLines} phase="current" exampleScenario={false} statusLabel="Results up to date" announcement="Results updated." onOpenChecks={() => undefined} />,
  )
}

describe('result metadata and foot', () => {
  it.each([fireResultFixture, noFireResultFixture])('shows the result date and version together, and only the checks control at the foot', (fixture) => {
    const html = renderFireOutcome(fixture({ asOfDate: '2026-08-20', modelVersion: '2026.11.0' }))
    expect(html).toContain('As at <strong>20 Aug 2026</strong> · Calculator version <strong>2026.11.0</strong>')
    const resultsFoot = html.match(/<footer class="results-foot">.*?<\/footer>/)?.[0] ?? ''
    expect(html.indexOf(resultsFoot)).toBeGreaterThan(html.indexOf('Government values used'))
    const controls = [...resultsFoot.matchAll(/<(a|button) [^>]*>(.*?)<\/\1>/g)]
    expect(controls.map(([, , label]) => label)).toEqual(['How the calculators have been checked'])
    expect(html).toContain('The same inputs give the same results in the same browser, on the same calculator version and as-at date.')
    expect(renderFireOutcome(fixture({ modelVersion: '2099.01.2' }))).toContain('Calculator version <strong>2099.01.2</strong>')
  })
})

describe('result assumptions and warnings', () => {
  it('keeps the About page Moneysmart link in its own paragraph', () => {
    const html = renderToStaticMarkup(<AboutView onNavigate={() => undefined} />)
    expect(html).toContain('<p><a class="estimate-link" href="https://moneysmart.gov.au/financial-advice/choosing-a-financial-adviser" target="_blank" rel="noopener noreferrer">Choosing a financial adviser (Moneysmart)<span class="sr-only"> (opens in a new tab)</span></a></p>')
  })

  it('shows source dates and per-value projections in Government values used', () => {
    const html = renderFireOutcome(calculateFirePlan(exampleInputs))
    const provenance = html.slice(html.indexOf('<details class="rule-provenance">'))

    expect(provenance).toContain('<summary>Government values used</summary>')
    for (const label of ['Income tax', 'Medicare levy', 'Super rules', 'Age Pension']) {
      expect(provenance).toContain(`<h3>${label}</h3>`)
    }
    expect(provenance.match(/target="_blank" rel="noopener noreferrer">Source<\/a>/g)).toHaveLength(6)
    expect(provenance).not.toContain('At plan end (')
    expect(provenance).not.toContain('residentRates')
    expect(provenance).toContain('Maximum Age Pension rate: Estimated using an approximation from 20 Mar 2027, using your Inflation assumption.')
    expect(provenance).not.toContain('Known legislated value')
  }, 15_000)

  it('shows Not available for a missing government rule family entry', () => {
    const html = renderFireOutcome(fireResultFixture())
    const provenance = html.slice(html.indexOf('<details class="rule-provenance">'))

    expect(provenance).toMatch(/<h3>Age Pension<\/h3><p>Not available<\/p>/)
    expect(provenance).not.toContain('Known legislated value')
  })

  it.each([
    ['FIRE', fireResultFixture],
    ['no-FIRE', noFireResultFixture],
  ] as const)('shows the supplied assumptions and About these estimates on a %s result', (_, fixture) => {
    const lines = ['First supplied assumption.', 'Second supplied assumption.']
    const html = renderFireOutcome(fixture({
      warnings: [{ code: 'MLS_NOT_MODELLED', message: 'Surcharge diagnostic.' }],
      ruleCurrency: { ...assessRuleCurrency('2027-03-19'), lastConfirmedRefresh: '2026-11-25', overdue: false },
    }), lines).replaceAll('&#x27;', "'")

    expect(html).toContain(
      '<strong>Medicare Levy Surcharge is not included</strong><span>Your actual tax may be higher if the surcharge applies.</span></li></ul>' +
      '<ul class="assumption-list"><li>First supplied assumption.</li><li>Second supplied assumption.</li></ul>' +
      `<p><strong>These assumptions are fixed and can't be changed in the calculator:</strong></p><ul>` +
      `<li><strong>National wage growth:</strong> wage-linked caps, such as the concessional cap, are projected to rise with Inflation plus 1.2% a year.</li>` +
      `<li><strong>Sequence risk scenarios:</strong> Early downturn is −10% then 0%; Market crash is −40%; Extended downturn is −13%, −17% then −20%. Each starts in the first year of retirement, later returns bring the first 10 years back to the normal average, and the normal return applies after that.</li>` +
      `<li><strong>Super access:</strong> stopping work is assumed to meet the retirement condition of release once a person reaches preservation age, and super is available to everyone from age 65.</li>` +
      `<li><strong>Age Pension residence:</strong> each person is assumed to meet the Age Pension residence requirements.</li>` +
      `</ul>`,
    )
    expect(html).toMatch(/<h3[^>]*>About these estimates<\/h3>/)
    const about = html.match(/<section class="about-estimates".*?<\/section>/)?.[0]
    expect(about).toBeDefined()
    if (fixture === noFireResultFixture) {
      expect(about).toContain('>About these estimates</h3><p>' + presentValueSentence + '</p>')
    } else {
      expect(about).not.toContain(presentValueSentence)
      expect(html).toContain('<p class="result-note">' + capitalNote + '</p>')
    }
    expect(about).toMatch(/<p class="about-estimates__limits">[^]*?>All assumptions and limits<\/a> · <a [^>]*>Choosing a financial adviser \(Moneysmart\)<span class="sr-only"> \(opens in a new tab\)<\/span><\/a><\/p>/)
    expect(html).toContain(relianceStatement('25 November 2026'))
    expect(html).not.toContain('Government rules may be out of date')
    expect(html).not.toContain('These results are estimates based on your inputs and assumptions.')
    expect(html).not.toContain('Do not rely on it alone for a financial-product or tax decision')
  })

  it('shows the result refresh date in the FIRE reliance statement and overdue notice', () => {
    const html = renderFireOutcome(fireResultFixture({
      ruleCurrency: { ...assessRuleCurrency('2027-03-20'), lastConfirmedRefresh: '2027-03-01', overdue: true },
    })).replaceAll('&#x27;', "'")

    expect(html).toContain(relianceStatement('1 March 2027'))
    expect(html).toContain('Government rules may be out of date')
    expect(html).toContain('The government rules were last checked on 1 March 2027. Tax, super or Age Pension rules may have changed since then, so these results may not match the rules now in force.')
  })

  it('counts negative working cash flow under Needs attention and omits the rule horizon warning', () => {
    const html = renderFireOutcome(fireResultFixture({
      warnings: [
        solverWarning,
        { code: 'NEGATIVE_INVESTABLE_SURPLUS', message: 'Cash flow diagnostic.' },
        { code: 'RULES_PROJECTED_BEYOND_KNOWN_HORIZON', message: 'Rule horizon diagnostic.' },
      ],
    }))

    const attention = html.match(/<details class="attention-disclosure">.*?<\/details>/)?.[0]
    expect(attention).toContain('<summary><span><span>Needs attention</span><strong>2</strong></span></summary>')
    expect(attention).toContain('<strong>Working cash flow is negative</strong><span>Income after tax is below current spending and commitments, so accessible investments reduce while you are working.</span>')
    expect(html.match(/Working cash flow is negative/g)).toHaveLength(1)
    expect(html).not.toContain('Future government values are estimated')
  })
})

function expectNoFirePlanningDetails(html: string): void {
  expect(html).toContain('<h3 id="planning-context-heading">Planning context</h3>')
  expect(html).toContain(`<span>Investments needed to retire today<small>${planningHelper}</small></span><strong>$900,000</strong>`)
  expect(html).not.toContain('Plan runs until')
  expect(html).toMatch(/<summary(?: [^>]*)?><span>Important assumptions<\/span><\/summary>/)
  expect(html).toContain('<summary>Government values used</summary>')
}

function scenario(
  id: SequenceOfReturnsScenarioResult['id'],
  overrides: Partial<SequenceOfReturnsScenarioResult> = {},
): SequenceOfReturnsScenarioResult {
  return {
    id,
    passed: true,
    failureReason: null,
    failureDate: null,
    failureAgeByPerson: null,
    retirementCashUsedReal: 12_000,
    retirementCashRemainingReal: 8_000,
    retirementCashExhausted: false,
    minimumAccessibleAssetsReal: 250_049,
    minimumAccessibleAssetsMonth: '2051-10-01',
    unfundedSpendingReal: 0,
    unfundedMonthCount: 0,
    projectedEndingAssetsReal: 450_049,
    ...overrides,
  }
}

function sequenceResult(): SequenceOfReturnsResult {
  return {
    retirementCashReserveMonths: 24,
    targetRetirementCashReserveAtFireReal: 120_000,
    openingRetirementCashReserveAtFireReal: 120_000,
    retirementCashReserveShortfallAtFireReal: 0,
    scenarios: [
      scenario('extended_downturn'),
      scenario('market_crash', {
        passed: false,
        failureReason: 'unfunded_month',
        failureDate: '2078-03-01',
        failureAgeByPerson: { you: 81.4 },
        retirementCashExhausted: true,
        minimumAccessibleAssetsReal: 0,
        minimumAccessibleAssetsMonth: '2078-03-01',
        unfundedSpendingReal: 395_049,
        unfundedMonthCount: 46,
      }),
      scenario('expected'),
      scenario('early_downturn', {
        passed: false,
        failureReason: 'target_ending_balance',
        failureDate: '2080-01-01',
      }),
    ],
  }
}

describe('SequenceRisk', () => {
  it('renders engine scenarios in the required order with the fully funded reserve', () => {
    const html = renderToStaticMarkup(
      <SequenceRisk sequenceOfReturns={sequenceResult()} targetEndingBalanceReal={100_000} />,
    )
    const labels = ['Expected returns', 'Early downturn (−10%, 0%)', 'Market crash (−40%)', 'Extended downturn (−13%, −17%, −20%)']
    expect(labels.map((label) => html.indexOf(label))).toEqual(
      [...labels.map((label) => html.indexOf(label))].sort((a, b) => a - b),
    )
    expect(html).toContain('Pass')
    expect(html).toContain('Runs short at age 81')
    expect(html).toContain('Below ending-balance target')
    expect(html).toContain('Retirement cash reserve')
    expect(html).not.toContain('Retirement cash reserve at retirement')
    expect(html).toContain('$120,000')
    expect(html).not.toContain(' of $120,000 target')
  })

  it('renders an explicit integration failure when a required scenario is missing', () => {
    const result = sequenceResult()
    result.scenarios = result.scenarios.filter(({ id }) => id !== 'market_crash')
    const html = renderToStaticMarkup(
      <SequenceRisk sequenceOfReturns={result} targetEndingBalanceReal={100_000} />,
    )
    expect(html).toContain('Sequence risk results are incomplete')
    expect(html).toContain('role="alert"')
    expect(html).not.toContain('class="sequence-risk__scenario"')
  })

  it('renders an explicit integration failure for a duplicate required scenario', () => {
    const result = sequenceResult()
    result.scenarios = [...result.scenarios, scenario('expected')]
    const html = renderToStaticMarkup(
      <SequenceRisk sequenceOfReturns={result} targetEndingBalanceReal={100_000} />,
    )
    expect(html).toContain('Sequence risk results are incomplete')
    expect(html).not.toContain('class="sequence-risk__scenario"')
  })

  it('uses native keyboard-accessible disclosures with the returns in each label and no methodology disclosure', () => {
    const html = renderToStaticMarkup(
      <SequenceRisk sequenceOfReturns={sequenceResult()} targetEndingBalanceReal={100_000} />,
    )
    expect(html.match(/<details/g)).toHaveLength(4)
    expect(html).toContain('<p>Stress-tests your retirement date against poor returns early in retirement. The returns in brackets apply from the first year of retirement; later returns bring the first 10 years back to your expected average. These are fixed scenarios, not forecasts or probabilities.</p>')
    expect(html).toContain('aria-label="Expected returns: Pass"')
    expect(html).toContain('aria-label="Early downturn (−10%, 0%): Below ending-balance target"')
    expect(html).toContain('aria-label="Market crash (−40%): Runs short at age 81"')
    expect(html).toContain('<span>Extended downturn (−13%, −17%, −20%)</span>')
    expect(html).not.toContain('How these stress tests work')
    expect(html).not.toContain('sequence-risk__methodology')
    expect(html).not.toContain('-10%')
    expect(html).not.toContain('stylised global-equity')
    expect(html).not.toContain('referenceMarketIndex')
    expect(html).not.toMatch(/used (first )?(only )?during negative-return/i)
  })

  it.each([true, false])('shows ordered diagnostics with reserve selected: %s', (hasReserve) => {
    const result = sequenceResult()
    if (!hasReserve) result.retirementCashReserveMonths = 0

    const html = renderToStaticMarkup(
      <SequenceRisk sequenceOfReturns={result} targetEndingBalanceReal={100_049} />,
    )
    const rows = (label: string) => {
      const disclosure = html.split('<details class="sequence-risk__scenario">').find((part) => part.includes(`<span>${label}</span>`))
      return Array.from(disclosure!.matchAll(/<dt>(.*?)<\/dt><dd>(.*?)<\/dd>/g), ([, term, value]) => [term, value])
    }
    const reserveRows = hasReserve ? [['Retirement cash used', '$12,000']] : []
    const fundedReserveRows = hasReserve ? [...reserveRows, ['Cash reserve exhausted', 'No']] : []
    const fundedRows = [
      ['Lowest assets available to spend', '$250,000 (Oct 2051)'],
      ['Projected ending assets', '$450,000'],
    ]

    expect(rows('Expected returns')).toEqual([...fundedRows, ...fundedReserveRows])
    expect(rows('Early downturn (−10%, 0%)')).toEqual([
      ...fundedRows,
      ['Target ending balance', '$100,000'],
      ...fundedReserveRows,
    ])
    expect(rows('Market crash (−40%)')).toEqual([
      ['First funding shortfall', 'Mar 2078'],
      ['Spending not covered', '$395,000 over 46 months'],
      ...reserveRows,
      ...(hasReserve ? [['Cash reserve exhausted', 'Yes']] : []),
    ])
    if (!hasReserve) expect(html).not.toContain('Retirement cash reserve')
    expect(html).not.toContain('Lowest invested balance')
  })

  it('uses the singular unit for one unfunded month', () => {
    const result = sequenceResult()
    result.scenarios.find(({ id }) => id === 'market_crash')!.unfundedMonthCount = 1
    const html = renderToStaticMarkup(
      <SequenceRisk sequenceOfReturns={result} targetEndingBalanceReal={100_000} />,
    )
    expect(html).toContain('<dt>Spending not covered</dt><dd>$395,000 over 1 month</dd>')
  })

  it('renders nothing for a null SOR result and no aggregate score language', () => {
    expect(renderToStaticMarkup(
      <SequenceRisk sequenceOfReturns={null} targetEndingBalanceReal={100_000} />,
    )).toBe('')
    const html = renderToStaticMarkup(
      <SequenceRisk sequenceOfReturns={sequenceResult()} targetEndingBalanceReal={100_000} />,
    )
    expect(html).not.toMatch(/\d of 4 (passed|scenarios)/i)
    expect(html).not.toMatch(/confidence|success (percentage|probability)|risk grade|gauge/i)
  })
})

describe('Retirement cash reserve input', () => {
  it('shows the zero state without an Off/On toggle and keeps Emergency cash distinct', () => {
    const draft = householdDraftFromInputs(exampleInputs)
    draft.assumptions.retirementCashReserveMonths = '0'
    const html = renderToStaticMarkup(
      <YourPlanSection
        draft={draft}
        onChange={() => undefined}
        validationErrors={[]}
        warnings={[]}
      />,
    )
    expect(html).toContain('Retirement cash reserve')
    expect(html).toContain('value="0"')
    expect(html).toContain('min="0"')
    expect(html).toContain('step="1"')
    expect(html).toContain('months of retirement spending')
    expect(html).toContain('Emergency cash stays protected.')
    expect(html).toContain('How the reserve works')
    expect(html).toContain('Sequence-risk scenarios may draw on the reserve while the stressed market remains below its retirement starting level.')
    expect(html).toContain('A larger reserve may delay retirement.')
    expect(html).not.toMatch(/used (first )?(only )?during negative-return/i)
    expect(html).not.toContain('name="retirement-cash-reserve-enabled"')
  })

  it('uses one shared contribution estimate disclosure for a couple', () => {
    const draft = householdDraftFromInputs(exampleInputs)
    const html = renderToStaticMarkup(
      <YourPlanSection draft={draft} onChange={() => undefined} validationErrors={[]} warnings={[]} />,
    )
    expect(html.match(/How this estimate works/g)).toHaveLength(1)
    expect(html.match(/Maximum extra contribution included/g)).toHaveLength(2)
  })

  it('displays the maximum extra contribution in whole dollars rounded down', () => {
    const draft = householdDraftFromInputs(exampleInputs)
    draft.people[0]!.annualSalaryExcludingSuper = '86880.05'
    draft.people[0]!.employerSuperRate = '20'
    const html = renderToStaticMarkup(
      <YourPlanSection draft={draft} onChange={() => undefined} validationErrors={[]} warnings={[]} />,
    )
    expect(html).toContain('<dt>Maximum extra contribution included</dt><dd>$15,123 / year</dd>')
  })

  it('shows the fractional reserve duration alongside its whole-month error', () => {
    const draft = householdDraftFromInputs(exampleInputs)
    draft.assumptions.retirementCashReserveMonths = '1.5'
    const prepared = prepareFireInputs(exampleInputs, draft)
    expect(prepared.valid).toBe(false)
    if (prepared.valid) return

    const html = renderToStaticMarkup(
      <YourPlanSection draft={draft} onChange={() => undefined} validationErrors={prepared.errors} warnings={[]} />,
    )
    expect(html).toMatch(/id="plan-retirement-cash-reserve"[^>]*value="1\.5"\/><span class="numeric-control__display" aria-hidden="true">1\.5<\/span>/)
    expect(html).toContain('<p class="field-error" id="plan-retirement-cash-reserve-error">Enter a whole number of months, from 0 upwards.</p>')
  })

  it('shows the Division 293 payment source without an enclosing disclosure', () => {
    const draft = householdDraftFromInputs(exampleInputs)
    const html = renderToStaticMarkup(
      <YourPlanSection
        draft={draft}
        onChange={() => undefined}
        validationErrors={[]}
        warnings={[{ code: 'DIV293_APPLIES', message: 'Additional tax applies.' }]}
      />,
    )
    expect(html).toContain('<h3 id="division-293-heading">Division 293 tax</h3>')
    expect(html).toContain('Pay Division 293 tax from')
    expect(html).not.toContain('<summary>Division 293 tax</summary>')
  })

  it('describes extra work from core FI without implying it starts after reserve readiness', () => {
    const draft = householdDraftFromInputs(exampleInputs)
    draft.additionalWorkEnabled = true
    const html = renderToStaticMarkup(
      <YourPlanSection draft={draft} onChange={() => undefined} validationErrors={[]} warnings={[]} />,
    )
    expect(html).toContain('Minimum extra time worked after the plan first reaches core financial independence.')
    expect(html).toMatch(/<div class="field-control-with-unit"><span class="numeric-control"><input id="plan-additional-work"[^>]*>.*?<\/span><span id="plan-additional-work-unit">months<\/span>/)
    expect(html).toContain('that later date may determine when you retire')
    expect(html).not.toContain('after the retirement plan is ready')
  })
})

describe('Super access presentation', () => {
  it('shows the date and After plan end when the access balance is null', () => {
    const html = renderFireOutcome(fireResultFixture({
      projectionEndDate: '2080-01-01',
      superAccessByPerson: {
        you: { accessDate: '2085-03-01', projectedBalanceAtAccessReal: null },
      },
    }))
    const section = html.match(/<h3>Super access<\/h3>.*?<\/section>/)?.[0]

    expect(section).toContain('<dt>Expected super access</dt><dd>Mar 2085</dd>')
    expect(section).toContain('<dt>Estimated balance at access</dt><dd>After plan end</dd>')
  })

  it('shows the formatted money value when an access balance is available', () => {
    const html = renderFireOutcome(fireResultFixture())
    const section = html.match(/<h3>Super access<\/h3>.*?<\/section>/)?.[0]

    expect(section).toContain('<dt>Estimated balance at access</dt><dd>$500,000</dd>')
  })
})

describe('reserve-aware retirement date presentation', () => {
  it('keeps secondary results visible without an available capital requirement', () => {
    const retirementMonth: ProjectionMonth = {
      date: '2042-01-01', people: [], nonSuperBalanceReal: 700_000, nonSuperBalanceRealByPerson: { you: 700_000 },
      ringfencedOffsetEmergencyCashReal: 40_000, debtBalanceReal: 0, householdEmploymentIncomeReal: 0,
      householdTaxReal: 0, nonSuperOrdinaryInvestmentTaxReal: 0, nonSuperInvestmentTaxDragReal: 0,
      superInvestmentTaxDragReal: 0, estimatedFutureCgtDragReal: 0, expensesReal: 5_000, debtRepaymentsReal: 0,
      agePensionReal: 0, householdSpendingReal: 5_000, retirementPortfolioWithdrawalsReal: 5_000,
      mortgageExcessOffsetReal: 0, retirementCashReserveReal: 120_000, cashReservesReal: 160_000,
      accessibleInvestableAssetsReal: 820_000, totalInvestableAssetsReal: 900_000, hasRetired: true, warnings: [],
      unfundedCashFlowReal: 0, todayDollarFactor: 1,
      ledger: {
        nonSuperByPerson: { you: ledgerAccount(700_000, {}, 700_000) },
        superAccumulationByPerson: {},
        superRetirementByPerson: {},
        emergencyFund: ledgerAccount(40_000, {}, 40_000),
        mortgageExcessOffset: ledgerAccount(0, {}, 0),
        retirementCashReserve: ledgerAccount(120_000, {}, 120_000),
        privateDebt: ledgerAccount(0, {}, 0),
        deductibleDebt: ledgerAccount(0, {}, 0),
      },
    }
    const html = renderFireOutcome(fireResultFixture({
      capitalRequirementAtFire: null,
      projection: [retirementMonth],
      sequenceOfReturns: sequenceResult(),
      estimatedDebtRecyclingTaxBenefitToFireReal: 12_345,
      warnings: [solverWarning],
    }))
    for (const heading of ['Retirement assets', 'Retirement funding', 'Sequence risk', 'Super access', 'Later-life outlook']) {
      expect(html).toMatch(new RegExp(`<h3[^>]*>${heading}</h3>`))
    }
    expect(html).toContain('<div class="emergency-fund-result"><span>Emergency cash kept aside</span>')
    expect(html).toContain('Estimated tax benefit from deductible interest')
    expect(html).toContain('<summary><span><span>Needs attention</span><strong>1</strong></span></summary>')
    expect(html).toContain('A reliable retirement funding requirement could not be found for these inputs.')
    expect(html).not.toContain('Investments needed when you retire')
    expect(html).not.toContain('Total investments needed at retirement')
    const copy = html.replaceAll('&#x27;', "'")
    expect(copy).toContain('>About these estimates</h3><p>' + presentValueSentence + '</p>')
    expect(copy).not.toContain('<p class="result-note">' + capitalNote)
    expect(html).not.toContain('Retirement funding after super becomes available')
  })

  it('shows only the authoritative total and displays both applicable solver details under one warning', () => {
    const result = fireResultFixture({ warnings: [solverWarning, solverWarning], fireNumberTodayReal: null })
    const requirement = result.capitalRequirementAtFire!
    requirement.preSuperLivingCapitalAtFireReal = 0
    requirement.positivePostSuperGapCapitalAtFireReal = 0
    requirement.analyticalTotalRequiredAccessibleCapitalAtFireReal = 0
    requirement.simulationAdjustmentReal = requirement.totalRequiredAccessibleCapitalAtFireReal
    requirement.postSuperFundingGapAtFirstAccessReal = -65_000
    const html = renderFireOutcome(result)

    expect(html).toContain('<dl class="capital-breakdown"><div class="capital-breakdown__total"><dt>Total investments needed at retirement</dt><dd>$650,000</dd></div></dl>')
    expect(html.replaceAll('&#x27;', "'")).toContain('<p class="result-note">' + capitalNote + '</p>')
    expect(html.match(/Amounts are in today&#x27;s dollars\./g)).toHaveLength(1)
    for (const helper of capitalRowHelpers) expect(html).not.toContain(helper)
    expect(html).not.toContain('The displayed capital components do not match the calculated total.')
    expect(html).not.toContain('Retirement funding after super becomes available')
    expect(html).toContain('<summary><span><span>Needs attention</span><strong>1</strong></span></summary>')
    expect(html).toContain('<strong>This result could not be verified reliably</strong><span>The breakdown of this amount couldn&#x27;t be calculated. The total comes from the full retirement projection.</span><span>Investments needed to retire today couldn&#x27;t be calculated for these inputs.</span>')
    expect(html).not.toContain('A reliable retirement funding requirement could not be found for these inputs.')
  })

  it('keeps the generic solver detail when no specific line applies', () => {
    const html = renderFireOutcome(fireResultFixture({ warnings: [solverWarning] }))
    expect(html).toContain('A reliable retirement funding requirement could not be found for these inputs.')
  })

  it('explains each displayed capital row and the later-retirement funding position', () => {
    const result = fireResultFixture()
    result.capitalRequirementAtFire!.preSuperMortgageCapitalAtFireReal = 50_000
    const html = renderFireOutcome(result)
    expect(html).toMatch(new RegExp('>Investments needed when you retire</h3><p[^>]*>' + capitalIntro + '</p>'))
    expect(html.replaceAll('&#x27;', "'")).toContain('<p class="result-note">' + capitalNote + '</p>')
    expect(html).not.toContain('How this total adds up')
    const labels = ['To cover living costs until super is available', 'To cover mortgage costs until super is available', 'Extra capital needed after super access']
    labels.forEach((label, index) => {
      expect(html).toContain(`<dt>${label}<small class="detail-value-help">${capitalRowHelpers[index]}</small></dt>`)
    })
    expect(html).toContain(`<h3>Retirement funding after super becomes available</h3><p>${superPositionHelper}</p>`)
    expect(html).toContain('<dt>Extra capital needed</dt><dd>$350,000</dd></div></dl><p>Already included in Investments needed when you retire.</p>')
  })

  it('explains how an estimated later-retirement surplus affects the earlier requirement', () => {
    const result = fireResultFixture()
    result.capitalRequirementAtFire!.postSuperFundingGapAtFirstAccessReal = -65_000
    result.capitalRequirementAtFire!.positivePostSuperGapCapitalAtFireReal = 0
    const html = renderFireOutcome(result)
    expect(html).toContain('<p>Projected super and other investments are more than the later years need.</p><p>This surplus can&#x27;t be spent before super can be withdrawn, so it doesn&#x27;t reduce the investments needed when you retire.</p>')
  })

  it('shows the cumulative deductible-interest tax benefit only when the engine supplies it', () => {
    const withMetric = renderFireOutcome(fireResultFixture({
      estimatedDebtRecyclingTaxBenefitToFireReal: 12_345,
    }))
    expect(withMetric).toContain('Estimated tax benefit from deductible interest')
    expect(withMetric).toContain('$12,300')
    expect(withMetric).not.toContain('Interest refunded')

    const withoutMetric = renderFireOutcome(fireResultFixture())
    expect(withoutMetric).not.toContain('Estimated tax benefit from deductible interest')
  })

  it('uses final FIRE as the headline and shows earlier core FI and strategy readiness', () => {
    const html = renderFireOutcome(fireResultFixture())
    expect(html).toContain('Estimated retirement date')
    expect(html).toContain('1 Jan 2042')
    expect(html).toContain('Financially independent from —')
    expect(html).toContain('Retirement plan ready from —')
    expect(html).toContain('The core retirement plan first becomes financially independent from this date.')
    expect(html).toContain('The core plan and your selected retirement cash reserve are both fully funded from this date.')
    expect(html).not.toContain('including during 0% or positive recovery periods')
    expect(html).not.toContain('Protection ends on first recovery and does not reactivate')
    expect(html).not.toMatch(/used (first )?(only )?in negative-return/i)
  })

  it('shows one row per warning code and counts distinct attention codes', () => {
    const html = renderFireOutcome(fireResultFixture({
      warnings: [
        { code: 'UNSUPPORTED_RULE_INDEXATION', message: 'tax statutory indexation is unsupported.' },
        { code: 'UNSUPPORTED_RULE_INDEXATION', message: 'medicare statutory indexation is unsupported.' },
        { code: 'DIV296_NOT_MODELLED', message: 'Division 296 is not separately calculated for you.' },
        { code: 'DIV296_NOT_MODELLED', message: 'Division 296 is not separately calculated for partner.' },
      ],
    }))
    expect(html.match(/<strong>A future government value could not be estimated<\/strong>/g)).toHaveLength(1)
    expect(html.match(/<strong>Tax on large super balances is not included<\/strong>/g)).toHaveLength(1)
    expect(html).toContain('<summary><span><span>Needs attention</span><strong>1</strong></span></summary>')
  })

  it.each([false, true])('shows one Planning context row (couple: %s)', (couple) => {
    const result = fireResultFixture()
    if (couple) result.superAccessByPerson.partner = { accessDate: '2049-01-01', projectedBalanceAtAccessReal: null }
    const html = renderFireOutcome(result)
    expect(html).toContain('<div class="result-basis"><span>Investments needed to retire today<small>' + planningHelper + '</small></span><strong>$900,000</strong></div>')
    expect(html).not.toContain('Plan runs until')
  })

  it('orders planning context immediately before final disclosures and omits the standalone ending target', () => {
    const html = renderFireOutcome(fireResultFixture({
      fireAgeByPerson: { you: 58, partner: 56 },
      superAccessByPerson: {
        ...fireResultFixture().superAccessByPerson,
        partner: { accessDate: '2049-01-01', projectedBalanceAtAccessReal: 500_000 },
      },
      sequenceOfReturns: sequenceResult(),
      warnings: [{ code: 'UNSUPPORTED_RULE_INDEXATION', message: 'Diagnostic warning text.' }],
    }))
    const labels = [
      'Estimated retirement date',
      'Investments needed when you retire',
      'Retirement funding after super becomes available',
      'Sequence risk',
      'Super access',
      'Later-life outlook',
      'Planning context',
      'Investments needed to retire today',
      '>Export</h3>',
      'Needs attention',
      'Important assumptions',
      'Government values used',
    ]
    const positions = labels.map((label) => html.indexOf(label))
    expect(positions.every((position) => position >= 0)).toBe(true)
    expect(positions).toEqual([...positions].sort((a, b) => a - b))
    expect(html.match(/Investments needed to retire today/g)).toHaveLength(1)
    expect(html).not.toContain('Projection and tax adjustment')
    expect(html.replaceAll('&#x27;', "'")).toContain(capitalNote)
    expect(html).not.toContain('Amount to leave at the end')
    expect(html).toContain('Below ending-balance target')
  })

  it('preserves the ordinary no-FIRE state when core FI is not reached', () => {
    const html = renderFireOutcome(noFireResultFixture({
      financialIndependenceDate: null,
      strategyReadyDate: null,
    }))
    expect(html).toContain('No feasible retirement date was found before the target age.')
    expect(html).not.toContain('selected retirement cash reserve is not fully funded')
    expect(html).not.toContain('Your retirement strategy is ready from')
    expectNoFirePlanningDetails(html)
  })

  it('distinguishes core FI from a reserve strategy that is not ready in the horizon', () => {
    const html = renderFireOutcome(noFireResultFixture({
      financialIndependenceDate: '2040-01-01',
      strategyReadyDate: null,
      assumptionsSummary: { retirementCashReserveMonths: 48 },
    }))
    expect(html).toContain('Core financial independence is reached in 1 Jan 2040')
    expect(html).toContain('selected retirement cash reserve is not fully funded within the current plan horizon')
    expect(html).not.toContain('Retirement cash reserve at retirement')
    expectNoFirePlanningDetails(html)
  })

  it('reports strategy readiness without blaming the reserve when final retirement is outside the horizon', () => {
    const html = renderFireOutcome(noFireResultFixture({
      financialIndependenceDate: '2040-01-01',
      strategyReadyDate: '2041-06-01',
      assumptionsSummary: { retirementCashReserveMonths: 48 },
    }))
    expect(html).toContain('Your retirement strategy is ready from 1 June 2041, but no final planned retirement date is found within the current plan horizon.')
    expect(html).not.toContain('selected retirement cash reserve is not fully funded')
    expectNoFirePlanningDetails(html)
  })

  it('uses the strategy-ready no-retirement wording when the selected reserve is zero', () => {
    const html = renderFireOutcome(noFireResultFixture({
      financialIndependenceDate: '2040-01-01',
      strategyReadyDate: '2040-01-01',
      assumptionsSummary: { retirementCashReserveMonths: 0 },
    }))
    expect(html).toContain('Your retirement strategy is ready from 1 Jan 2040, but no final planned retirement date is found within the current plan horizon.')
    expect(html).not.toContain('selected retirement cash reserve is not fully funded')
  })

  it('shows why the retire-today amount is unavailable in a no-FIRE result', () => {
    const html = renderFireOutcome(noFireResultFixture({ warnings: [solverWarning], fireNumberTodayReal: null }))
    expect(html).toContain(`<span>Investments needed to retire today<small>${planningHelper}</small></span><strong>Not available</strong>`)
    expect(html).toContain('<summary><span><span>Needs attention</span><strong>1</strong></span></summary>')
    expect(html).toContain('Investments needed to retire today couldn&#x27;t be calculated for these inputs.')
    expect(html).not.toContain('A reliable retirement funding requirement could not be found for these inputs.')
  })
})
