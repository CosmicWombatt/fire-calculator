import type { InputValidationError } from '../../engine'
import { MoneyInput, PercentInput } from './NumericInput'
import type { HouseholdDraft } from './householdDraft'
import { parseMoneyDraft, parsePercentDraft } from './numericDraft'

export function InvestmentsSection({ draft, onChange, validationErrors }: {
  draft: HouseholdDraft
  onChange: (draft: HouseholdDraft) => void
  validationErrors: readonly InputValidationError[]
}) {
  const modelsMortgage = draft.yourHome === 'ownWithMortgage' && draft.mortgage !== null
  const id = 'non-super-investment-balance'
  const error = validationErrors.find(({ path }) => path === 'nonSuper.balance')
  const ownershipId = 'non-super-primary-ownership'
  const futureOwnerHelpId = 'non-super-future-additions-owner-help'
  const ownershipError = validationErrors.find(({ path }) => path === 'nonSuperOwnershipShareForPrimaryPerson')
  const parsedOwnership = parsePercentDraft(draft.nonSuperOwnershipShareForPrimaryPerson)
  const primaryShare = parsedOwnership.valid ? parsedOwnership.value / 100 : null
  const partnerShare = primaryShare === null ? null : 1 - primaryShare
  const parsedBalance = parseMoneyDraft(draft.nonSuperBalance)
  const showOpeningGain =
    (parsedBalance.valid && parsedBalance.value > 0) ||
    draft.currentUnrealisedCapitalGain.trim() !== ''
  const openingGainId = 'current-unrealised-capital-gain'
  const openingGainError = validationErrors.find(
    ({ path }) => path === 'nonSuper.currentUnrealisedCapitalGain',
  )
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
            <p className="field-help" id={`${id}-help`}>{modelsMortgage ? 'Current investable assets outside super, excluding offset cash and your Emergency cash kept aside.' : 'Current investable assets outside super.'}</p>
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
            <p className="field-help" id={`${ownershipId}-help`}>How your current investments outside super are split today.</p>
            <dl className="derived-percentages" aria-label="Investment ownership split">
              <div><dt>Your share</dt><dd>{primaryShare === null ? 'Not available' : formatPercentage(primaryShare)}</dd></div>
              <div><dt>Partner share</dt><dd>{partnerShare === null ? 'Not available' : formatPercentage(partnerShare)}</dd></div>
            </dl>
            {ownershipError !== undefined && <p className="field-error" id={`${ownershipId}-error`}>{ownershipError.message}</p>}
          </div>
        </div>}
        {draft.relationshipStatus === 'couple' && (
          <fieldset className="field-row field-row--choice" aria-describedby={futureOwnerHelpId}>
            <legend>Owner of future investments outside super</legend>
            <div className="field-control">
              <div className="segmented-control segmented-control--three">
                {([
                  ['primary', 'You'],
                  ['partner', 'Partner'],
                  ['joint', 'Joint 50/50'],
                ] as const).map(([value, label]) => (
                  <label key={value}>
                    <input
                      type="radio"
                      name="non-super-future-additions-owner"
                      value={value}
                      checked={draft.nonSuperFutureAdditionsOwner === value}
                      onChange={() => onChange({ ...draft, nonSuperFutureAdditionsOwner: value })}
                    />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
              <p className="field-help" id={futureOwnerHelpId}>Used for new investments from here on. Debt-recycled investments use the separate owner in Your plan.</p>
            </div>
          </fieldset>
        )}
        {showOpeningGain && (
          <details className="advanced-disclosure investments-opening-gain">
            <summary>Advanced — existing capital gain</summary>
            <div className="advanced-fields">
              <div className="field-row">
                <label htmlFor={openingGainId}>Current unrealised capital gain</label>
                <div className="field-control">
                  <MoneyInput
                    id={openingGainId}
                    value={draft.currentUnrealisedCapitalGain}
                    onChange={(currentUnrealisedCapitalGain) => onChange({
                      ...draft,
                      currentUnrealisedCapitalGain,
                    })}
                    invalid={openingGainError !== undefined}
                    describedBy={`${openingGainId}-help${openingGainError === undefined ? '' : ` ${openingGainId}-error`}`}
                  />
                  <p className="field-help" id={`${openingGainId}-help`}>Approximate capital gain already included in your current investments. Leave blank if unknown.</p>
                  {openingGainError !== undefined && (
                    <p className="field-error" id={`${openingGainId}-error`}>
                      {openingGainError.message}
                    </p>
                  )}
                </div>
              </div>
            </div>
          </details>
        )}
      </form>
    </section>
  )
}

function formatPercentage(value: number): string {
  return new Intl.NumberFormat('en-AU', { style: 'percent', maximumFractionDigits: 2 }).format(value)
}
