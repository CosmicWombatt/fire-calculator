import './App.css'

import { calculateFirePlan, type FireInputs, type FireResult } from './engine'

const exampleInputs: FireInputs = {
  asOfDate: '2026-08-01',
  household: { relationshipStatus: 'couple', homeownership: 'homeowner', assumeAgePensionResidenceEligible: true },
  assumptions: {
    inflation: 0.025,
    nonSuperNominalReturnAfterTaxFees: 0.055,
    superAccumulationNominalReturnAfterTaxFees: 0.065,
    superRetirementNominalReturnAfterTaxFees: 0.055,
    targetAge: 95,
    targetEndingBalanceReal: 100_000,
    additionalWorkAfterFireMonths: 0,
  },
  people: [
    { id: 'you', dateOfBirth: '1984-11-18', superBalance: 310_000, annualSalaryExcludingSuper: 145_000, annualBonus: 0, annualSalarySacrifice: 10_000, annualTaxDeductions: 0, bonusQualifiesForSuper: false },
    { id: 'partner', dateOfBirth: '1987-04-09', superBalance: 220_000, annualSalaryExcludingSuper: 105_000, annualBonus: 0, annualSalarySacrifice: 5_000, annualTaxDeductions: 0, bonusQualifiesForSuper: false },
  ],
  nonSuper: { balance: 420_000 },
  expenses: [{ id: 'household-living', name: 'Household living expenses', annualAmount: 78_000 }],
  debts: [{
    id: 'home-mortgage', name: 'Home mortgage', type: 'mortgage',
    currentPrincipalBalance: 460_000,
    scheduledMonthlyRepaymentExcludingFees: 3_200,
    annualInterestRate: 0.058,
    annualFees: 0,
    repaymentType: 'principalAndInterest',
    minimumRingfencedOffsetBalance: 30_000,
    mortgageAtRetirement: 'continue_repayments',
  }],
}

const exampleResult = calculateFirePlan(exampleInputs)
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

function HouseholdSection() {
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
            <input id="as-of-date" type="date" defaultValue={exampleInputs.asOfDate} />
            <p className="field-help">The point from which projections begin.</p>
          </div>
        </div>

        <ChoiceRow legend="Relationship status" name="relationship" options={['Single', 'Couple']} selected="Couple" />
        <ChoiceRow legend="Homeownership" name="homeownership" options={['Homeowner', 'Non-homeowner']} selected="Homeowner" />

        <div className="field-row field-row--checkbox">
          <span className="field-label">Age Pension residence</span>
          <label className="checkbox-control">
            <input type="checkbox" defaultChecked />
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

function ChoiceRow({ legend, name, options, selected }: {
  legend: string
  name: string
  options: readonly string[]
  selected: string
}) {
  return (
    <fieldset className="field-row field-row--choice">
      <legend>{legend}</legend>
      <div className="segmented-control">
        {options.map((option) => (
          <label key={option}>
            <input type="radio" name={name} value={option} defaultChecked={option === selected} />
            <span>{option}</span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

function FireOutcome({ result }: { result: FireResult }) {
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
  return (
    <div className="app-shell">
      <header className="app-header">
        <div>
          <p className="app-header__kicker">Australian retirement modelling</p>
          <h1>FIRE planner</h1>
        </div>
        <div className="app-header__meta">
          <div><span>As of</span><strong>{formatDate(exampleResult.asOfDate)}</strong></div>
          <p className="calculation-status"><span aria-hidden="true" /> Model current</p>
        </div>
      </header>
      <main className="workspace">
        <InputNavigation />
        <HouseholdSection />
        <FireOutcome result={exampleResult} />
      </main>
    </div>
  )
}

export default App
