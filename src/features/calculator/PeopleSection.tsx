import type { InputValidationError } from '../../engine'
import { MoneyInput, PercentInput } from './NumericInput'
import type { HouseholdDraft, PersonDraft } from './householdDraft'
import { salaryGrowthContext } from './salaryGrowthContext'

interface PeopleSectionProps {
  draft: HouseholdDraft
  onChange: (draft: HouseholdDraft) => void
  validationErrors: readonly InputValidationError[]
}

export function PeopleSection({
  draft,
  onChange,
  validationErrors,
}: PeopleSectionProps) {
  const { mortgage } = draft
  const modelsMortgage = draft.yourHome === 'ownWithMortgage' && mortgage !== null
  const debtRecyclingEnabled = modelsMortgage && mortgage.debtRecyclingEnabled
  const visiblePeople = draft.people.slice(
    0,
    draft.relationshipStatus === 'single' ? 1 : 2,
  )
  const updatePerson = (index: number, person: PersonDraft) => {
    const people = [...draft.people]
    people[index] = person
    onChange({ ...draft, people })
  }

  return (
    <section className="input-panel people-panel" aria-labelledby="people-heading">
      <header className="input-panel__header">
        <p className="eyebrow">Your situation</p>
        <h2 id="people-heading">Income &amp; super</h2>
      </header>

      <form className="people-form">
        {visiblePeople.map((person, index) => (
          <PersonSection
            key={person.id}
            label={index === 0 ? 'You' : 'Partner'}
            index={index}
            person={person}
            inflationDraft={draft.assumptions.inflation}
            debtRecyclingEnabled={debtRecyclingEnabled}
            onChange={(nextPerson) => updatePerson(index, nextPerson)}
            validationErrors={validationErrors}
          />
        ))}
      </form>
    </section>
  )
}

