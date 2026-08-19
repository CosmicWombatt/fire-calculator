import './App.css'

import { useEffect, useState } from 'react'

import type { FireInputs, FireResult } from './engine'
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
import { clearCalculatorDraft, loadCalculatorDraft, saveCalculatorDraft } from './features/calculator/calculatorPersistence'
const sections = ['Household', 'People', 'Investments', 'Expenses', 'Mortgage', 'Assumptions'] as const
type ActiveSection = 'Household' | 'People' | 'Investments' | 'Expenses' | 'Mortgage' | 'Assumptions'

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
  return (
    <nav className="section-nav" aria-label="Calculator sections">
      <p className="section-nav__label">Inputs</p>
      <ol>
        {sections.map((section, index) => (
          <li key={section}>
            <button
              type="button"
              className={`section-nav__item${section === active ? ' is-active' : ''}`}
              aria-current={section === active ? 'step' : undefined}
              onClick={() => onChange(section)}
            >
              <span className="section-nav__number" aria-hidden="true">{index + 1}</span>
              {section}
            </button>
          </li>
        ))}
      </ol>
      <p className="section-nav__note">Example assumptions</p>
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
        <p className="eyebrow">Inputs / Household</p>
        <h2 id="household-heading">Household</h2>
        <p>Set the household structure used throughout the model.</p>
      </header>

      <form className="household-form">
        <ChoiceRow
          legend="Relationship status"
          name="relationship"
          options={[{ label: 'Single', value: 'single' }, { label: 'Couple', value: 'couple' }]}
          selected={draft.relationshipStatus}
          onChange={(relationshipStatus) => onChange({ ...draft, relationshipStatus })}
        />
        <ChoiceRow
          legend="Homeownership"
          name="homeownership"
          options={[{ label: 'Homeowner', value: 'homeowner' }, { label: 'Non-homeowner', value: 'nonHomeowner' }]}
          selected={draft.homeownership}
          onChange={(homeownership) => onChange({ ...draft, homeownership })}
        />

      </form>

      <aside className="stage-note">
        <strong>Example model</strong>
        <span>These prefilled assumptions are illustrative and are not financial advice.</span>
      </aside>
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

function FireOutcome({ result, phase }: { result: FireResult; phase: CalculationPhase }) {
  const previousResultMessage = {
    current: null,
    debouncing: 'Update pending — showing the previous result.',
    calculating: 'Calculating — showing the previous result.',
    invalid: 'Check the highlighted input — showing the previous result.',
    error: 'Calculation failed — showing the previous result.',
  }[phase]

  if (result.fireDate === null || result.fireAgeByPerson === null) {
    return (
      <section className="results-panel" aria-labelledby="result-heading">
        <p className="eyebrow">Retirement outcome</p>
        <h2 id="result-heading">No FIRE date found</h2>
        <p className="results-panel__context">No feasible retirement date was found before the target age.</p>
      </section>
    )
  }

  const ages = [['You', result.fireAgeByPerson.you], ['Partner', result.fireAgeByPerson.partner]]
    .filter((entry): entry is [string, number] => entry[1] !== undefined)

  return (
    <section className="results-panel" aria-labelledby="result-heading">
      <header className="results-panel__header">
        <p className="eyebrow">Retirement outcome</p>
        <h2 id="result-heading">Financial independence</h2>
        <p className="results-panel__context">Based on the complete example assumptions.</p>
        {previousResultMessage !== null && <p className="result-freshness">{previousResultMessage}</p>}
      </header>

      <div className="fire-result">
        <p className="fire-result__label">FIRE date</p>
        <p className="fire-result__date">{formatDate(result.fireDate)}</p>
        <p className="fire-result__years">{formatTimeToFire(result.asOfDate, result.fireDate)}</p>
        {result.financialIndependenceDate !== null && result.financialIndependenceDate !== result.fireDate && <p className="fire-result__threshold">Financial independence reached — {formatDate(result.financialIndependenceDate)}</p>}
      </div>

      <dl className="age-results">
        {ages.map(([label, age]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd><span>{age}</span> years old</dd>
          </div>
        ))}
      </dl>

      <div className="result-basis">
        <span>FIRE number today</span><strong>{result.fireNumberTodayReal === null ? 'Not available' : new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD', maximumFractionDigits: 0 }).format(result.fireNumberTodayReal)}</strong>
        <span>Projection to age</span><strong>{result.targetAge}</strong>
      </div>
      <ImportantAssumptions result={result} />
      <SecondaryFireResults result={result} />
    </section>
  )
}

function ImportantAssumptions({ result }: { result: FireResult }) {
  const summary = result.ruleSetSummary as {
    projectionEnd?: Record<string, { metadata?: { sourceName?: string; effectiveFrom?: string; effectiveTo?: string }; appliedFuturePolicy?: string | null; projectedBeyondKnownHorizon?: boolean }>
    methodology?: { cpiProxy?: number; nationalNominalWageGrowthProxy?: number }
  }
  const materialWarnings = result.warnings.filter(({ code }) => !['NEGATIVE_INVESTABLE_SURPLUS'].includes(code))
  return <details className="important-assumptions">
    <summary>
      <span>Important assumptions and limitations</span>
      {materialWarnings.length > 0 && <strong>{materialWarnings.length} active</strong>}
    </summary>
    <div className="important-assumptions__body">
      {materialWarnings.length > 0 && <ul className="model-warning-list">{materialWarnings.map((warning) => <li key={`${warning.code}-${warning.message}`}><strong>{warning.code.replaceAll('_', ' ')}</strong><span>{warning.message}</span></li>)}</ul>}
      <ul className="assumption-list">
        <li>Results are deterministic estimates in today’s dollars; actual market returns and outcomes will vary.</li>
        <li>Legislated values are used where known. CPI-linked values use Inflation; AWOTE-linked caps use a separate national wage-growth proxy.</li>
        <li>Super access assumes retirement and the modelled condition of release. Age Pension residence requirements are assumed.</li>
        <li>The single deductions input is treated as expected total deductions and uses the statutory standard-deduction floor.</li>
      </ul>
      <details className="rule-provenance"><summary>Government-rule projection details</summary>
        <dl>{Object.entries(summary.projectionEnd ?? {}).map(([family, value]) => <div key={family}><dt>{family}</dt><dd>{value.projectedBeyondKnownHorizon ? `Projected — ${value.appliedFuturePolicy?.replaceAll('_', ' ')}` : 'Explicit rule'}{value.metadata?.effectiveTo ? ` after ${value.metadata.effectiveTo}` : ''}<small>{value.metadata?.sourceName}</small></dd></div>)}</dl>
        {summary.methodology && <p>CPI proxy {((summary.methodology.cpiProxy ?? 0) * 100).toFixed(1)}%; national wage proxy {((summary.methodology.nationalNominalWageGrowthProxy ?? 0) * 100).toFixed(1)}%.</p>}
      </details>
      <p className="reliance-note">This calculator does not recommend a financial product. Do not rely on it alone for a financial-product or tax decision; consider appropriately licensed professional advice.</p>
    </div>
  </details>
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
  const [draft, setDraft] = useState(() => loadCalculatorDraft(householdDraftFromInputs(initialInputs)))
  const [activeSection, setActiveSection] = useState<ActiveSection>('Household')
  const calculation = useFireCalculation(initialInputs, draft)
  useEffect(() => { saveCalculatorDraft(draft) }, [draft])
  const resetCalculator = () => {
    if (!window.confirm('Reset all calculator inputs to the example scenario?')) return
    clearCalculatorDraft()
    setDraft(householdDraftFromInputs(initialInputs))
    setActiveSection('Household')
  }
  const statusLabel = {
    current: 'Model current',
    debouncing: 'Update pending',
    calculating: 'Calculating',
    invalid: 'Check inputs',
    error: 'Calculation error',
  }[calculation.phase]
  const inputSection = {
    Household: <HouseholdSection draft={draft} onChange={setDraft} />,
    People: <PeopleSection draft={draft} onChange={setDraft} validationErrors={calculation.validationErrors} />,
    Investments: <InvestmentsSection draft={draft} onChange={setDraft} validationErrors={calculation.validationErrors} />,
    Expenses: <ExpensesSection draft={draft} onChange={setDraft} validationErrors={calculation.validationErrors} />,
    Mortgage: <MortgageSection draft={draft} onChange={setDraft} validationErrors={calculation.validationErrors} />,
    Assumptions: <AssumptionsSection draft={draft} onChange={setDraft} validationErrors={calculation.validationErrors} />,
  }[activeSection]

  return (
    <div className="app-shell">
      <header className="app-header">
        <div>
          <p className="app-header__kicker">Australian retirement modelling</p>
          <h1>FIRE planner</h1>
        </div>
        <div className="app-header__meta">
          <p className="app-header__date">As at <strong>{formatDate(initialInputs.asOfDate)}</strong></p>
          <p className="calculation-status" data-phase={calculation.phase} role="status" aria-live="polite" aria-atomic="true">
            <span className="calculation-status__dot" aria-hidden="true" />
            <span aria-hidden="true">{statusLabel}</span>
            <span className="sr-only">{calculation.announcement}</span>
          </p>
        </div>
      </header>
      <main className="workspace">
        <InputNavigation active={activeSection} onChange={setActiveSection} />
        {inputSection}
        {calculation.hasModelledDraftResult && calculation.result !== null
          ? <FireOutcome result={calculation.result} phase={calculation.phase} />
          : <section className="results-panel results-panel--unavailable" aria-labelledby="result-heading"><p className="eyebrow">Retirement outcome</p><h2 id="result-heading">Results unavailable</h2><p className="results-panel__context">Correct the highlighted inputs to calculate this restored scenario.</p></section>}
      </main>
      <footer className="app-footer"><span>Saved on this device</span><button type="button" className="text-action" onClick={resetCalculator}>Reset calculator</button></footer>
    </div>
  )
}

export default App
