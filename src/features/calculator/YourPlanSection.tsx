import type { InputValidationError, ModelWarning } from '../../engine'
import { editableMoney } from './numericDraft'
import { MoneyInput, NumberInput } from './NumericInput'
import {
  maximumModelledExtraContributionForDraftPerson,
  type HouseholdDraft,
  type PersonDraft,
} from './householdDraft'

export function YourPlanSection({
  draft,
  onChange,
  validationErrors,
  warnings,
}: {
  draft: HouseholdDraft
  onChange: (draft: HouseholdDraft) => void
  validationErrors: readonly InputValidationError[]
  warnings: readonly ModelWarning[]
}) {
  const visiblePeople = draft.people.slice(
    0,
    draft.relationshipStatus === 'single' ? 1 : 2,
  )
  const updatePerson = (index: number, person: PersonDraft) => {
    const people = [...draft.people]
    people[index] = person
    onChange({ ...draft, people })
  }
  const division293Warnings = warnings.filter(({ code }) => code === 'DIV293_APPLIES')
  const additionalWorkError = validationErrors.find(
    ({ path }) => path === 'assumptions.additionalWorkAfterFireMonths',
  )
  const retirementCashReserveError = validationErrors.find(
    ({ path }) => path === 'assumptions.retirementCashReserveMonths',
  )

  return (
    <section className="input-panel plan-panel" aria-labelledby="plan-heading">
      <header className="input-panel__header">
        <p className="eyebrow">Your plan</p>
        <h2 id="plan-heading">Your plan</h2>
        <p>Change these choices to explore how they affect your retirement date.</p>
      </header>

      <fieldset className="input-group plan-group">
        <legend>Extra super contributions</legend>
        <ToggleChoice
          name="extra-super-enabled"
          enabled={draft.extraSuperContributionsEnabled}
          onChange={(extraSuperContributionsEnabled) =>
            onChange({ ...draft, extraSuperContributionsEnabled })
          }
        />
        {!draft.extraSuperContributionsEnabled && (
          <p className="field-help plan-state-note">
            Saved contribution amounts are excluded while this is Off.
          </p>
        )}
        {draft.extraSuperContributionsEnabled && visiblePeople.map((person, index) => {
          const maximum = maximumModelledExtraContributionForDraftPerson(draft, index)
          const error = validationErrors.find(
            ({ path }) => path === `people[${index}].annualSalarySacrifice`,
          )
          const id = `plan-person-${index}-contribution`
          return (
            <section className="plan-person" key={person.id} aria-labelledby={`${id}-heading`}>
              <h3 id={`${id}-heading`}>{index === 0 ? 'You' : 'Partner'}</h3>
              <dl className="plan-derived-value">
                <div>
                  <dt>Maximum extra contribution included</dt>
                  <dd>{maximum === null ? 'Unavailable' : `${formatMoney(maximum)} / year`}</dd>
                </div>
              </dl>
              <p className="field-help">Based on your current salary, bonus, employer super and the general concessional cap. This amount can change over time.</p>
              <details className="inline-detail">
                <summary>How this estimate works</summary>
                <p>Calculated for a full financial year using your current inputs. Carry-forward concessional cap amounts and contributions already made this year are not included.</p>
              </details>
              <div className="field-row">
                <label htmlFor={id}>Extra pre-tax super contribution</label>
                <div className="field-control">
                  <MoneyInput
                    id={id}
                    value={person.annualSalarySacrifice}
                    onChange={(annualSalarySacrifice) => updatePerson(index, { ...person, annualSalarySacrifice })}
                    invalid={error !== undefined}
                    describedBy={`${id}-help${error === undefined ? '' : ` ${id}-error`}`}
                  />
                  <p className="field-help" id={`${id}-help`}>Annual contribution in addition to employer super.</p>
                  {error !== undefined && (
                    <div className="field-error" id={`${id}-error`}>
                      <p>{error.message}</p>
                      {maximum !== null && (
                        <button
                          type="button"
                          className="text-action"
                          onClick={() => updatePerson(index, {
                            ...person,
                            annualSalarySacrifice: editableMoney(maximum),
                          })}
                        >
                          Use maximum included amount
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </section>
          )
        })}
      </fieldset>

      {draft.mortgage !== null && (
        <fieldset className="input-group plan-group">
          <legend>Mortgage when you retire</legend>
          <div className="segmented-control">
            {([
              ['continue_repayments', 'Continue repayments'],
              ['pay_off', 'Pay off when you retire'],
            ] as const).map(([value, label]) => (
              <label key={value}>
                <input
                  type="radio"
                  name="mortgage-retirement-treatment"
                  value={value}
                  checked={draft.mortgage!.mortgageAtRetirement === value}
                  onChange={() => onChange({
                    ...draft,
                    mortgage: { ...draft.mortgage!, mortgageAtRetirement: value },
                  })}
                />
                <span>{label}</span>
              </label>
            ))}
          </div>
          <p className="field-help">Choose what happens to the remaining mortgage at your estimated retirement date.</p>
        </fieldset>
      )}

      <fieldset className="input-group plan-group">
        <legend>Work longer after reaching financial independence</legend>
        <ToggleChoice
          name="additional-work-enabled"
          enabled={draft.additionalWorkEnabled}
          onChange={(additionalWorkEnabled) => onChange({ ...draft, additionalWorkEnabled })}
        />
        {draft.additionalWorkEnabled ? (
          <div className="field-row">
            <label htmlFor="plan-additional-work">Extra time</label>
            <div className="field-control">
              <NumberInput
                id="plan-additional-work"
                value={draft.assumptions.additionalWorkAfterFireMonths}
                onChange={(additionalWorkAfterFireMonths) => onChange({
                  ...draft,
                  assumptions: { ...draft.assumptions, additionalWorkAfterFireMonths },
                })}
                invalid={additionalWorkError !== undefined}
                describedBy={`plan-additional-work-help${additionalWorkError === undefined ? '' : ' plan-additional-work-error'}`}
              />
              <p className="field-help" id="plan-additional-work-help">Minimum extra time worked after the plan first reaches core financial independence.</p>
              <p className="field-help">If your selected retirement cash reserve takes longer to become fully funded, that later date may determine when you retire.</p>
              {additionalWorkError !== undefined && (
                <p className="field-error" id="plan-additional-work-error">{additionalWorkError.message}</p>
              )}
            </div>
          </div>
        ) : (
          <p className="field-help plan-state-note">Saved extra time is excluded while this is Off.</p>
        )}
      </fieldset>

      <fieldset className="input-group plan-group retirement-cash-reserve-input">
        <legend>Retirement cash reserve</legend>
        <div className="field-row">
          <label htmlFor="plan-retirement-cash-reserve">Reserve duration</label>
          <div className="field-control">
            <div className="field-control-with-unit">
              <NumberInput
                id="plan-retirement-cash-reserve"
                value={draft.assumptions.retirementCashReserveMonths}
                onChange={(retirementCashReserveMonths) => onChange({
                  ...draft,
                  assumptions: {
                    ...draft.assumptions,
                    retirementCashReserveMonths,
                  },
                })}
                invalid={retirementCashReserveError !== undefined}
                describedBy={`plan-retirement-cash-reserve-help${retirementCashReserveError === undefined ? '' : ' plan-retirement-cash-reserve-error'}`}
                maximumFractionDigits={0}
                min={0}
                step={1}
              />
              <span>months of retirement spending</span>
            </div>
            <p className="field-help" id="plan-retirement-cash-reserve-help">
              Held in cash from retirement and used while the stressed market remains below its retirement starting level. A larger reserve may delay your estimated retirement date. Emergency cash stays protected.
            </p>
            <p className="field-help">Before retirement, the calculator keeps your normal investment assumptions. It tests each future month to find when the full reserve can be set aside while the remaining investments still fund the plan.</p>
            {retirementCashReserveError !== undefined && (
              <p className="field-error" id="plan-retirement-cash-reserve-error">
                {retirementCashReserveError.message}
              </p>
            )}
          </div>
        </div>
      </fieldset>

      {division293Warnings.length > 0 && (
        <details className="advanced-disclosure plan-advanced">
          <summary>Division 293 tax</summary>
            <div className="field-row">
              <label htmlFor="plan-division-293-source">Pay Division 293 tax from</label>
              <div className="field-control">
                <select
                  id="plan-division-293-source"
                  value={draft.division293PaymentSource}
                  onChange={(event) => onChange({
                    ...draft,
                    division293PaymentSource: event.target.value as 'cash' | 'super',
                  })}
                  aria-describedby="plan-division-293-source-help"
                >
                  <option value="cash">Household cash</option>
                  <option value="super">{draft.relationshipStatus === 'single' ? 'Super' : "Each affected person's super"}</option>
                </select>
                <p className="field-help" id="plan-division-293-source-help">
                  {draft.relationshipStatus === 'single'
                    ? 'If super is selected, the Division 293 tax is deducted from this person\'s super balance.'
                    : "This choice applies to both people. If super is selected, each affected person's Division 293 tax is deducted from their own super balance."}
                </p>
              </div>
            </div>
        </details>
      )}
    </section>
  )
}

function ToggleChoice({
  name,
  enabled,
  onChange,
}: {
  name: string
  enabled: boolean
  onChange: (enabled: boolean) => void
}) {
  return (
    <div className="segmented-control plan-toggle">
      {([[false, 'Off'], [true, 'On']] as const).map(([value, label]) => (
        <label key={label}>
          <input
            type="radio"
            name={name}
            checked={enabled === value}
            onChange={() => onChange(value)}
          />
          <span>{label}</span>
        </label>
      ))}
    </div>
  )
}

function formatMoney(value: number): string {
  return new Intl.NumberFormat('en-AU', {
    style: 'currency',
    currency: 'AUD',
    maximumFractionDigits: 0,
  }).format(value)
}
