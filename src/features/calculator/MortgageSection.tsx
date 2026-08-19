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
          <p className="eyebrow">Your situation</p>
          <h2 id="mortgage-heading">Mortgage</h2>
          <p>No mortgage is included in this calculation.</p>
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
        <p className="eyebrow">Your situation</p>
        <h2 id="mortgage-heading">Mortgage</h2>
        <p>Enter the current details of your mortgage and offset.</p>
      </header>
      <form className="mortgage-form">
        <MortgageNumericField id="mortgage-principal" label="Current mortgage balance" value={draft.mortgage.currentPrincipalBalance} error={errorFor('currentPrincipalBalance')} onChange={(value) => update('currentPrincipalBalance', value)} kind="money" help="Amount currently owing before allowing for offset cash." />
        <MortgageNumericField id="mortgage-repayment" label="Monthly repayment, excluding fees" value={draft.mortgage.scheduledMonthlyRepaymentExcludingFees} error={errorFor('scheduledMonthlyRepaymentExcludingFees')} onChange={(value) => update('scheduledMonthlyRepaymentExcludingFees', value)} kind="money" help="Your required repayment, excluding voluntary extra repayments." />
        <MortgageNumericField id="mortgage-interest-rate" label="Interest rate" value={draft.mortgage.annualInterestRate} error={errorFor('annualInterestRate')} onChange={(value) => update('annualInterestRate', value)} kind="percent" />

        <details className="advanced-disclosure">
          <summary>Advanced mortgage assumptions</summary>
          <div className="advanced-fields">
            <MortgageNumericField id="mortgage-annual-fees" label="Mortgage fees per year" value={draft.mortgage.annualFees} error={errorFor('annualFees')} onChange={(value) => update('annualFees', value)} kind="money" />
            <MortgageNumericField id="mortgage-current-offset" label="Cash currently in offset" value={draft.mortgage.currentOffsetBalance} error={errorFor('currentOffsetBalance')} onChange={(value) => update('currentOffsetBalance', value)} kind="money" help="Actual offset cash today. Keep this separate from Investments outside super." />
            <MortgageNumericField id="mortgage-ringfenced-offset" label="Emergency cash kept aside" value={draft.mortgage.minimumRingfencedOffsetBalance} error={errorFor('minimumRingfencedOffsetBalance')} onChange={(value) => update('minimumRingfencedOffsetBalance', value)} kind="money" help="Minimum offset cash permanently protected from retirement spending and mortgage payoff." />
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
