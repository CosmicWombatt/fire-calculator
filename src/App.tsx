import './App.css'

import { useState } from 'react'

import type { FireResult, InputValidationError } from './engine'
import type { CalculationPhase } from './features/calculator/calculationLifecycle'
import { exampleInputs } from './features/calculator/exampleInputs'
import {
  householdDraftFromInputs,
  type HouseholdDraft,
} from './features/calculator/householdDraft'
import { useFireCalculation } from './features/calculator/useFireCalculation'
const sections = ['Household', 'People', 'Investments', 'Expenses', 'Mortgage', 'Assumptions'] as const

function formatDate(value: string): string {
  const [year, month, day] = value.split('-').map(Number)
  return new Intl.DateTimeFormat('en-AU', {
    day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
  }).format(new Date(Date.UTC(year!, month! - 1, day!)))
}

function InputNavigation() {
  return (
    <nav className="section-nav" aria-label="Calculator sections">
      <p className="section-nav__label">Inputs</p>
      <ol>
        {sections.map((section, index) => (
          <li key={section}>
            <button
              type="button"
              className={`section-nav__item${index === 0 ? ' is-active' : ''}`}
              aria-current={index === 0 ? 'step' : undefined}
              disabled={index !== 0}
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
  validationErrors,
}: {
  draft: HouseholdDraft
  onChange: (draft: HouseholdDraft) => void
  validationErrors: readonly InputValidationError[]
}) {
  const dateError = validationErrors.find(({ path }) => path === 'asOfDate')

  return (
    <section className="input-panel" aria-labelledby="household-heading">
      <header className="input-panel__header">
        <p className="eyebrow">Inputs / Household</p>
        <h2 id="household-heading">Household</h2>
        <p>Set the household structure used throughout the model.</p>
      </header>

      <form className="household-form">
        <div className="field-row">
          <label htmlFor="as-of-date">As-of date</label>
          <div className="field-control">
            <input
              id="as-of-date"
              type="date"
              value={draft.asOfDate}
              aria-invalid={dateError === undefined ? undefined : true}
              aria-describedby={dateError === undefined ? 'as-of-date-help' : 'as-of-date-help as-of-date-error'}
              onChange={(event) => onChange({ ...draft, asOfDate: event.target.value })}
            />
            <p className="field-help" id="as-of-date-help">The point from which projections begin.</p>
            {dateError !== undefined && <p className="field-error" id="as-of-date-error">{dateError.message}</p>}
          </div>
        </div>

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

        <div className="field-row field-row--checkbox">
          <span className="field-label">Age Pension residence</span>
          <label className="checkbox-control">
            <input
              type="checkbox"
              checked={draft.assumeAgePensionResidenceEligible}
              onChange={(event) => onChange({
                ...draft,
                assumeAgePensionResidenceEligible: event.target.checked,
              })}
            />
            <span>Assume residence requirements are met</span>
          </label>
        </div>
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
        <p className="fire-result__label">Earliest FIRE date</p>
        <p className="fire-result__date">{formatDate(result.fireDate)}</p>
        {result.yearsToFire !== null && (
          <p className="fire-result__years">
            {result.yearsToFire.toLocaleString('en-AU', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} years from the as-of date
          </p>
        )}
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
        <span>As of</span><strong>{formatDate(result.asOfDate)}</strong>
        <span>Projection to age</span><strong>{result.targetAge}</strong>
      </div>
    </section>
  )
}

function App() {
  const [draft, setDraft] = useState(() => householdDraftFromInputs(exampleInputs))
  const calculation = useFireCalculation(exampleInputs, draft)
  const statusLabel = {
    current: 'Model current',
    debouncing: 'Update pending',
    calculating: 'Calculating',
    invalid: 'Check inputs',
    error: 'Calculation error',
  }[calculation.phase]

  return (
    <div className="app-shell">
      <header className="app-header">
        <div>
          <p className="app-header__kicker">Australian retirement modelling</p>
          <h1>FIRE planner</h1>
        </div>
        <div className="app-header__meta">
          <div><span>As of</span><strong>{formatDate(calculation.result.asOfDate)}</strong></div>
          <p className="calculation-status" data-phase={calculation.phase} role="status" aria-live="polite" aria-atomic="true">
            <span className="calculation-status__dot" aria-hidden="true" />
            <span aria-hidden="true">{statusLabel}</span>
            <span className="sr-only">{calculation.announcement}</span>
          </p>
        </div>
      </header>
      <main className="workspace">
        <InputNavigation />
        <HouseholdSection draft={draft} onChange={setDraft} validationErrors={calculation.validationErrors} />
        <FireOutcome result={calculation.result} phase={calculation.phase} />
      </main>
    </div>
  )
}

export default App
