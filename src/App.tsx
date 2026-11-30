import './App.css'

import { useEffect, useLayoutEffect, useState } from 'react'

import { analytics, changeUsageCounts, usageCountsStatus } from './analytics'
import ockerCalcsLogo from './assets/brand/ocker-calcs-logo.png'
import { calculateExactAge, type FireInputs, type FireResult, type ModelWarning, type ModelWarningCode } from './engine'
import type { CalculationPhase } from './features/calculator/calculationLifecycle'
import { exampleInputs } from './features/calculator/exampleInputs'
import { buildFireProjectionCsv, buildFireScenarioSummary, fireExportFileName, type FireExportKind } from './features/calculator/fireExport'
import { downloadFile } from './features/downloadFile'
import { GovernmentValuesUsed } from './features/calculator/GovernmentValuesUsed'
import {
  householdDraftFromInputs,
  withYourHome,
  type HouseholdDraft,
} from './features/calculator/householdDraft'
import { importantAssumptionLines } from './features/calculator/resultAssumptions'
import { useFireCalculation } from './features/calculator/useFireCalculation'
import { PeopleSection } from './features/calculator/PeopleSection'
import { InvestmentsSection } from './features/calculator/InvestmentsSection'
import { AssumptionsSection } from './features/calculator/AssumptionsSection'
import { MortgageSection } from './features/calculator/MortgageSection'
import { ExpensesSection } from './features/calculator/ExpensesSection'
import { localTodayISODate } from './features/calculator/sessionDate'
import { ProjectionByYear } from './features/calculator/ProjectionByYear'
import { SecondaryFireResults } from './features/calculator/SecondaryFireResults'
import { solverFailureLines } from './features/calculator/fireResultView'
import { YourPlanSection } from './features/calculator/YourPlanSection'
import { clearCalculatorDraft, loadCalculatorDraftLoadState, saveCalculatorDraft } from './features/calculator/calculatorPersistence'
import { DebtRecyclingPage } from './features/debt-recycling/DebtRecyclingPage'
import { formatHeadlineMoney } from './features/displayMoney'
import { applyView, routes, viewFromPath, type ProductView } from './routes'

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

