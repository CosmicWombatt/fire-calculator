import type { InputValidationError } from '../../engine'
import { MoneyInput, NumberInput, PercentInput } from './NumericInput'
import type { AssumptionsDraft, HouseholdDraft } from './householdDraft'

const returnFields = [
  ['inflation', 'Inflation', 'Expected average annual increase in prices and living costs.'],
  ['nonSuperNominalReturnAfterTaxFees', 'Investment return outside super', 'Expected annual return after tax and fees, before inflation.'],
  ['superAccumulationNominalReturnAfterTaxFees', 'Super return before retirement', 'Expected annual return after tax and fees while super is accumulating, before inflation.'],
  ['superRetirementNominalReturnAfterTaxFees', 'Super return after retirement', 'Expected annual return after tax and fees once retirement phase begins, before inflation.'],
] as const

export function AssumptionsSection({ draft, onChange, validationErrors }: {
  draft: HouseholdDraft
  onChange: (draft: HouseholdDraft) => void
  validationErrors: readonly InputValidationError[]
}) {
  const update = <K extends keyof AssumptionsDraft>(field: K, value: AssumptionsDraft[K]) =>
    onChange({ ...draft, assumptions: { ...draft.assumptions, [field]: value } })
  const errorFor = (field: keyof AssumptionsDraft) =>
    validationErrors.find(({ path }) => path === `assumptions.${field}`)
  return (
    <section className="input-panel" aria-labelledby="assumptions-heading">
      <header className="input-panel__header">
        <p className="eyebrow">Future assumptions</p>
        <h2 id="assumptions-heading">Returns &amp; horizon</h2>
        <p>Set the future returns and how long the retirement plan should run.</p>
      </header>
      <form className="assumptions-form">
        <fieldset className="input-group">
          <legend>Returns and inflation</legend>
          {returnFields.map(([field, label, help]) => (
            <AssumptionField key={field} field={field} label={label} value={draft.assumptions[field]} error={errorFor(field)} onChange={(value) => update(field, value)} kind="percent" help={help} />
          ))}
          <details className="inline-detail returns-note"><summary>Return assumption detail</summary><p>Investment return assumptions are entered after tax and fees and before inflation. Withdrawals use those after-tax balances.</p></details>
        </fieldset>
        <fieldset className="input-group">
          <legend>Retirement target</legend>
          <AssumptionField field="targetAge" label="Plan runs until age" value={draft.assumptions.targetAge} error={errorFor('targetAge')} onChange={(value) => update('targetAge', value)} kind="number" help="The calculation continues until the younger person reaches this age." />
          <AssumptionField field="targetEndingBalanceReal" label="Target balance at the end of the plan" value={draft.assumptions.targetEndingBalanceReal} error={errorFor('targetEndingBalanceReal')} onChange={(value) => update('targetEndingBalanceReal', value)} kind="money" help="Assets you want remaining at the plan-through age, in today's dollars." />
        </fieldset>
      </form>
    </section>
  )
}

function AssumptionField({ field, label, value, error, onChange, kind, help }: {
  field: keyof AssumptionsDraft
  label: string
  value: string
  error?: InputValidationError
  onChange: (value: string) => void
  kind: 'percent' | 'money' | 'number'
  help?: string
}) {
  const id = `assumption-${field}`
  const inputProps = {
    id,
    value,
    onChange,
    invalid: error !== undefined,
    describedBy: `${help === undefined ? '' : `${id}-help`}${error === undefined ? '' : ` ${id}-error`}`.trim() || undefined,
  }
  return (
    <div className="field-row">
      <label htmlFor={id}>{label}</label>
      <div className="field-control">
        {kind === 'percent' ? <PercentInput {...inputProps} /> : kind === 'money' ? <MoneyInput {...inputProps} /> : <NumberInput {...inputProps} />}
        {help !== undefined && <p className="field-help" id={`${id}-help`}>{help}</p>}
        {error !== undefined && <p className="field-error" id={`${id}-error`}>{error.message}</p>}
      </div>
    </div>
  )
}
