import type { InputValidationError } from '../../engine'
import { MoneyInput, NumberInput, PercentInput } from './NumericInput'
import type { AssumptionsDraft, HouseholdDraft } from './householdDraft'

const returnFields = [
  ['inflation', 'Inflation'],
  ['nonSuperNominalReturnAfterTaxFees', 'Non-super nominal return after tax and fees'],
  ['superAccumulationNominalReturnAfterTaxFees', 'Super accumulation nominal return after tax and fees'],
  ['superRetirementNominalReturnAfterTaxFees', 'Super retirement nominal return after tax and fees'],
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
        <p className="eyebrow">Inputs / Assumptions</p>
        <h2 id="assumptions-heading">Assumptions</h2>
        <p>Set the return assumptions and retirement target used by the model.</p>
      </header>
      <form className="assumptions-form">
        <fieldset className="input-group">
          <legend>Returns and inflation</legend>
          {returnFields.map(([field, label]) => (
            <AssumptionField key={field} field={field} label={label} value={draft.assumptions[field]} error={errorFor(field)} onChange={(value) => update(field, value)} kind="percent" />
          ))}
          <p className="field-help returns-note">Returns are after tax and fees. v1 does not separately calculate CGT when non-super investments are sold or gross up withdrawals for tax. Set the non-super return to reflect your expected effective tax and fee drag, including expected realisation effects where material. Use the super retirement return to reflect the different retirement-phase tax environment.</p>
        </fieldset>
        <fieldset className="input-group">
          <legend>Retirement target</legend>
          <AssumptionField field="targetAge" label="Target age" value={draft.assumptions.targetAge} error={errorFor('targetAge')} onChange={(value) => update('targetAge', value)} kind="number" />
          <AssumptionField field="targetEndingBalanceReal" label="Target ending balance, in today's dollars" value={draft.assumptions.targetEndingBalanceReal} error={errorFor('targetEndingBalanceReal')} onChange={(value) => update('targetEndingBalanceReal', value)} kind="money" />
          <AssumptionField field="additionalWorkAfterFireMonths" label="Additional work after FIRE" value={draft.assumptions.additionalWorkAfterFireMonths} error={errorFor('additionalWorkAfterFireMonths')} onChange={(value) => update('additionalWorkAfterFireMonths', value)} kind="number" help="Months" />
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
  const inputProps = { id, value, onChange, invalid: error !== undefined, describedBy: error === undefined ? undefined : `${id}-error` }
  return (
    <div className="field-row">
      <label htmlFor={id}>{label}</label>
      <div className="field-control">
        {kind === 'percent' ? <PercentInput {...inputProps} /> : kind === 'money' ? <MoneyInput {...inputProps} /> : <NumberInput {...inputProps} />}
        {help !== undefined && <p className="field-help">{help}</p>}
        {error !== undefined && <p className="field-error" id={`${id}-error`}>{error.message}</p>}
      </div>
    </div>
  )
}
