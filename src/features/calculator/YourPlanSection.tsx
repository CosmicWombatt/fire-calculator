import type { InputValidationError, ModelWarning } from '../../engine'
import { MoneyInput, NumberInput } from './NumericInput'
import {
  contributionDraftAtMaximum,
  formatContributionMaximum,
  maxSuperContributionThisYearForDraftPerson,
  maximumModelledExtraContributionForDraftPerson,
  type HouseholdDraft,
  type MortgageDraft,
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
  const { mortgage } = draft
  const modelsMortgage = draft.yourHome === 'ownWithMortgage' && mortgage !== null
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
  const updateMortgage = <K extends keyof MortgageDraft>(
    field: K,
    value: MortgageDraft[K],
  ) => onChange({
    ...draft,
    mortgage: { ...mortgage!, [field]: value },
  })
  const debtRecyclingErrorFor = (
    field: 'enabled' | 'currentDeductibleDebt' | 'currentDebtRecycledInvestmentsBalance',
  ) => validationErrors.find(
    ({ path }) => path === `debts[0].debtRecycling.${field}`,
  )
  const workingStrategyError = debtRecyclingErrorFor('enabled')
  const workingStrategyErrorId = workingStrategyError === undefined ? undefined : 'mortgage-working-strategy-error'

  return (
    <section className="input-panel plan-panel" aria-labelledby="plan-heading">
      <header className="input-panel__header">
        <p className="eyebrow">Your plan</p>
        <h2 id="plan-heading">Your plan</h2>
        <p>Change these choices to explore how they affect your retirement date.</p>
      </header>

      <fieldset className="input-group plan-group" aria-describedby={draft.extraSuperContributionsEnabled ? undefined : 'extra-super-off-note'}>
        <legend>Extra super contributions</legend>
        <ToggleChoice
          name="extra-super-enabled"
          enabled={draft.extraSuperContributionsEnabled}
          onChange={(extraSuperContributionsEnabled) =>
            onChange({ ...draft, extraSuperContributionsEnabled })
          }
        />
        {!draft.extraSuperContributionsEnabled && (
          <p className="field-help plan-state-note" id="extra-super-off-note">
            Saved contribution amounts are excluded while this is Off.
          </p>
        )}
        {draft.extraSuperContributionsEnabled && visiblePeople.map((person, index) => {
          const maxSuper = person.extraContributionMode === 'maxSuper'
          const maximum = maxSuper
            ? maxSuperContributionThisYearForDraftPerson(draft, index)
            : maximumModelledExtraContributionForDraftPerson(draft, index)
          const error = validationErrors.find(
            ({ path }) => path === `people[${index}].annualSalarySacrifice`,
          )
          const id = `plan-person-${index}-contribution`
          return (
            <section className="plan-person" key={person.id} aria-labelledby={`${id}-heading`}>
              <h3 id={`${id}-heading`}>{index === 0 ? 'You' : 'Partner'}</h3>
              <div className="field-row plan-contribution-choice">
                <span className="field-label" id={`${id}-mode-label`}>Contribution</span>
                <div
                  className="segmented-control plan-toggle"
                  role="radiogroup"
                  aria-labelledby={`${id}-mode-label`}
                  aria-describedby={maxSuper ? `${id}-max-super-help` : undefined}
                >
                  {([
                    ['amount', 'Amount'],
                    ['maxSuper', 'Max super'],
                  ] as const).map(([value, label]) => (
                    <label key={value}>
                      <input
                        type="radio"
                        name={`${id}-mode`}
                        value={value}
                        checked={person.extraContributionMode === value}
                        onChange={() => updatePerson(index, { ...person, extraContributionMode: value })}
                      />
                      <span>{label}</span>
                    </label>
                  ))}
                </div>
              </div>
              <dl className="plan-derived-value">
                <div>
                  <dt>{maxSuper ? 'Max super' : 'Maximum extra contribution included'}</dt>
                  <dd>{maximum === null ? 'Unavailable' : `${formatContributionMaximum(maximum)}${maxSuper ? ' this year' : ' / year'}`}</dd>
                </div>
              </dl>
              {maxSuper ? (
                <p className="field-help" id={`${id}-max-super-help`}>Each year's amount is the general concessional cap less expected employer super, so it changes as pay and the cap change. Carry-forward cap amounts aren't included.</p>
              ) : (
                <>
                  <p className="field-help" id={`${id}-maximum-note`}>Based on current earnings, employer super and the general concessional cap.</p>
                  <div className="field-row">
                    <label htmlFor={id}>Extra pre-tax super contribution</label>
                    <div className="field-control">
                      <MoneyInput
                        id={id}
                        value={person.annualSalarySacrifice}
                        syncExternalValue
                        onChange={(annualSalarySacrifice) => updatePerson(index, { ...person, annualSalarySacrifice })}
                        invalid={error !== undefined}
                        describedBy={`${id}-help ${id}-maximum-note${error === undefined ? '' : ` ${id}-error`}`}
                      />
                      <p className="field-help" id={`${id}-help`}>Annual pre-tax contribution in addition to employer super.</p>
                      {error !== undefined && (
                        <div className="field-error" id={`${id}-error`}>
                          <p>{error.message}</p>
                          {maximum !== null && (
                            <button
                              type="button"
                              className="text-action"
                              onClick={() => {
                                updatePerson(index, {
                                  ...person,
                                  annualSalarySacrifice: contributionDraftAtMaximum(maximum),
                                })
                                requestAnimationFrame(() => document.getElementById(id)?.focus())
                              }}
                            >
                              Use maximum included amount
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </>
              )}
            </section>
          )
        })}
        {draft.extraSuperContributionsEnabled && (
          <details className="inline-detail plan-estimate-detail">
            <summary>How this estimate works</summary>
            <p>Calculated for a full financial year using the current inputs. Carry-forward concessional cap amounts and contributions already made this year are not included.</p>
          </details>
        )}
      </fieldset>

      {modelsMortgage && (
        <fieldset className="input-group plan-group mortgage-strategy-group">
          <legend>While working</legend>
          <StrategyToggle
            name="prioritise-offset"
            label="Prioritise offset"
            enabled={mortgage.prioritiseOffsetDuringAccumulation}
            disabledReason={mortgage.debtRecyclingEnabled && !mortgage.prioritiseOffsetDuringAccumulation
              ? 'Turn off Debt recycling to use Prioritise offset.' : undefined}
            errorId={workingStrategyErrorId}
            onChange={(prioritiseOffsetDuringAccumulation) =>
              updateMortgage('prioritiseOffsetDuringAccumulation', prioritiseOffsetDuringAccumulation)
            }
            help="Directs cash that would otherwise be invested outside super into the offset first while you are working."
          />
          <StrategyToggle
            name="fire-debt-recycling"
            label="Debt recycling"
            enabled={mortgage.debtRecyclingEnabled}
            disabledReason={mortgage.prioritiseOffsetDuringAccumulation && !mortgage.debtRecyclingEnabled
              ? 'Turn off Prioritise offset to use Debt recycling.' : undefined}
            errorId={workingStrategyErrorId}
            onChange={(debtRecyclingEnabled) =>
              updateMortgage('debtRecyclingEnabled', debtRecyclingEnabled)
            }
            help="Models cash that would otherwise be invested outside super as being recycled through the private part of your home loan first."
          />
          {mortgage.debtRecyclingEnabled && (
            <div className="dr-fire-fields">
              <PlanMortgageNumericField
                id="mortgage-deductible-debt"
                label="Current deductible debt"
                value={mortgage.currentDeductibleDebt}
                error={debtRecyclingErrorFor('currentDeductibleDebt')}
                onChange={(value) => updateMortgage('currentDeductibleDebt', value)}
                help="The deductible portion of your current home loan. It is not an additional loan."
              />
              <PlanMortgageNumericField
                id="mortgage-dr-investments"
                label="Current debt-recycled investments"
                value={mortgage.currentDebtRecycledInvestmentsBalance}
                error={debtRecyclingErrorFor('currentDebtRecycledInvestmentsBalance')}
                onChange={(value) => updateMortgage('currentDebtRecycledInvestmentsBalance', value)}
                help="Current market value linked to recycled debt. Include this amount within Investments outside super, not in addition to it."
              />
              {draft.relationshipStatus === 'couple' && (
                <div className="field-row">
                  <span className="field-label" id="mortgage-dr-owner-label">
                    Debt-recycled investments owner
                  </span>
                  <div className="field-control">
                    <div
                      className="segmented-control segmented-control--three"
                      role="radiogroup"
                      aria-labelledby="mortgage-dr-owner-label"
                      aria-describedby="mortgage-dr-owner-help"
                    >
                      {([
                        ['primary', 'You'],
                        ['partner', 'Partner'],
                        ['joint', 'Joint 50/50'],
                      ] as const).map(([value, label]) => (
                        <label key={value}>
                          <input
                            type="radio"
                            name="mortgage-dr-owner"
                            value={value}
                            checked={mortgage.debtRecyclingOwner === value}
                            onChange={() => updateMortgage('debtRecyclingOwner', value)}
                          />
                          <span>{label}</span>
                        </label>
                      ))}
                    </div>
                    <p className="field-help" id="mortgage-dr-owner-help">Used for current and future debt-recycled investments and the related deductible-interest tax effect.</p>
                  </div>
                </div>
              )}
            </div>
          )}
          {workingStrategyError !== undefined && (
            <p className="field-error" id={workingStrategyErrorId}>
              {workingStrategyError.message}
            </p>
          )}
        </fieldset>
      )}

      {modelsMortgage && (
        <fieldset className="input-group plan-group mortgage-retirement-group" aria-describedby="mortgage-retirement-help">
          <legend>At retirement</legend>
          <div className="segmented-control plan-toggle">
            {([
              ['continue_repayments', 'Continue repayments'],
              ['pay_off', 'Pay off'],
            ] as const).map(([value, label]) => (
              <label key={value}>
                <input
                  type="radio"
                  name="mortgage-retirement-treatment"
                  value={value}
                  checked={mortgage.mortgageAtRetirement === value}
                  onChange={() => updateMortgage('mortgageAtRetirement', value)}
                />
                <span>{label}</span>
              </label>
            ))}
          </div>
          <p className="field-help" id="mortgage-retirement-help">Applied at the estimated retirement date.</p>
        </fieldset>
      )}

      <fieldset className="input-group plan-group" aria-describedby={draft.additionalWorkEnabled ? undefined : 'additional-work-off-note'}>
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
              <div className="field-control-with-unit">
                <NumberInput
                  id="plan-additional-work"
                  value={draft.assumptions.additionalWorkAfterFireMonths}
                  onChange={(additionalWorkAfterFireMonths) => onChange({
                    ...draft,
                    assumptions: { ...draft.assumptions, additionalWorkAfterFireMonths },
                  })}
                  invalid={additionalWorkError !== undefined}
                  describedBy={`plan-additional-work-unit plan-additional-work-help plan-additional-work-reserve-note${additionalWorkError === undefined ? '' : ' plan-additional-work-error'}`}
                />
                <span id="plan-additional-work-unit">months</span>
              </div>
              <p className="field-help" id="plan-additional-work-help">Minimum extra time worked after the plan first reaches core financial independence.</p>
              <p className="field-help" id="plan-additional-work-reserve-note">If your selected retirement cash reserve takes longer to become fully funded, that later date may determine when you retire.</p>
              {additionalWorkError !== undefined && (
                <p className="field-error" id="plan-additional-work-error">{additionalWorkError.message}</p>
              )}
            </div>
          </div>
        ) : (
          <p className="field-help plan-state-note" id="additional-work-off-note">Saved extra time is excluded while this is Off.</p>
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
                describedBy={`plan-retirement-cash-reserve-unit plan-retirement-cash-reserve-help${retirementCashReserveError === undefined ? '' : ' plan-retirement-cash-reserve-error'}`}
                maximumFractionDigits={2}
                min={0}
                step={1}
              />
              <span id="plan-retirement-cash-reserve-unit">months of retirement spending</span>
            </div>
            <p className="field-help" id="plan-retirement-cash-reserve-help">
              Held in cash from retirement. A larger reserve may delay retirement.
            </p>
            <details className="inline-detail">
              <summary>How the reserve works</summary>
              <p>The full reserve is set aside at retirement once the remaining investments can still fund the plan.{modelsMortgage && ' Emergency cash stays protected.'} Sequence-risk scenarios may draw on the reserve while the stressed market remains below its retirement starting level.</p>
            </details>
            {retirementCashReserveError !== undefined && (
              <p className="field-error" id="plan-retirement-cash-reserve-error">
                {retirementCashReserveError.message}
              </p>
            )}
          </div>
        </div>
      </fieldset>

      {division293Warnings.length > 0 && (
        <section className="plan-contextual-choice" aria-labelledby="division-293-heading">
          <h3 id="division-293-heading">Division 293 tax</h3>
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
        </section>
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

function StrategyToggle({ name, label, enabled, disabledReason, errorId, onChange, help }: {
  name: string
  label: string
  enabled: boolean
  disabledReason?: string
  errorId?: string
  onChange: (enabled: boolean) => void
  help: string
}) {
  const helpId = `${name}-help`
  const reasonId = disabledReason === undefined ? undefined : `${name}-disabled-reason`
  const describedBy = [helpId, reasonId, errorId].filter(Boolean).join(' ')
  return (
    <div className="field-row mortgage-strategy-choice">
      <span className="field-label" id={`${name}-label`}>{label}</span>
      <div className="field-control">
        <div className="segmented-control" role="radiogroup" aria-labelledby={`${name}-label`} aria-describedby={describedBy}>
          <label>
            <input type="radio" name={name} checked={!enabled} onChange={() => onChange(false)} />
            <span>Off</span>
          </label>
          <label>
            <input type="radio" name={name} checked={enabled} disabled={disabledReason !== undefined} aria-describedby={reasonId} onChange={() => onChange(true)} />
            <span>On</span>
          </label>
        </div>
        {disabledReason !== undefined && <p className="field-help" id={reasonId}>{disabledReason}</p>}
        <p className="field-help" id={helpId}>{help}</p>
      </div>
    </div>
  )
}

function PlanMortgageNumericField({ id, label, value, error, onChange, help }: {
  id: string
  label: string
  value: string
  error?: InputValidationError
  onChange: (value: string) => void
  help: string
}) {
  const describedBy = `${id}-help${error === undefined ? '' : ` ${id}-error`}`
  return (
    <div className="field-row">
      <label htmlFor={id}>{label}</label>
      <div className="field-control">
        <MoneyInput id={id} value={value} onChange={onChange} invalid={error !== undefined} describedBy={describedBy} />
        <p className="field-help" id={`${id}-help`}>{help}</p>
        {error !== undefined && <p className="field-error" id={`${id}-error`}>{error.message}</p>}
      </div>
    </div>
  )
}
