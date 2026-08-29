import './App.css'

import { useEffect, useState } from 'react'

import ockerCalcsLogo from './assets/brand/ocker-calcs-logo.png'
import type { FireInputs, FireResult, ModelWarning } from './engine'
import type { CalculationPhase } from './features/calculator/calculationLifecycle'
import { exampleInputs } from './features/calculator/exampleInputs'
import {
  householdDraftFromInputs,
  type HouseholdDraft,
} from './features/calculator/householdDraft'
import { useFireCalculation } from './features/calculator/useFireCalculation'
import { PeopleSection } from './features/calculator/PeopleSection'
import { InvestmentsSection } from './features/calculator/InvestmentsSection'
import { AssumptionsSection } from './features/calculator/AssumptionsSection'
import { MortgageSection } from './features/calculator/MortgageSection'
import { ExpensesSection } from './features/calculator/ExpensesSection'
import { localTodayISODate } from './features/calculator/sessionDate'
import { SecondaryFireResults } from './features/calculator/SecondaryFireResults'
import { YourPlanSection } from './features/calculator/YourPlanSection'
import { clearCalculatorDraft, hasSavedCalculatorDraft, loadCalculatorDraftState, saveCalculatorDraft } from './features/calculator/calculatorPersistence'
import { DebtRecyclingPage } from './features/debt-recycling/DebtRecyclingPage'
const sectionGroups = [
  { label: 'Your situation', sections: [
    ['Household', 'Household'],
    ['People', 'Income & super'],
    ['Investments', 'Investments'],
    ['Mortgage', 'Mortgage'],
    ['Expenses', 'Spending'],
  ] },
  { label: 'Future assumptions', sections: [['Assumptions', 'Returns & horizon']] },
  { label: 'Your plan', sections: [['Plan', 'Your plan']] },
] as const
type ActiveSection = 'Household' | 'People' | 'Investments' | 'Expenses' | 'Mortgage' | 'Assumptions' | 'Plan'
type ProductView = 'home' | 'fire' | 'debt-recycling' | 'about'

function viewFromPath(pathname: string): ProductView {
  if (pathname === '/debt-recycling') return 'debt-recycling'
  return 'home'
}

function formatDate(value: string): string {
  const [year, month, day] = value.split('-').map(Number)
  return new Intl.DateTimeFormat('en-AU', {
    day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
  }).format(new Date(Date.UTC(year!, month! - 1, day!)))
}

function formatTimeToFire(asOfDate: string, fireDate: string): string {
  const [asYear, asMonth] = asOfDate.split('-').map(Number)
  const [fireYear, fireMonth] = fireDate.split('-').map(Number)
  const totalMonths = Math.max(0, (fireYear! - asYear!) * 12 + fireMonth! - asMonth!)
  const years = Math.floor(totalMonths / 12)
  const months = totalMonths % 12
  const parts = [years > 0 ? `${years} ${years === 1 ? 'year' : 'years'}` : '', months > 0 ? `${months} ${months === 1 ? 'month' : 'months'}` : ''].filter(Boolean)
  return `Retire in ${parts.length > 0 ? parts.join(' ') : 'this month'}`
}

function InputNavigation({ active, onChange }: { active: ActiveSection; onChange: (section: ActiveSection) => void }) {
  let index = 0
  return (
    <nav className="section-nav" aria-label="Calculator sections">
      {sectionGroups.map((group) => <div className="section-nav__group" key={group.label}>
        <p className="section-nav__label">{group.label}</p>
        <ol>
          {group.sections.map(([section, label]) => {
            index += 1
            return <li key={section}>
            <button
              type="button"
              className={`section-nav__item${section === active ? ' is-active' : ''}`}
              aria-current={section === active ? 'step' : undefined}
              onClick={() => onChange(section)}
            >
              <span className="section-nav__number" aria-hidden="true">{index}</span>
              {label}
            </button>
          </li>
          })}
        </ol>
      </div>)}
      <span className="section-nav__overflow" aria-hidden="true">›</span>
    </nav>
  )
}

