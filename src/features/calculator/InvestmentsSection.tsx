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
        <p className="eyebrow">Your situation</p>
        <h2 id="investments-heading">Investments</h2>
        <p>Enter the investments currently available outside super.</p>
      </header>
      <form>
        <div className="field-row">
          <label htmlFor={id}>Investments outside super</label>
          <div className="field-control">
            <MoneyInput id={id} value={draft.nonSuperBalance} onChange={(nonSuperBalance) => onChange({ ...draft, nonSuperBalance })} invalid={error !== undefined} describedBy={`${id}-help${error === undefined ? '' : ` ${id}-error`}`} />
            <p className="field-help" id={`${id}-help`}>Current investable assets outside super, excluding offset cash and your Emergency cash kept aside.</p>
            {error !== undefined && <p className="field-error" id={`${id}-error`}>{error.message}</p>}
          </div>
        </div>
      </form>
    </section>
  )
}