function PersonSection({
  label,
  index,
  person,
  inflationDraft,
  debtRecyclingEnabled,
  onChange,
  validationErrors,
}: {
  label: string
  index: number
  person: PersonDraft
  inflationDraft: string
  debtRecyclingEnabled: boolean
  onChange: (person: PersonDraft) => void
  validationErrors: readonly InputValidationError[]
}) {
  const id = (field: string) => `person-${index}-${field}`
  const errorFor = (field: string) =>
    validationErrors.find(({ path }) => path === `people[${index}].${field}`)
  const set = <Field extends keyof PersonDraft>(field: Field, value: PersonDraft[Field]) =>
    onChange({ ...person, [field]: value })

  return (
    <section className="person-section" aria-labelledby={id('heading')}>
      <h3 id={id('heading')}>{label}</h3>

      <DateField
        id={id('date-of-birth')}
        label="Date of birth"
        value={person.dateOfBirth}
        error={errorFor('dateOfBirth')}
        onChange={(value) => set('dateOfBirth', value)}
      />
      <NumericField id={id('super-balance')} label="Current super balance" error={errorFor('superBalance')} help="Your current total balance across this person's super accounts.">
        <MoneyInput id={id('super-balance')} value={person.superBalance} onChange={(value) => set('superBalance', value)} {...errorProps(id('super-balance'), errorFor('superBalance'), id('super-balance-help'))} />
      </NumericField>
      <NumericField id={id('salary')} label="Salary before tax, excluding super" error={errorFor('annualSalaryExcludingSuper')} help="Gross annual salary before tax, excluding employer super.">
        <MoneyInput id={id('salary')} value={person.annualSalaryExcludingSuper} onChange={(value) => set('annualSalaryExcludingSuper', value)} {...errorProps(id('salary'), errorFor('annualSalaryExcludingSuper'), id('salary-help'))} />
      </NumericField>
      <NumericField id={id('bonus')} label="Expected annual bonus before tax" error={errorFor('annualBonus')} help="Enter 0 if you do not expect a regular bonus.">
        <MoneyInput id={id('bonus')} value={person.annualBonus} onChange={(value) => set('annualBonus', value)} {...errorProps(id('bonus'), errorFor('annualBonus'), id('bonus-help'))} />
      </NumericField>
      <div className="bonus-super-choice">
        <label className="checkbox-field" htmlFor={id('bonus-super')}>
          <input
            id={id('bonus-super')}
            type="checkbox"
            checked={person.bonusQualifiesForSuper}
            onChange={(event) => set('bonusQualifiesForSuper', event.target.checked)}
            aria-describedby={`${id('bonus-super')}-help`}
          />
          <span>Does your employer pay super on bonuses?</span>
        </label>
        <p className="field-help" id={`${id('bonus-super')}-help`}>Include the entered bonus when calculating employer super. The maximum contribution base still applies.</p>
      </div>
      <details className="advanced-disclosure">
        <summary>Advanced employment and super</summary>
        <div className="advanced-fields">
          <NumericField
            id={id('tax-deductions')}
            label="Expected tax deductions per year"
            error={errorFor('annualTaxDeductions')}
            help="Expected total deductions for the year. The statutory minimum is applied where eligible."
            detail={
              <>
                {debtRecyclingEnabled && (
                  <p className="field-help" id={id('tax-deductions-interest-help')}>Do not include mortgage interest here when the calculator is modelling that debt-recycling deduction separately.</p>
                )}
                <details className="inline-detail">
                  <summary>About deductions</summary>
                  <p>Enter your expected total deductible expenses. From 2026–27 the calculation applies the available minimum work deduction where eligible. If your expected total is higher, enter that total.</p>
                </details>
              </>
            }
          >
            <MoneyInput
              id={id('tax-deductions')}
              value={person.annualTaxDeductions}
              onChange={(value) => set('annualTaxDeductions', value)}
              {...errorProps(id('tax-deductions'), errorFor('annualTaxDeductions'),
                id('tax-deductions-help'), debtRecyclingEnabled ? id('tax-deductions-interest-help') : undefined)}
            />
          </NumericField>
          <NumericField id={id('employer-super-rate')} label="Employer super rate, if different" error={errorFor('employerSuperRate')} help="Leave blank to use the legislated super guarantee rate.">
            <PercentInput id={id('employer-super-rate')} value={person.employerSuperRate} onChange={(value) => set('employerSuperRate', value)} {...errorProps(id('employer-super-rate'), errorFor('employerSuperRate'), id('employer-super-rate-help'))} />
          </NumericField>
          <NumericField id={id('salary-growth')} label="Pay growth above inflation" error={errorFor('realSalaryGrowth')} help={salaryGrowthContext(inflationDraft, person.realSalaryGrowth) ?? 'Use 0% if you expect pay to broadly keep pace with inflation.'}>
            <PercentInput id={id('salary-growth')} value={person.realSalaryGrowth} onChange={(value) => set('realSalaryGrowth', value)} {...errorProps(id('salary-growth'), errorFor('realSalaryGrowth'), id('salary-growth-help'))} />
          </NumericField>
        </div>
      </details>
    </section>
  )
}

function NumericField({ id, label, error, help, detail, children }: {
  id: string
  label: string
  error?: InputValidationError
  help?: string
  detail?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <div className="field-row">
      <label htmlFor={id}>{label}</label>
      <div className="field-control">
        {children}
        {help !== undefined && <p className="field-help" id={`${id}-help`}>{help}</p>}
        {error !== undefined && <p className="field-error" id={`${id}-error`}>{error.message}</p>}
        {detail}
      </div>
    </div>
  )
}

function DateField({ id, label, value, error, onChange }: {
  id: string
  label: string
  value: string
  error?: InputValidationError
  onChange: (value: string) => void
}) {
  return (
    <div className="field-row">
      <label htmlFor={id}>{label}</label>
      <div className="field-control">
        <input id={id} type="date" value={value} aria-invalid={error === undefined ? undefined : true} aria-describedby={error === undefined ? undefined : `${id}-error`} onChange={(event) => onChange(event.target.value)} />
        {error !== undefined && <p className="field-error" id={`${id}-error`}>{error.message}</p>}
      </div>
    </div>
  )
}

function errorProps(id: string, error?: InputValidationError, ...helpIds: (string | undefined)[]) {
  return {
    invalid: error !== undefined,
    describedBy: [error === undefined ? undefined : `${id}-error`, ...helpIds]
      .filter(Boolean)
      .join(' ') || undefined,
  }
}
