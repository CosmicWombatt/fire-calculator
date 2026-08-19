import type { InputValidationError } from '../../engine'
import { MoneyInput, PercentInput } from './NumericInput'
import type { HouseholdDraft, MortgageDraft } from './householdDraft'

export function MortgageSection({ draft, onChange, validationErrors }: {
  draft: HouseholdDraft
  onChange: (draft: HouseholdDraft) => void
  validationErrors: readonly InputValidationError[]
}) {
  if (draft.mortgage === null) {
    return (
      <section className="input-panel" aria-labelledby="mortgage-heading">
        <header className="input-panel__header">
          <p className="eyebrow">Inputs / Mortgage</p>
          <h2 id="mortgage-heading">Mortgage</h2>
          <p>No mortgage is included in the current model.</p>
        </header>
      </section>
    )
  }

  const update = <K extends keyof MortgageDraft>(field: K, value: MortgageDraft[K]) =>
    onChange({ ...draft, mortgage: { ...draft.mortgage!, [field]: value } })
  const errorFor = (field: keyof MortgageDraft) =>
    validationErrors.find(({ path }) => path === `debts[0].${field}`)

  return (
    <section className="input-panel" aria-labelledby="mortgage-heading">
      <header className="input-panel__header">
        <p className="eyebrow">Inputs / Mortgage</p>
        <h2 id="mortgage-heading">Mortgage</h2>
        <p>Set the current forward-looking mortgage assumptions.</p>
      </header>
      <form className="mortgage-form">
        <MortgageNumericField id="mortgage-principal" label="Current principal" value={draft.mortgage.currentPrincipalBalance} error={errorFor('currentPrincipalBalance')} onChange={(value) => update('currentPrincipalBalance', value)} kind="money" />
        <MortgageNumericField id="mortgage-repayment" label="Scheduled monthly repayment excluding fees" value={draft.mortgage.scheduledMonthlyRepaymentExcludingFees} error={errorFor('scheduledMonthlyRepaymentExcludingFees')} onChange={(value) => update('scheduledMonthlyRepaymentExcludingFees', value)} kind="money" />
        <MortgageNumericField id="mortgage-interest-rate" label="Annual interest rate" value={draft.mortgage.annualInterestRate} error={errorFor('annualInterestRate')} onChange={(value) => update('annualInterestRate', value)} kind="percent" />

        <fieldset className="field-row field-row--choice mortgage-treatment">
          <legend>Mortgage treatment at retirement</legend>
          <div className="segmented-control">
            {([
              ['continue_repayments', 'Continue repayments'],
              ['pay_off', 'Pay off at retirement'],
            ] as const).map(([value, label]) => (
              <label key={value}>
                <input type="radio" name="mortgage-retirement-treatment" value={value} checked={draft.mortgage!.mortgageAtRetirement === value} onChange={() => update('mortgageAtRetirement', value)} />
                <span>{label}</span>
              </label>
            ))}
          </div>
          <p className="field-help mortgage-treatment__help">
            {draft.mortgage.mortgageAtRetirement === 'continue_repayments'
              ? 'Mortgage repayments continue after retirement.'
              : 'The remaining mortgage is included in capital required at retirement.'}
          </p>
        </fieldset>

        <details className="advanced-disclosure">
          <summary>Advanced mortgage assumptions</summary>
          <div className="advanced-fields">
            <MortgageNumericField id="mortgage-annual-fees" label="Annual fees" value={draft.mortgage.annualFees} error={errorFor('annualFees')} onChange={(value) => update('annualFees', value)} kind="money" />
            <MortgageNumericField id="mortgage-current-offset" label="Current offset balance" value={draft.mortgage.currentOffsetBalance} error={errorFor('currentOffsetBalance')} onChange={(value) => update('currentOffsetBalance', value)} kind="money" help="Actual cash currently held in the offset. Keep this separate from non-super investments." />
            <MortgageNumericField id="mortgage-ringfenced-offset" label="Emergency fund" value={draft.mortgage.minimumRingfencedOffsetBalance} error={errorFor('minimumRingfencedOffsetBalance')} onChange={(value) => update('minimumRingfencedOffsetBalance', value)} kind="money" help="Minimum cash reserve kept ring-fenced from FIRE spending and from a mortgage payoff." />
          </div>
        </details>
      </form>
    </section>
  )
}

function MortgageNumericField({ id, label, value, error, onChange, kind, help }: {
  id: string
  label: string
  value: string
  error?: InputValidationError
  onChange: (value: string) => void
  kind: 'money' | 'percent'
  help?: string
}) {
  const inputProps = {
    id,
    value,
    onChange,
    invalid: error !== undefined,
    describedBy: [help === undefined ? undefined : `${id}-help`, error === undefined ? undefined : `${id}-error`].filter(Boolean).join(' ') || undefined,
  }
  return (
    <div className="field-row">
      <label htmlFor={id}>{label}</label>
      <div className="field-control">
        {kind === 'money' ? <MoneyInput {...inputProps} /> : <PercentInput {...inputProps} />}
        {help !== undefined && <p className="field-help" id={`${id}-help`}>{help}</p>}
        {error !== undefined && <p className="field-error" id={`${id}-error`}>{error.message}</p>}
      </div>
    </div>
  )
}