function formatDate(value: string, includeDay = true): string {
  const [year, month, day] = value.split('-').map(Number)
  const formatted = new Intl.DateTimeFormat('en-AU', {
    day: includeDay ? 'numeric' : undefined, month: 'short', year: 'numeric', timeZone: 'UTC',
  }).format(new Date(Date.UTC(year!, month! - 1, day!)))
  return includeDay ? formatted : formatted.replace(/^Sept /, 'Sep ')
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

function InputNavigation({ active, modelsMortgage, onChange }: {
  active: ActiveSection
  modelsMortgage: boolean
  onChange: (section: ActiveSection) => void
}) {
  let index = 0
  return (
    <nav className="section-nav" aria-label="Calculator sections" onFocus={(event) => {
      const nav = event.currentTarget
      const button = event.target
      // The browser can leave a partially visible button clipped at the scroll edge.
      if (nav.scrollWidth > nav.clientWidth && button.matches('.section-nav__item:focus-visible')) {
        button.scrollIntoView({ block: 'nearest', inline: 'nearest' })
      }
    }}>
      {sectionGroups.map((group) => <div className="section-nav__group" key={group.label}>
        <p className="section-nav__label">{group.label}</p>
        <ol>
          {group.sections.map(([section, label]) => {
            if (section === 'Mortgage' && !modelsMortgage) return null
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

export function HouseholdSection({
  draft,
  onChange,
  projectionEndDate,
}: {
  draft: HouseholdDraft
  onChange: (draft: HouseholdDraft) => void
  projectionEndDate?: FireResult['projectionEndDate']
}) {
  const visiblePeople = draft.people.slice(0, draft.relationshipStatus === 'single' ? 1 : 2)
  const ageLabel = (dateOfBirth: string) => {
    try {
      return `Age ${calculateExactAge(dateOfBirth, draft.asOfDate)}`
    } catch (error) {
      if (error instanceof RangeError) return 'Not available'
      throw error
    }
  }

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
          legend="Your home"
          name="yourHome"
          options={[
            { label: 'Renting', value: 'renting' },
            { label: 'Own with a mortgage', value: 'ownWithMortgage' },
            { label: 'Own outright', value: 'ownOutright' },
          ]}
          selected={draft.yourHome}
          onChange={(yourHome) => onChange(withYourHome(draft, yourHome))}
        />
      </form>
      <dl className="secondary-detail-list" aria-label="Household details">
        {visiblePeople.map((person, index) => (
          <div key={person.id}>
            <dt>{index === 0 ? 'You' : 'Partner'}</dt>
            <dd>{ageLabel(person.dateOfBirth)}</dd>
          </div>
        ))}
        {projectionEndDate !== undefined && (
          <div>
            <dt>Plan ends</dt>
            <dd>{formatDate(projectionEndDate, false)}</dd>
          </div>
        )}
      </dl>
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
      <div className={options.length === 3 ? 'segmented-control segmented-control--three' : 'segmented-control'}>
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

function ResultMeta({ result, phase, statusLabel, announcement }: { result?: Pick<FireResult, 'asOfDate' | 'modelVersion'>; phase: CalculationPhase; statusLabel: string; announcement: string }) {
  return <div className="result-meta">
    {result !== undefined && <p>As at <strong>{formatDate(result.asOfDate)}</strong> · Calculator version <strong>{result.modelVersion}</strong></p>}
    <p className="calculation-status" data-phase={phase} role="status" aria-live="polite" aria-atomic="true">
      <span className="calculation-status__dot" aria-hidden="true" />
      <span aria-hidden="true">{statusLabel}</span>
      <span className="sr-only">{phase === 'current' ? 'Results are up to date.' : announcement}</span>
    </p>
  </div>
}

function FireExport({ result, inputs, phase }: { result: FireResult; inputs: FireInputs | null; phase: CalculationPhase }) {
  const disabled = phase !== 'current' || inputs === null
  const description = disabled ? 'fire-export-availability' : undefined

  function save(kind: FireExportKind) {
    if (disabled) return
    const content = kind === 'csv' ? buildFireProjectionCsv(result, inputs) : buildFireScenarioSummary(result, inputs)
    const mimeType = kind === 'csv' ? 'text/csv;charset=utf-8' : 'application/json'
    downloadFile(content, fireExportFileName(kind, result), mimeType)
    analytics.exportFile('fire', kind)
  }

  return <section className="fire-export" aria-labelledby="fire-export-heading">
    <h3 id="fire-export-heading">Export</h3>
    <div className="fire-export__actions">
      <button type="button" disabled={disabled} aria-describedby={description} onClick={() => save('csv')}>Download monthly projection (CSV)</button>
      <button type="button" disabled={disabled} aria-describedby={description} onClick={() => save('summary')}>Download scenario summary</button>
    </div>
    {disabled && <p id={description}>Available when results are up to date.</p>}
    <p>These files contain the figures you entered, including dates of birth. They're created on this device and aren't sent anywhere.</p>
  </section>
}

function ResultsFoot({ onOpenMethodology, onOpenChecks }: {
  onOpenMethodology: () => void
  onOpenChecks: () => void
}) {
  return <footer className="results-foot">
    <button type="button" className="text-action" onClick={onOpenMethodology}>How this is calculated</button>
    <button type="button" className="text-action" onClick={onOpenChecks}>How the calculators have been checked</button>
    <p>The same inputs give the same results in the same browser, on the same calculator version and as-at date.</p>
  </footer>
}

export function FireOutcome({ result, resultInputs, assumptionLines, phase, exampleScenario, statusLabel, announcement, onOpenMethodology, onOpenChecks }: {
  result: FireResult
  resultInputs: FireInputs | null
  assumptionLines: readonly string[]
  phase: CalculationPhase
  exampleScenario: boolean
  statusLabel: string
  announcement: string
  onOpenMethodology: () => void
  onOpenChecks: () => void
}) {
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
        <ResultMeta result={result} phase={phase} statusLabel={statusLabel} announcement={announcement} />
        <h2 id="result-heading">No FIRE date found</h2>
        {previousResultMessage !== null && <p className="result-freshness">{previousResultMessage}</p>}
        {result.financialIndependenceDate === null ? (
          <p className="results-panel__context">No feasible retirement date was found before the target age.</p>
        ) : result.strategyReadyDate === null ? (
          <p className="results-panel__context">Core financial independence is reached in {formatDate(result.financialIndependenceDate!)}, but the selected retirement cash reserve is not fully funded within the current plan horizon.</p>
        ) : (
          <p className="results-panel__context">Your retirement strategy is ready from {formatDate(result.strategyReadyDate)}, but no final planned retirement date is found within the current plan horizon.</p>
        )}
        <PlanningContext result={result} />
        <ProjectionByYear result={result} />
        <ImportantAssumptions result={result} lines={assumptionLines} />
        <FireExport result={result} inputs={resultInputs} phase={phase} />
        <ResultsFoot onOpenMethodology={onOpenMethodology} onOpenChecks={onOpenChecks} />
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
        <ResultMeta result={result} phase={phase} statusLabel={statusLabel} announcement={announcement} />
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
      <PlanningContext result={result} />
      <ProjectionByYear result={result} />
      <ImportantAssumptions result={result} lines={assumptionLines} />
      <FireExport result={result} inputs={resultInputs} phase={phase} />
      <ResultsFoot onOpenMethodology={onOpenMethodology} onOpenChecks={onOpenChecks} />
    </section>
  )
}

function PlanningContext({ result }: { result: FireResult }) {
  const personCount = result.superAccessByPerson
    ? Object.keys(result.superAccessByPerson).length
    : result.projection[0]?.people.length ?? 0

  return (
    <section className="secondary-detail secondary-detail--tertiary planning-context" aria-labelledby="planning-context-heading">
      <h3 id="planning-context-heading">Planning context</h3>
      <div className="result-basis">
        <span>Investments needed to retire today<small>Core accessible investments required if retirement began today, before any selected retirement cash reserve.</small></span>
        <strong>{result.fireNumberTodayReal === null ? 'Not available' : formatHeadlineMoney(result.fireNumberTodayReal)}</strong>
        <span>{personCount > 1 ? 'Plan runs until the younger person reaches' : 'Plan runs until age'}</span>
        <strong>Age {result.targetAge}</strong>
      </div>
    </section>
  )
}

function ImportantAssumptions({ result, lines }: { result: FireResult; lines: readonly string[] }) {
  const attentionCodes = new Set([
    'AUTHORITATIVE_SIMULATION_INCONSISTENCY',
    'SOLVER_FAILED_TO_BRACKET',
    'UNSUPPORTED_RULE_INDEXATION',
    'NEGATIVE_INVESTABLE_SURPLUS',
  ])
  const displayWarnings = result.warnings.filter(({ code }, index, warnings) =>
    code !== 'RULES_REFRESH_OVERDUE' && warnings.findIndex((warning) => warning.code === code) === index,
  )
  const attention = displayWarnings.filter(({ code }) => attentionCodes.has(code))
  const notes = displayWarnings.filter(({ code }) => !attentionCodes.has(code) && code !== 'RULES_PROJECTED_BEYOND_KNOWN_HORIZON')
  return <div className="important-assumptions">
    {attention.length > 0 && <details className="attention-disclosure">
      <summary><span>Needs attention</span><strong>{attention.length}</strong></summary>
      <ul className="model-warning-list">{attention.map((warning) => {
        const lines = warning.code === 'SOLVER_FAILED_TO_BRACKET' ? solverFailureLines(result) : []
        return <li key={warning.code}>
          <strong>{warningTitle(warning.code)}</strong>
          {lines.length > 0 ? lines.map((line) => <span key={line}>{line}</span>) : <span>{warningDetail(warning)}</span>}
        </li>
      })}</ul>
    </details>}
    <details onToggle={(event) => {
      if (event.currentTarget.open && event.target === event.currentTarget) analytics.sectionOpened('important_assumptions')
    }}>
      <summary><span>Important assumptions</span></summary>
      <div className="important-assumptions__body">
      {notes.length > 0 && <ul className="model-warning-list">{notes.map((warning) => <li key={`${warning.code}-${warning.message}`}><strong>{warningTitle(warning.code)}</strong><span>{warningDetail(warning)}</span></li>)}</ul>}
      <ul className="assumption-list">
        {lines.map((line) => <li key={line}>{line}</li>)}
      </ul>
      <p className="reliance-note">These results are estimates based on your inputs and assumptions. They can change if your circumstances, the assumptions or future government rules change. This calculator does not recommend any financial product. For personal tax or financial-product decisions, consider advice from an appropriately licensed professional.</p>
      </div>
    </details>
    <GovernmentValuesUsed summary={result.ruleSetSummary} onOpen={() => analytics.sectionOpened('government_values')} />
  </div>
}

function warningTitle(code: ModelWarningCode): string {
  return ({
    DIV293_APPLIES: 'Additional tax applies to concessional super contributions',
    DIV296_NOT_MODELLED: 'Tax on large super balances is not included',
    MLS_NOT_MODELLED: 'Medicare Levy Surcharge is not included',
    HELP_NOT_MODELLED: 'Student loan repayments are not included',
    AGE_PENSION_TAX_APPROXIMATED: 'Tax on Age Pension income is simplified',
    AGE_PENSION_RATE_INDEXATION_APPROXIMATED: 'Future Age Pension rates are estimated',
    AGE_PENSION_RESIDENCE_ASSUMED: 'Age Pension residence eligibility is assumed',
    AUTHORITATIVE_SIMULATION_INCONSISTENCY: 'This result could not be verified reliably',
    SOLVER_FAILED_TO_BRACKET: 'This result could not be verified reliably',
    UNSUPPORTED_RULE_INDEXATION: 'A future government value could not be estimated',
    RULES_PROJECTED_BEYOND_KNOWN_HORIZON: 'Future government values are estimated',
    RULES_REFRESH_OVERDUE: 'Government rules may be out of date',
    NEGATIVE_INVESTABLE_SURPLUS: 'Working cash flow is negative',
    CGT_MINIMUM_RATE_EXEMPTION_NOT_MODELLED: 'Some minimum-rate CGT exemptions are not modelled',
  } satisfies Record<ModelWarningCode, string>)[code] ?? 'Calculation issue'
}

function warningDetail(warning: ModelWarning): string {
  const { code } = warning
  return ({
    DIV293_APPLIES: 'Division 293 may apply based on the income included in the calculation.',
    DIV296_NOT_MODELLED: 'The calculation does not separately estimate Division 296 tax on large super balances.',
    MLS_NOT_MODELLED: 'Your actual tax may be higher if the surcharge applies.',
    HELP_NOT_MODELLED: 'HELP or HECS repayments are not deducted from take-home pay.',
    AGE_PENSION_TAX_APPROXIMATED: 'Age Pension is included as available cash using a simplified retirement-tax treatment.',
    AGE_PENSION_RATE_INDEXATION_APPROXIMATED: 'Rates are projected using your inflation assumption at normal adjustment dates.',
    AGE_PENSION_RESIDENCE_ASSUMED: 'Check that your household meets the residence rules.',
    RULES_PROJECTED_BEYOND_KNOWN_HORIZON: 'Values beyond published schedules use the method shown under Government values used.',
    RULES_REFRESH_OVERDUE: 'Government rules may be out of date',
    NEGATIVE_INVESTABLE_SURPLUS: 'Income after tax is below current spending and commitments, so accessible investments reduce while you are working.',
    AUTHORITATIVE_SIMULATION_INCONSISTENCY: 'Part of this result could not be checked reliably. Review the inputs before relying on it.',
    SOLVER_FAILED_TO_BRACKET: 'A reliable retirement funding requirement could not be found for these inputs.',
    UNSUPPORTED_RULE_INDEXATION: 'A required future government value could not be estimated using a supported method.',
    CGT_MINIMUM_RATE_EXEMPTION_NOT_MODELLED: 'The simplified future-CGT calculation may not reproduce exemptions available in some circumstances, including relevant Age Pension cases.',
  } satisfies Record<ModelWarningCode, string>)[code] ?? 'Part of this result could not be calculated reliably. Review the inputs before relying on this result.'
}

function ProductHeader({ view, onNavigate }: { view: ProductView; onNavigate: (view: ProductView) => void }) {
  const destinations: Array<[ProductView, string]> = [['home', 'Home'], ['fire', 'FIRE Planner'], ['debt-recycling', 'Debt Recycling'], ['about', 'About']]
  const links = destinations.map(([destination, label]) => (
    <button
      key={destination}
      type="button"
      aria-current={view === destination ? 'page' : undefined}
      onClick={(event) => {
        const menu = event.currentTarget.closest<HTMLDetailsElement>('.product-menu')
        if (menu !== null) menu.open = false
        onNavigate(destination)
      }}
    >{label}</button>
  ))
  return <header className="product-header">
    <button type="button" className="product-identity" aria-label="Ocker Calcs home" onClick={() => onNavigate('home')}>
      <img src={ockerCalcsLogo} alt="Ocker Calcs" />
    </button>
    <nav className="product-nav product-nav--desktop" aria-label="Product navigation">{links}</nav>
    <details className="product-menu" onKeyDown={(event) => {
      const menu = event.currentTarget
      if (event.key !== 'Escape' || !menu.open) return
      event.preventDefault()
      menu.open = false
      requestAnimationFrame(() => menu.querySelector('summary')?.focus())
    }}>
      <summary>Menu</summary>
      <nav aria-label="Product navigation">{links}</nav>
    </details>
  </header>
}

function focusAfterRender(id = 'main-content') {
  requestAnimationFrame(() => document.getElementById(id)?.focus())
}

function HomeView({ onOpenFire, onOpenDebtRecycling, onOpenPrivacy }: {
  onOpenFire: () => void
  onOpenDebtRecycling: () => void
  onOpenPrivacy: () => void
}) {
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
        <div className="calculator-entry__actions"><button type="button" className="primary-action" onClick={onOpenFire}>Open FIRE Planner</button><a href="#fire-methodology" onClick={() => analytics.sectionOpened('methodology')}>Methodology and assumptions</a></div>
      </article>
      <article className="calculator-entry">
        <div><h3>Debt Recycling</h3><p>Compare offsetting your mortgage, investing directly and debt recycling using the same monthly excess cash.</p></div>
        <div className="calculator-entry__actions"><button type="button" className="primary-action" onClick={onOpenDebtRecycling}>Open Debt Recycling</button></div>
      </article>
    </section>
    <section className="fire-methodology" id="fire-methodology" aria-labelledby="fire-methodology-heading" tabIndex={-1}>
      <h2 id="fire-methodology-heading" tabIndex={-1}>How the FIRE calculation works</h2>
      <p>The calculator projects your household month by month using the income, spending, investments, super, mortgage and assumptions you enter. It tracks the period before each person can access super, then continues through retirement to the plan-through age and ending balance you choose.</p>
      <p>For each possible retirement month, it runs the retirement plan forward and checks whether accessible investments can cover every required month through the planning horizon, including Australian tax and Age Pension rules where relevant. The result comes from that projection, with no fixed safe-withdrawal-rate or 25× expenses shortcut.</p>
      <p>Results are estimates and will change with the assumptions you use.</p>
    </section>
    <div className="local-data">
      <p className="local-data-note">Your calculator figures are processed and saved in this browser. No account is required. Usage counts never include your figures.</p>
      <button type="button" className="text-action" onClick={onOpenPrivacy}>Privacy and usage counts</button>
    </div>
  </main>
}

export function AboutView({ browserOptOut, checked, saved, onUsageCountsChange }: {
  browserOptOut: boolean
  checked: boolean
  saved: boolean
  onUsageCountsChange: (on: boolean) => void
}) {
  return <main className="about-page" id="main-content" tabIndex={-1}>
    <p className="eyebrow">About</p>
    <h1>About these calculators</h1>
    <p>This site provides Australian financial planning calculators for exploring possible outcomes using your own figures and assumptions.</p>
    <p>Calculator drafts are stored in this browser. Results are estimates and should not be relied on alone for financial-product or tax decisions.</p>
    <section className="privacy-usage-counts" id="privacy-usage-counts" aria-labelledby="privacy-usage-counts-heading" tabIndex={-1}>
      <h2 id="privacy-usage-counts-heading">Privacy and usage counts</h2>
      <p>This site counts page visits, the website that linked to it (if any), which result sections are opened, exports, resets and errors, to see how the calculators are used. The figures you enter, your results and your household details are never sent. No cookies are used, and nothing that identifies you is stored on this device. The counts go to GoatCounter, which stores them in Finland and Germany. GoatCounter records the visitor's country, but doesn't store IP addresses, and it forgets which browser sent a count after 8 hours.</p>
      <label className="checkbox-control">
        <input type="checkbox" checked={checked && !browserOptOut} disabled={browserOptOut} onChange={(event) => onUsageCountsChange(event.currentTarget.checked)} />
        Send usage counts
      </label>
      {browserOptOut && <p>Usage counts are off because your browser asks sites not to track you.</p>}
      <div role="status">{!saved && <p>This choice couldn't be saved on this device.</p>}</div>
    </section>
    <section className="calculator-checks" id="calculator-checks" aria-labelledby="calculator-checks-heading" tabIndex={-1}>
      <h2 id="calculator-checks-heading">How the calculators have been checked</h2>
      <h3>Checked against official examples and formulas</h3>
      <ul>
        <li>ATO and legislation examples and formulas for income tax, tax offsets, the standard work deduction and Medicare levy reductions.</li>
        <li>ATO examples and figures for employer super contributions, contribution limits and contributions tax, plus a worked Division 293 example.</li>
        <li>Services Australia figures for the Age Pension income and assets tests and deeming, and legislated rounding rules for Age Pension indexation.</li>
        <li>Official rules for super preservation age and the Division 296 warning threshold.</li>
      </ul>
      <h3>Checked against separately written reference code</h3>
      <ul>
        <li>A single mortgage with an offset, and the opening debt recycling split inside FIRE.</li>
        <li>Super access dates and the funding needed before super is available.</li>
        <li>Retirement cash flows and withdrawal order in selected cases, including when retirement phase starts, how the cash reserve is held and the effect of future capital gains tax at zero-income tax rates.</li>
        <li>The order in which FIRE checks possible retirement months.</li>
        <li>Staggered fixed and Stepped loan split cases in standalone Debt Recycling.</li>
      </ul>
      <h3>Checked only for internal consistency</h3>
      <ul>
        <li>The FIRE search and retirement simulation as a whole, and the standalone Debt Recycling calculator as a whole.</li>
        <li>Retirement allocations between partners with unequal investment shares, and how their individual amounts add up to the household total.</li>
        <li>Multiple mortgages tracked over many months, the amount needed at retirement under progressive tax, and ongoing debt recycling after the FIRE projection starts.</li>
      </ul>
      <h3>Government values last checked</h3>
      <p><time dateTime="2026-11-25">25 November 2026</time></p>
      <p>These checks describe how the calculators are tested. They don't confirm the result for any household.</p>
    </section>
  </main>
}

const draftFallbackNotices = {
  'pre-v6': "Your saved scenario is from an earlier version of the calculator and can't be restored. The example scenario is shown instead.",
  unreadable: "Your saved scenario couldn't be restored. The example scenario is shown instead.",
}

const draftStorageLabels = {
  example: 'Example figures',
  saved: 'Saved on this device',
  unsaved: 'Not saved on this device',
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
  const [hydratedDraft] = useState(() => loadCalculatorDraftLoadState(householdDraftFromInputs(initialInputs)))
  const [draft, setDraft] = useState(() => hydratedDraft.draft)
  const [showInvestmentMigrationNotice, setShowInvestmentMigrationNotice] = useState(
    hydratedDraft.investmentReturnsMigrated,
  )
  const [storageNotice, setStorageNotice] = useState(
    () => hydratedDraft.fallbackReason === undefined ? undefined : draftFallbackNotices[hydratedDraft.fallbackReason],
  )
  const [draftStorageStatus, setDraftStorageStatus] = useState<keyof typeof draftStorageLabels>(
    () => hydratedDraft.saved && hydratedDraft.fallbackReason === undefined ? 'saved' : 'example',
  )
  const exampleScenario = draftStorageStatus === 'example'
  const [activeSection, setActiveSection] = useState<ActiveSection>('Household')
  const [view, setView] = useState<ProductView>(() => viewFromPath(window.location.pathname))
  const [usageCounts, setUsageCounts] = useState(() => ({ ...usageCountsStatus(), saved: true }))
  const updateUsageCounts = (on: boolean) => {
    const saved = changeUsageCounts(on)
    setUsageCounts({ ...usageCountsStatus(), saved })
  }
  const modelsMortgage = draft.yourHome === 'ownWithMortgage' && draft.mortgage !== null
  if (activeSection === 'Mortgage' && !modelsMortgage) {
    setActiveSection('Household')
  }
  const calculation = useFireCalculation(initialInputs, draft)
  const saveDraft = (nextDraft: HouseholdDraft, investmentMigrationPending: boolean) => {
    const saved = saveCalculatorDraft(nextDraft, investmentMigrationPending)
    if (!saved) analytics.holdError('storage_unavailable', 'fire')
    setDraftStorageStatus(saved ? 'saved' : 'unsaved')
  }
  const updateDraft = (nextDraft: HouseholdDraft) => {
    setDraft(nextDraft)
    saveDraft(nextDraft, showInvestmentMigrationNotice)
  }
  const dismissInvestmentMigrationNotice = () => {
    setShowInvestmentMigrationNotice(false)
    saveDraft(draft, false)
    focusAfterRender()
  }
  const dismissStorageNotice = () => {
    setStorageNotice(undefined)
    focusAfterRender()
  }
  const resetCalculator = () => {
    if (!window.confirm('Reset the calculator to the example figures? This deletes the FIRE Planner scenario saved on this device.')) return
    analytics.reset('fire')
    calculation.discardResult()
    const cleared = clearCalculatorDraft()
    if (!cleared) analytics.error('reset_not_deleted', 'fire')
    setDraft(householdDraftFromInputs(initialInputs))
    setDraftStorageStatus('example')
    setShowInvestmentMigrationNotice(false)
    setStorageNotice(cleared ? undefined : "Your saved scenario couldn't be deleted from this device.")
    setActiveSection('Household')
  }
  const statusLabel = {
    current: 'Results up to date',
    debouncing: calculation.result === null ? 'Calculating' : 'Update pending',
    calculating: 'Calculating',
    invalid: 'Check inputs',
    error: 'Calculation error',
  }[calculation.phase]
  const inputSection = {
    Household: <HouseholdSection
      draft={draft}
      onChange={updateDraft}
      projectionEndDate={calculation.phase === 'current' ? calculation.result?.projectionEndDate : undefined}
    />,
    People: <PeopleSection draft={draft} onChange={updateDraft} validationErrors={calculation.validationErrors} />,
    Investments: <InvestmentsSection draft={draft} onChange={updateDraft} validationErrors={calculation.validationErrors} />,
    Expenses: <ExpensesSection draft={draft} onChange={updateDraft} validationErrors={calculation.validationErrors} />,
    Mortgage: modelsMortgage ? <MortgageSection draft={draft} onChange={updateDraft} validationErrors={calculation.validationErrors} /> : null,
    Assumptions: <AssumptionsSection draft={draft} onChange={updateDraft} validationErrors={calculation.validationErrors} />,
    Plan: <YourPlanSection draft={draft} onChange={updateDraft} validationErrors={calculation.validationErrors} warnings={calculation.result?.warnings ?? []} />,
  }[activeSection]

  const navigate = (nextView: ProductView, focusTarget = 'main-content') => {
    applyView(nextView, 'push')
    setView(nextView)
    focusAfterRender(focusTarget)
  }
  useLayoutEffect(() => {
    applyView(viewFromPath(window.location.pathname), 'replace')
  }, [])
  useEffect(() => {
    const handlePopState = () => {
      const nextView = viewFromPath(window.location.pathname)
      applyView(nextView, 'replace')
      setView(nextView)
    }
    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [])
  useLayoutEffect(() => {
    analytics.pageView(routes[view].page)
    if (view === 'fire' && hydratedDraft.fallbackReason !== undefined) {
      analytics.error('saved_draft_unreadable', 'fire')
    }
  }, [view, hydratedDraft.fallbackReason])
  const openMethodology = (focusId: 'fire-methodology' | 'fire-methodology-heading') => {
    analytics.sectionOpened('methodology')
    applyView('home', 'push')
    setView('home')
    requestAnimationFrame(() => {
      const methodology = document.getElementById('fire-methodology')
      document.getElementById(focusId)?.focus({ preventScroll: true })
      methodology?.scrollIntoView({ block: 'start' })
    })
  }

  const openChecks = () => navigate('about', 'calculator-checks')

  return (
    <div className="app-shell">
      <ProductHeader view={view} onNavigate={navigate} />
      {view === 'home' && <HomeView
        onOpenFire={() => navigate('fire')}
        onOpenDebtRecycling={() => navigate('debt-recycling')}
        onOpenPrivacy={() => navigate('about', 'privacy-usage-counts')}
      />}
      {view === 'about' && <AboutView {...usageCounts} onUsageCountsChange={updateUsageCounts} />}
      {view === 'terms' && <main className="about-page" id="main-content" tabIndex={-1}><h1>Terms of use</h1></main>}
      {view === 'privacy' && <main className="about-page" id="main-content" tabIndex={-1}><h1>Privacy</h1></main>}
      {view === 'changes' && <main className="about-page" id="main-content" tabIndex={-1}><h1>Changes</h1></main>}
      {view === 'debt-recycling' && <DebtRecyclingPage onOpenChecks={openChecks} />}
      {view === 'fire' && <>
        <div className="calculator-header" id="main-content" tabIndex={-1}>
          <div><h1>FIRE Planner</h1><p>Estimate when your household could retire.</p></div>
          <button type="button" className="text-action" onClick={() => openMethodology('fire-methodology')}>Methodology and assumptions</button>
        </div>
        {exampleScenario && <aside className="example-scenario"><strong>Example figures are shown.</strong><span>Edit any field to start your plan.</span></aside>}
        {showInvestmentMigrationNotice && <aside className="migration-notice" aria-label="Investment return assumptions updated"><div><strong>Investment return assumptions updated</strong><span>Review Returns &amp; horizon. Investment tax is now estimated separately from the return you enter.</span></div><button type="button" className="text-action" onClick={dismissInvestmentMigrationNotice}>Dismiss</button></aside>}
        {storageNotice !== undefined && <aside className="migration-notice" aria-label={storageNotice}>
          <div><span>{storageNotice}</span></div>
          <button type="button" className="text-action" onClick={dismissStorageNotice}>Dismiss</button>
        </aside>}
        <main className="workspace">
          <InputNavigation active={activeSection} modelsMortgage={modelsMortgage} onChange={setActiveSection} />
          {inputSection}
          {calculation.result !== null
            ? <FireOutcome
              result={calculation.result}
              resultInputs={calculation.resultInputs}
              assumptionLines={importantAssumptionLines(calculation.resultInputs)}
              phase={calculation.phase}
              exampleScenario={exampleScenario}
              statusLabel={statusLabel}
              announcement={calculation.announcement}
              onOpenMethodology={() => openMethodology('fire-methodology-heading')}
              onOpenChecks={openChecks}
            />
            : (
              <section className="results-panel results-panel--unavailable" aria-labelledby="result-heading">
                <ResultMeta phase={calculation.phase} statusLabel={statusLabel} announcement={calculation.announcement} />
                <h2 id="result-heading">
                  {calculation.phase === 'invalid' || calculation.phase === 'error' ? 'Results unavailable' : 'Calculating results'}
                </h2>
                {calculation.phase === 'invalid' && <p className="results-panel__context">Correct the highlighted inputs to see results.</p>}
                {calculation.phase === 'error' && <p className="results-panel__context">The calculation couldn't be completed. Check your inputs or reset to the example figures.</p>}
              </section>
            )}
        </main>
        <footer className="app-footer"><span>{draftStorageLabels[draftStorageStatus]}</span><button type="button" className="text-action" onClick={resetCalculator}>Reset calculator to example figures</button></footer>
      </>}
    </div>
  )
}

export default App