function HouseholdSection({
  draft,
  onChange,
}: {
  draft: HouseholdDraft
  onChange: (draft: HouseholdDraft) => void
}) {
  return (
    <section className="input-panel" aria-labelledby="household-heading">
      <header className="input-panel__header">
        <p className="eyebrow">Your situation</p>
        <h2 id="household-heading">Household</h2>
        <p>Tell us who this retirement plan covers.</p>
      </header>

      <form className="household-form">
        <ChoiceRow
          legend="Household type"
          name="relationship"
          options={[{ label: 'Single', value: 'single' }, { label: 'Couple', value: 'couple' }]}
          selected={draft.relationshipStatus}
          onChange={(relationshipStatus) => onChange({ ...draft, relationshipStatus })}
        />
        <ChoiceRow
          legend="Home ownership"
          name="homeownership"
          options={[{ label: 'Homeowner', value: 'homeowner' }, { label: 'Not a homeowner', value: 'nonHomeowner' }]}
          selected={draft.homeownership}
          onChange={(homeownership) => onChange({ ...draft, homeownership })}
        />

      </form>
    </section>
  )
}

function ChoiceRow<Value extends string>({ legend, name, options, selected, onChange }: {
  legend: string
  name: string
  options: readonly { label: string; value: Value }[]
  selected: Value
  onChange: (value: Value) => void
}) {
  return (
    <fieldset className="field-row field-row--choice">
      <legend>{legend}</legend>
      <div className="segmented-control">
        {options.map((option) => (
          <label key={option.value}>
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={option.value === selected}
              onChange={() => onChange(option.value)}
            />
            <span>{option.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

function ResultMeta({ asOfDate, phase, statusLabel, announcement }: { asOfDate: string; phase: CalculationPhase; statusLabel: string; announcement: string }) {
  return <div className="result-meta">
    <p>As at <strong>{formatDate(asOfDate)}</strong></p>
    <p className="calculation-status" data-phase={phase} role="status" aria-live="polite" aria-atomic="true">
      <span className="calculation-status__dot" aria-hidden="true" />
      <span aria-hidden="true">{statusLabel}</span>
      <span className="sr-only">{phase === 'current' ? 'Results are up to date.' : announcement}</span>
    </p>
  </div>
}

export function FireOutcome({ result, phase, exampleScenario, statusLabel, announcement }: { result: FireResult; phase: CalculationPhase; exampleScenario: boolean; statusLabel: string; announcement: string }) {
  const previousResultMessage = {
    current: null,
    debouncing: 'Update pending — showing the previous result.',
    calculating: 'Calculating — showing the previous result.',
    invalid: 'Check the highlighted input — showing the previous result.',
    error: 'Calculation failed — showing the previous result.',
  }[phase]

  if (result.fireDate === null) {
    return (
      <section className="results-panel" aria-labelledby="result-heading">
        <p className="eyebrow">Retirement outcome</p>
        <ResultMeta asOfDate={result.asOfDate} phase={phase} statusLabel={statusLabel} announcement={announcement} />
        <h2 id="result-heading">No FIRE date found</h2>
        {result.financialIndependenceDate === null ? (
          <p className="results-panel__context">No feasible retirement date was found before the target age.</p>
        ) : result.strategyReadyDate === null ? (
          <p className="results-panel__context">Core financial independence is reached in {formatDate(result.financialIndependenceDate!)}, but the selected retirement cash reserve is not fully funded within the current plan horizon.</p>
        ) : (
          <p className="results-panel__context">Your retirement strategy is ready from {formatDate(result.strategyReadyDate)}, but the planned retirement date is outside the current plan horizon.</p>
        )}
      </section>
    )
  }

  const fireAgeByPerson = result.fireAgeByPerson ?? {}
  const ages = [['You', fireAgeByPerson.you], ['Partner', fireAgeByPerson.partner]]
    .filter((entry): entry is [string, number] => entry[1] !== undefined)

  return (
    <section className="results-panel" aria-labelledby="result-heading">
      <header className="results-panel__header">
        <p className="eyebrow">Retirement outcome</p>
        <ResultMeta asOfDate={result.asOfDate} phase={phase} statusLabel={statusLabel} announcement={announcement} />
        <h2 id="result-heading">Financial independence</h2>
        {exampleScenario && <p className="results-panel__context">Showing the pre-filled example scenario.</p>}
        {previousResultMessage !== null && <p className="result-freshness">{previousResultMessage}</p>}
      </header>

      <div className="fire-result">
        <p className="fire-result__label">Estimated retirement date</p>
        <p className="fire-result__date">{formatDate(result.fireDate)}</p>
        <dl className="age-results">
          {ages.map(([label, age]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd><span>{age}</span> years old</dd>
            </div>
          ))}
        </dl>
        <p className="fire-result__years">{formatTimeToFire(result.asOfDate, result.fireDate)}</p>
        {result.financialIndependenceDate !== null && result.financialIndependenceDate !== result.fireDate && (
          <div className="fire-result__milestone">
            <p>Financially independent from — <strong>{formatDate(result.financialIndependenceDate)}</strong></p>
            <small>The core retirement plan first becomes financially independent from this date.</small>
          </div>
        )}
        {result.strategyReadyDate !== null && result.financialIndependenceDate !== null && result.strategyReadyDate > result.financialIndependenceDate && (
          <div className="fire-result__milestone">
            <p>Retirement plan ready from — <strong>{formatDate(result.strategyReadyDate)}</strong></p>
            <small>The core plan and your selected retirement cash reserve are both fully funded from this date.</small>
          </div>
        )}
      </div>

      <SecondaryFireResults result={result} />
      <section className="secondary-detail secondary-detail--tertiary planning-context" aria-labelledby="planning-context-heading">
        <h3 id="planning-context-heading">Planning context</h3>
        <div className="result-basis">
          <span>Investments needed to retire today<small>Accessible investments required if retirement began today.</small></span><strong>{result.fireNumberTodayReal === null ? 'Not available' : new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD', maximumFractionDigits: 0 }).format(result.fireNumberTodayReal)}</strong>
          <span>{fireAgeByPerson.partner === undefined ? 'Plan runs until age' : 'Plan runs until the younger person reaches'}</span><strong>{result.targetAge}</strong>
        </div>
      </section>
      <ImportantAssumptions result={result} />
    </section>
  )
}

function ImportantAssumptions({ result }: { result: FireResult }) {
  const summary = result.ruleSetSummary as {
    projectionEnd?: Record<string, { metadata?: { sourceName?: string; effectiveFrom?: string; effectiveTo?: string }; appliedFuturePolicy?: string | null; projectedBeyondKnownHorizon?: boolean }>
    methodology?: { cpiProxy?: number; nationalNominalWageGrowthProxy?: number }
  }
  const attentionCodes = new Set(['CONCESSIONAL_CAP_EXCEEDED', 'MORTGAGE_NEGATIVE_AMORTISATION', 'PV_SIMULATION_MISMATCH', 'SOLVER_FAILED_TO_BRACKET', 'UNSUPPORTED_RULE_INDEXATION', 'INSUFFICIENT_PRE_SUPER_LIQUIDITY'])
  const attention = result.warnings.filter(({ code }) => attentionCodes.has(code))
  const notes = result.warnings.filter(({ code }) => !attentionCodes.has(code) && !['NEGATIVE_INVESTABLE_SURPLUS', 'RULES_PROJECTED_BEYOND_KNOWN_HORIZON'].includes(code))
  return <div className="important-assumptions">
    {attention.length > 0 && <details className="attention-disclosure">
      <summary><span>Needs attention</span><strong>{attention.length}</strong></summary>
      <ul className="model-warning-list">{attention.map((warning) => <li key={`${warning.code}-${warning.message}`}><strong>{warningTitle(warning.code)}</strong><span>{warningDetail(warning, result)}</span></li>)}</ul>
    </details>}
    <details>
      <summary><span>Important assumptions</span></summary>
      <div className="important-assumptions__body">
      {notes.length > 0 && <ul className="model-warning-list">{notes.map((warning) => <li key={`${warning.code}-${warning.message}`}><strong>{warningTitle(warning.code)}</strong><span>{warningDetail(warning, result)}</span></li>)}</ul>}
      <ul className="assumption-list">
        <li>The main retirement estimate uses your return assumptions. Sequence risk uses fixed stress scenarios and is not a probability estimate.</li>
        <li>Core financial independence is calculated separately from the selected retirement cash reserve. A reserve may delay the estimated retirement date, while Sequence risk outcomes do not move it.</li>
        <li>Legislated values are used where known. CPI-linked values use Inflation; AWOTE-linked caps use a separate national wage-growth proxy.</li>
        <li>Super access assumes retirement and the applicable condition of release. Age Pension residence requirements are assumed.</li>
        <li>The deductible-expenses input uses the applicable minimum deduction where eligible.</li>
      </ul>
      <p className="reliance-note">This calculator does not recommend a financial product. Do not rely on it alone for a financial-product or tax decision; consider appropriately licensed professional advice.</p>
      </div>
    </details>
    <details className="rule-provenance"><summary>Government values used</summary>
      <dl>{Object.entries(summary.projectionEnd ?? {}).map(([family, value]) => <div key={family}><dt>{ruleFamilyLabel(family)}</dt><dd>{value.projectedBeyondKnownHorizon ? futurePolicyLabel(value.appliedFuturePolicy) : 'Known legislated value'}{value.metadata?.effectiveTo ? ` after ${value.metadata.effectiveTo}` : ''}<small>{value.metadata?.sourceName}</small></dd></div>)}</dl>
      {summary.methodology && <p>Inflation proxy {((summary.methodology.cpiProxy ?? 0) * 100).toFixed(1)}%; national wage-growth proxy {((summary.methodology.nationalNominalWageGrowthProxy ?? 0) * 100).toFixed(1)}%.</p>}
    </details>
  </div>
}

function warningTitle(code: string): string {
  return ({
    CONCESSIONAL_CAP_EXCEEDED: 'Current-year concessional contributions exceed the cap',
    DIV293_APPLIES: 'Additional tax applies to concessional super contributions',
    DIV296_NOT_MODELLED: 'Tax on large super balances is not included',
    MLS_NOT_MODELLED: 'Medicare Levy Surcharge is not included',
    HELP_NOT_MODELLED: 'Student loan repayments are not included',
    AGE_PENSION_TAX_APPROXIMATED: 'Tax on Age Pension income is simplified',
    AGE_PENSION_RATE_INDEXATION_APPROXIMATED: 'Future Age Pension rates are estimated',
    AGE_PENSION_RESIDENCE_ASSUMED: 'Age Pension residence eligibility is assumed',
    TRANSFER_BALANCE_HISTORY_REQUIRED: 'Previous retirement-phase super history is not included',
    MORTGAGE_NEGATIVE_AMORTISATION: 'Mortgage balance grows under these assumptions',
    INSUFFICIENT_PRE_SUPER_LIQUIDITY: 'Accessible investments may be insufficient before super',
    PV_SIMULATION_MISMATCH: 'This result could not be verified reliably',
    SOLVER_FAILED_TO_BRACKET: 'This result could not be verified reliably',
    UNSUPPORTED_RULE_INDEXATION: 'A future government value could not be estimated',
    RULES_PROJECTED_BEYOND_KNOWN_HORIZON: 'Future government values are estimated',
    NEGATIVE_INVESTABLE_SURPLUS: 'Working cash flow is negative',
    CGT_MINIMUM_RATE_EXEMPTION_NOT_MODELLED: 'Some minimum-rate CGT exemptions are not modelled',
  } as Record<string, string>)[code] ?? 'Calculation issue'
}

function warningDetail(warning: ModelWarning, result?: FireResult): string {
  const { code } = warning
  if (code === 'CONCESSIONAL_CAP_EXCEEDED' && warning.concessionalCapBreach !== undefined) {
    const breach = warning.concessionalCapBreach
    const personIndex = result === undefined ? -1 : Object.keys(result.concessionalCapHeadroomRealByPerson).indexOf(breach.personId)
    const label = personIndex === 0 ? 'You' : personIndex === 1 ? 'Partner' : 'This person'
    return `${label}: employer super and extra concessional contributions exceed the current-year concessional cap by ${new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD', maximumFractionDigits: 0 }).format(breach.capExcess)}.`
  }
  return ({
    DIV293_APPLIES: 'Division 293 may apply based on the income included in the calculation.',
    DIV296_NOT_MODELLED: 'The calculation does not separately estimate Division 296 tax on large super balances.',
    MLS_NOT_MODELLED: 'Your actual tax may be higher if the surcharge applies.',
    HELP_NOT_MODELLED: 'HELP or HECS repayments are not deducted from take-home pay.',
    AGE_PENSION_TAX_APPROXIMATED: 'Age Pension is included as available cash using a simplified retirement-tax treatment.',
    AGE_PENSION_RATE_INDEXATION_APPROXIMATED: 'Rates are projected using your inflation assumption at normal adjustment dates.',
    AGE_PENSION_RESIDENCE_ASSUMED: 'Check that your household meets the residence rules.',
    TRANSFER_BALANCE_HISTORY_REQUIRED: 'Previous retirement-phase super history may affect the amount that can move into retirement phase.',
    RULES_PROJECTED_BEYOND_KNOWN_HORIZON: 'Values beyond published schedules use the method shown under Government values used.',
    NEGATIVE_INVESTABLE_SURPLUS: 'Income after tax is below current spending and commitments, so accessible investments reduce while you are working.',
    INSUFFICIENT_PRE_SUPER_LIQUIDITY: 'Accessible investments may run out before super becomes available.',
    PV_SIMULATION_MISMATCH: 'Part of this result could not be checked reliably. Review the inputs before relying on it.',
    SOLVER_FAILED_TO_BRACKET: 'A reliable retirement funding requirement could not be found for these inputs.',
    UNSUPPORTED_RULE_INDEXATION: 'A required future government value could not be estimated using a supported method.',
    MORTGAGE_NEGATIVE_AMORTISATION: 'Scheduled repayments do not cover the projected mortgage interest and fees.',
    CGT_MINIMUM_RATE_EXEMPTION_NOT_MODELLED: 'The simplified future-CGT calculation may not reproduce exemptions available in some circumstances, including relevant Age Pension cases.',
  } as Record<string, string>)[code] ?? 'Part of this result could not be calculated reliably. Review the inputs before relying on this result.'
}

function ruleFamilyLabel(family: string): string {
  return ({ tax: 'Income tax', medicare: 'Medicare levy', super: 'Super rules', pension: 'Age Pension' } as Record<string, string>)[family] ?? family
}

function futurePolicyLabel(policy?: string | null): string {
  return ({
    legislated_schedule: 'Known legislated value',
    statutory_indexation: 'Projected using the applicable indexation method',
    hold_nominal: 'Held at the current dollar value',
  } as Record<string, string>)[policy ?? ''] ?? 'Projected using the documented method'
}

function ProductHeader({ view, onNavigate }: { view: ProductView; onNavigate: (view: ProductView) => void }) {
  const destinations: Array<[ProductView, string]> = [['home', 'Home'], ['fire', 'FIRE Planner'], ['debt-recycling', 'Debt Recycling'], ['about', 'About']]
  const links = destinations.map(([destination, label]) => (
    <button key={destination} type="button" aria-current={view === destination ? 'page' : undefined} onClick={() => onNavigate(destination)}>{label}</button>
  ))
  return <header className="product-header">
    <button type="button" className="product-identity" aria-label="Ocker Calcs home" onClick={() => onNavigate('home')}>
      <img src={ockerCalcsLogo} alt="Ocker Calcs" />
    </button>
    <nav className="product-nav product-nav--desktop" aria-label="Product navigation">{links}</nav>
    <details className="product-menu">
      <summary>Menu</summary>
      <nav aria-label="Product navigation">{links}</nav>
    </details>
  </header>
}

function HomeView({ onOpenFire, onOpenDebtRecycling }: { onOpenFire: () => void; onOpenDebtRecycling: () => void }) {
  return <main className="landing-page" id="main-content" tabIndex={-1}>
    <header className="landing-page__intro">
      <p className="eyebrow">Australian retirement modelling</p>
      <h1>Financial planning calculators</h1>
      <p>Australian calculators for exploring retirement, debt and investment decisions using your own figures.</p>
    </header>
    <section className="calculator-directory" aria-labelledby="available-calculators-heading">
      <h2 id="available-calculators-heading">Available calculators</h2>
      <article className="calculator-entry">
        <div><h3>FIRE Planner</h3><p>Estimate when your household could retire using income, spending, investments, super and mortgage.</p></div>
        <div className="calculator-entry__actions"><button type="button" className="primary-action" onClick={onOpenFire}>Open FIRE Planner</button><a href="#fire-methodology">Methodology and assumptions</a></div>
      </article>
      <article className="calculator-entry">
        <div><h3>Debt Recycling</h3><p>Compare offsetting your mortgage, investing directly and debt recycling using the same monthly excess cash.</p></div>
        <div className="calculator-entry__actions"><button type="button" className="primary-action" onClick={onOpenDebtRecycling}>Open Debt Recycling</button></div>
      </article>
    </section>
    <section className="fire-methodology" id="fire-methodology" aria-labelledby="fire-methodology-heading" tabIndex={-1}>
      <h2 id="fire-methodology-heading">How the FIRE calculation works</h2>
      <p>FIRE Planner projects your household finances through the years before and after super becomes available. It includes income, spending, investments, super, mortgage, Australian income tax and Age Pension where relevant.</p>
      <p>While you are working, any savings left after expenses, tax, super contributions and mortgage commitments are assumed to be invested in liquid, income-producing assets outside super.</p>
      <p>The calculator tests when your projected assets can support retirement through to your chosen planning age and ending balance. It uses a cash-flow projection rather than a fixed safe-withdrawal-rate or 25× expenses calculation.</p>
      <p>Results are estimates based on the figures and assumptions you enter.</p>
    </section>
    <p className="local-data-note">Your calculator figures are processed and saved in this browser. No account is required.</p>
  </main>
}

function AboutView() {
  return <main className="about-page" id="main-content" tabIndex={-1}>
    <p className="eyebrow">About</p>
    <h1>About these calculators</h1>
    <p>This site provides Australian financial planning calculators for exploring possible outcomes using your own figures and assumptions.</p>
    <p>Calculator drafts are stored in this browser. Results are estimates and should not be relied on alone for financial-product or tax decisions.</p>
  </main>
}

function App() {
  const [initialInputs] = useState<FireInputs>(() => ({
    ...exampleInputs,
    asOfDate: localTodayISODate(),
    household: {
      ...exampleInputs.household,
      assumeAgePensionResidenceEligible: true,
    },
  }))
  const [hydratedDraft] = useState(() => loadCalculatorDraftState(householdDraftFromInputs(initialInputs)))
  const [draft, setDraft] = useState(() => hydratedDraft.draft)
  const [showInvestmentMigrationNotice, setShowInvestmentMigrationNotice] = useState(
    hydratedDraft.investmentReturnsMigrated,
  )
  const [exampleScenario, setExampleScenario] = useState(() => !hasSavedCalculatorDraft())
  const [activeSection, setActiveSection] = useState<ActiveSection>('Household')
  const [view, setView] = useState<ProductView>(() => viewFromPath(window.location.pathname))
  const calculation = useFireCalculation(initialInputs, draft)
  const updateDraft = (nextDraft: HouseholdDraft) => {
    setExampleScenario(false)
    setDraft(nextDraft)
  }
  useEffect(() => {
    if (!exampleScenario) saveCalculatorDraft(draft, showInvestmentMigrationNotice)
  }, [draft, exampleScenario, showInvestmentMigrationNotice])
  const resetCalculator = () => {
    if (!window.confirm('Reset all calculator inputs to the example scenario?')) return
    clearCalculatorDraft()
    setDraft(householdDraftFromInputs(initialInputs))
    setExampleScenario(true)
    setShowInvestmentMigrationNotice(false)
    setActiveSection('Household')
  }
  const statusLabel = {
    current: 'Results up to date',
    debouncing: 'Update pending',
    calculating: 'Calculating',
    invalid: 'Check inputs',
    error: 'Calculation error',
  }[calculation.phase]
  const inputSection = {
    Household: <HouseholdSection draft={draft} onChange={updateDraft} />,
    People: <PeopleSection draft={draft} onChange={updateDraft} validationErrors={calculation.validationErrors} />,
    Investments: <InvestmentsSection draft={draft} onChange={updateDraft} validationErrors={calculation.validationErrors} />,
    Expenses: <ExpensesSection draft={draft} onChange={updateDraft} validationErrors={calculation.validationErrors} />,
    Mortgage: <MortgageSection draft={draft} onChange={updateDraft} validationErrors={calculation.validationErrors} />,
    Assumptions: <AssumptionsSection draft={draft} onChange={updateDraft} validationErrors={calculation.validationErrors} />,
    Plan: <YourPlanSection draft={draft} onChange={updateDraft} validationErrors={calculation.validationErrors} warnings={calculation.result?.warnings ?? []} />,
  }[activeSection]

  const navigate = (nextView: ProductView) => {
    const path = ({ home: '/', fire: '/fire', 'debt-recycling': '/debt-recycling', about: '/about' } as const)[nextView]
    if (window.location.pathname !== path) window.history.pushState({}, '', path)
    setView(nextView)
    requestAnimationFrame(() => document.getElementById('main-content')?.focus())
  }
  useEffect(() => {
    const handlePopState = () => setView(viewFromPath(window.location.pathname))
    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [])
  const openMethodology = () => {
    setView('home')
    requestAnimationFrame(() => {
      const methodology = document.getElementById('fire-methodology')
      methodology?.focus()
      methodology?.scrollIntoView({ block: 'start' })
    })
  }

  return (
    <div className="app-shell">
      <ProductHeader view={view} onNavigate={navigate} />
      {view === 'home' && <HomeView onOpenFire={() => navigate('fire')} onOpenDebtRecycling={() => navigate('debt-recycling')} />}
      {view === 'about' && <AboutView />}
      {view === 'debt-recycling' && <DebtRecyclingPage />}
      {view === 'fire' && <>
        <header className="calculator-header" id="main-content" tabIndex={-1}>
          <div><h1>FIRE Planner</h1><p>Estimate when your household could retire.</p></div>
          <button type="button" className="text-action" onClick={openMethodology}>Methodology and assumptions</button>
        </header>
        {exampleScenario && <aside className="example-scenario"><strong>Example figures are shown.</strong><span>Edit any field to start your plan.</span></aside>}
        {showInvestmentMigrationNotice && <aside className="migration-notice" aria-label="Investment return assumptions updated"><div><strong>Investment return assumptions updated</strong><span>Review Returns &amp; horizon. Investment tax is now estimated separately from the return you enter.</span></div><button type="button" className="text-action" onClick={() => setShowInvestmentMigrationNotice(false)}>Dismiss</button></aside>}
        <main className="workspace">
          <InputNavigation active={activeSection} onChange={setActiveSection} />
          {inputSection}
          {calculation.hasModelledDraftResult && calculation.result !== null
            ? <FireOutcome result={calculation.result} phase={calculation.phase} exampleScenario={exampleScenario} statusLabel={statusLabel} announcement={calculation.announcement} />
            : <section className="results-panel results-panel--unavailable" aria-labelledby="result-heading"><p className="eyebrow">Retirement outcome</p><ResultMeta asOfDate={initialInputs.asOfDate} phase={calculation.phase} statusLabel={statusLabel} announcement={calculation.announcement} /><h2 id="result-heading">Results unavailable</h2><p className="results-panel__context">Correct the highlighted inputs to calculate this restored scenario.</p></section>}
        </main>
        <footer className="app-footer"><span>Saved on this device</span><button type="button" className="text-action" onClick={resetCalculator}>Reset calculator to example figures</button></footer>
      </>}
    </div>
  )
}

export default App
