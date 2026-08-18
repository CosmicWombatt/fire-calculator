import type { InputValidationError } from '../../engine'
import { MoneyInput } from './NumericInput'
import type { HouseholdDraft } from './householdDraft'

export function InvestmentsSection({ draft, onChange, validationErrors }: {
  draft: HouseholdDraft
  onChange: (draft: HouseholdDraft) => void
  validationErrors: readonly InputValidationError[]
}) {
  const id = 'non-super-investment-balance'
  const error = validationErrors.find(({ path }) => path === 'nonSuper.balance')
  return (
    <section className="input-panel" aria-labelledby="investments-heading">
      <header className="input-panel__header">
        <p className="eyebrow">Inputs / Investments</p>
        <h2 id="investments-heading">Investments</h2>
        <p>Set the investable balance held outside super.</p>
      </header>
      <form>
        <div className="field-row">
          <label htmlFor={id}>Non-super investment balance</label>
          <div className="field-control">
            <MoneyInput id={id} value={draft.nonSuperBalance} onChange={(nonSuperBalance) => onChange({ ...draft, nonSuperBalance })} invalid={error !== undefined} describedBy={error === undefined ? undefined : `${id}-error`} />
            {error !== undefined && <p className="field-error" id={`${id}-error`}>{error.message}</p>}
          </div>
        </div>
      </form>
    </section>
  )
}
