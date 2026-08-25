import type { InputValidationError } from '../../engine'
import { MoneyInput, PercentInput } from './NumericInput'
import type { HouseholdDraft } from './householdDraft'
import { parsePercentDraft } from './numericDraft'

export function InvestmentsSection({ draft, onChange, validationErrors }: {
  draft: HouseholdDraft
  onChange: (draft: HouseholdDraft) => void
  validationErrors: readonly InputValidationError[]
}) {
  const id = 'non-super-investment-balance'
  const error = validationErrors.find(({ path }) => path === 'nonSuper.balance')
  const ownershipId = 'non-super-primary-ownership'
  const ownershipError = validationErrors.find(({ path }) => path === 'nonSuperOwnershipShareForPrimaryPerson')
  const parsedOwnership = parsePercentDraft(draft.nonSuperOwnershipShareForPrimaryPerson)
  const primaryShare = parsedOwnership.valid ? parsedOwnership.value / 100 : null
  const partnerShare = primaryShare === null ? null : 1 - primaryShare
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
        {draft.relationshipStatus === 'couple' && <div className="field-row field-row--subordinate">
          <label htmlFor={ownershipId}>Your share of investments outside super</label>
          <div className="field-control">
            <PercentInput
              id={ownershipId}
              value={draft.nonSuperOwnershipShareForPrimaryPerson}
              onChange={(nonSuperOwnershipShareForPrimaryPerson) => onChange({ ...draft, nonSuperOwnershipShareForPrimaryPerson })}
              invalid={ownershipError !== undefined}
              describedBy={`${ownershipId}-help${ownershipError === undefined ? '' : ` ${ownershipId}-error`}`}
            />
            <p className="field-help" id={`${ownershipId}-help`}>Used to split investment income and estimated future capital gains between you and your partner for tax.</p>
            <dl className="derived-percentages" aria-label="Investment ownership split">
              <div><dt>Your share</dt><dd>{primaryShare === null ? 'Not available' : formatPercentage(primaryShare)}</dd></div>
              <div><dt>Partner share</dt><dd>{partnerShare === null ? 'Not available' : formatPercentage(partnerShare)}</dd></div>
            </dl>
            {ownershipError !== undefined && <p className="field-error" id={`${ownershipId}-error`}>{ownershipError.message}</p>}
          </div>
        </div>}
      </form>
    </section>
  )
}

function formatPercentage(value: number): string {
  return new Intl.NumberFormat('en-AU', { style: 'percent', maximumFractionDigits: 2 }).format(value)
}
