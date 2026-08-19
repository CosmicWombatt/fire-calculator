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
        <p className="eyebrow">Inputs / People</p>
        <h2 id="people-heading">People</h2>
        <p>Employment and super assumptions for each household member.</p>
      </header>

      <form className="people-form">
        {visiblePeople.map((person, index) => (
          <PersonSection
            key={person.id}
            label={index === 0 ? 'You' : 'Partner'}
            index={index}
            person={person}
            inflationDraft={draft.assumptions.inflation}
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
  onChange,
  validationErrors,
}: {
  label: string
  index: number
  person: PersonDraft
  inflationDraft: string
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
      <NumericField id={id('super-balance')} label="Current super balance" error={errorFor('superBalance')}>
        <MoneyInput id={id('super-balance')} value={person.superBalance} onChange={(value) => set('superBalance', value)} {...errorProps(id('super-balance'), errorFor('superBalance'))} />
      </NumericField>
      <NumericField id={id('salary')} label="Annual salary excluding super" error={errorFor('annualSalaryExcludingSuper')}>
        <MoneyInput id={id('salary')} value={person.annualSalaryExcludingSuper} onChange={(value) => set('annualSalaryExcludingSuper', value)} {...errorProps(id('salary'), errorFor('annualSalaryExcludingSuper'))} />
      </NumericField>
      <NumericField id={id('bonus')} label="Annual bonus" error={errorFor('annualBonus')}>
        <MoneyInput id={id('bonus')} value={person.annualBonus} onChange={(value) => set('annualBonus', value)} {...errorProps(id('bonus'), errorFor('annualBonus'))} />
      </NumericField>
      <NumericField id={id('salary-sacrifice')} label="Annual salary sacrifice" error={errorFor('annualSalarySacrifice')}>
        <MoneyInput id={id('salary-sacrifice')} value={person.annualSalarySacrifice} onChange={(value) => set('annualSalarySacrifice', value)} {...errorProps(id('salary-sacrifice'), errorFor('annualSalarySacrifice'))} />
      </NumericField>

      <details className="advanced-disclosure">
        <summary>Advanced employment and super</summary>
        <div className="advanced-fields">
          <NumericField id={id('tax-deductions')} label="Annual tax deductions" error={errorFor('annualTaxDeductions')} help="Expected total deductions for the year. From 2026–27 the model applies at least the statutory $1,000 standard work-expense deduction where eligible. If your expected total deduction is higher, enter that total.">
            <MoneyInput id={id('tax-deductions')} value={person.annualTaxDeductions} onChange={(value) => set('annualTaxDeductions', value)} {...errorProps(id('tax-deductions'), errorFor('annualTaxDeductions'))} />
          </NumericField>
          <NumericField id={id('employer-super-rate')} label="Employer super rate override" error={errorFor('employerSuperRate')} help="Leave blank to use the model SG rate.">
            <PercentInput id={id('employer-super-rate')} value={person.employerSuperRate} onChange={(value) => set('employerSuperRate', value)} {...errorProps(id('employer-super-rate'), errorFor('employerSuperRate'))} />
          </NumericField>
          <NumericField id={id('salary-growth')} label="Salary growth above inflation" error={errorFor('realSalaryGrowth')} help={salaryGrowthContext(inflationDraft, person.realSalaryGrowth) ?? undefined}>
            <PercentInput id={id('salary-growth')} value={person.realSalaryGrowth} onChange={(value) => set('realSalaryGrowth', value)} {...errorProps(id('salary-growth'), errorFor('realSalaryGrowth'))} />
          </NumericField>
          <div className="field-row field-row--checkbox">
            <span className="field-label">Employer super is paid on bonus</span>
            <label className="checkbox-control">
              <input type="checkbox" checked={person.bonusQualifiesForSuper} onChange={(event) => set('bonusQualifiesForSuper', event.target.checked)} />
              <span>Apply employer super to annual bonus</span>
            </label>
          </div>
          <div className="field-row">
            <label htmlFor={id('division-293-source')}>Division 293 payment source</label>
            <div className="field-control">
              <select id={id('division-293-source')} value={person.division293PaymentSource} onChange={(event) => set('division293PaymentSource', event.target.value as 'cash' | 'super')}>
                <option value="cash">Household cash</option>
                <option value="super">Super balance</option>
              </select>
              <p className="field-help">Where additional Division 293 tax is attributed.</p>
            </div>
          </div>
        </div>
      </details>
    </section>
  )
}

function NumericField({ id, label, error, help, children }: {
  id: string
  label: string
  error?: InputValidationError
  help?: string
  children: React.ReactNode
}) {
  return (
    <div className="field-row">
      <label htmlFor={id}>{label}</label>
      <div className="field-control">
        {children}
        {help !== undefined && <p className="field-help" id={`${id}-help`}>{help}</p>}
        {error !== undefined && <p className="field-error" id={`${id}-error`}>{error.message}</p>}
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

function errorProps(id: string, error?: InputValidationError) {
  return {
    invalid: error !== undefined,
    describedBy: [error === undefined ? undefined : `${id}-error`]
      .filter(Boolean)
      .join(' ') || undefined,
  }
}
