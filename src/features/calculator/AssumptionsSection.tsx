import type { InputValidationError } from '../../engine'
import { AboutTheExampleFigures, ExampleFiguresLink, exampleReturnPeriod } from '../AboutTheExampleFigures'
import { formatPercentage } from '../displayPercent'
import { MoneyInput, NumberInput, PercentInput } from './NumericInput'
import type { AssumptionsDraft, HouseholdDraft } from './householdDraft'
import { parsePercentDraft } from './numericDraft'

const returnFields = [
  ['inflation', 'Inflation', 'Expected average annual increase in prices and living costs.'],
  ['nonSuperNominalReturnAfterFeesBeforeTax', 'Investment return outside super', 'Expected annual return before personal investment tax and inflation.'],
  ['superNominalReturnAfterFeesBeforeTax', 'Super investment return', 'Expected annual return before super investment tax and inflation.'],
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
  const parsedIncomeShare = parsePercentDraft(draft.assumptions.incomeReturnShare)
  const incomeShare = parsedIncomeShare.valid ? parsedIncomeShare.value / 100 : null
  const capitalGrowthShare = incomeShare === null ? null : 1 - incomeShare
  return (
    <section className="input-panel" aria-labelledby="assumptions-heading">
      <header className="input-panel__header">
        <p className="eyebrow">Future assumptions</p>
        <h2 id="assumptions-heading">Returns &amp; horizon</h2>
        <p>Set the future returns and how long the retirement plan should run.</p>
      </header>
      <form className="assumptions-form">
        <fieldset className="input-group" aria-describedby="returns-guidance">
          <legend>Returns and inflation</legend>
          <p className="shared-input-guidance" id="returns-guidance">Returns are entered after investment fees and before investment tax.</p>
          <p className="example-returns-guidance">The example returns are based on share index returns over the {exampleReturnPeriod}. See <ExampleFiguresLink calculator="fire" />.</p>
          {returnFields.map(([field, label, help]) => (
            <AssumptionField key={field} field={field} label={label} value={draft.assumptions[field]} error={errorFor(field)} onChange={(value) => update(field, value)} kind="percent" help={help} />
          ))}
          <details className="inline-detail returns-advanced">
            <summary>Advanced</summary>
            <AssumptionField field="incomeReturnShare" label="Income share of investment return" value={draft.assumptions.incomeReturnShare} error={errorFor('incomeReturnShare')} onChange={(value) => update('incomeReturnShare', value)} kind="percent" help="Share of the return paid as income; the remainder is capital growth." />
            <dl className="derived-percentages" aria-label="Investment return composition">
              <div><dt>Income</dt><dd>{incomeShare === null ? 'Not available' : formatPercentage(incomeShare)}</dd></div>
              <div><dt>Capital growth</dt><dd>{capitalGrowthShare === null ? 'Not available' : formatPercentage(capitalGrowthShare)}</dd></div>
            </dl>
            <AssumptionField field="frankingCreditRate" label="Franking credits relative to distributions" value={draft.assumptions.frankingCreditRate} error={errorFor('frankingCreditRate')} onChange={(value) => update('frankingCreditRate', value)} kind="percent" help="Estimated franking credits as a percentage of cash investment income." additionalDescriptionId="franking-credit-note" />
            <p className="field-help" id="franking-credit-note">Franking credits are modelled separately from the return above.</p>
          </details>
          <details className="inline-detail returns-note">
            <summary>Return methodology</summary>
            <p>The calculator estimates tax on investment income and future capital gains rather than asking you to guess an after-tax return. While you are working, ordinary non-super investment tax uses a simplified person-specific return adjustment. In the normal retirement projection, modelled investment income and franking are taxed progressively for each owner as the portfolio changes. Future CGT remains simplified and does not track purchase parcels. Capital gains already embedded in today&apos;s balance are included only through the optional Current unrealised capital gain estimate.</p>
            <p>The first part-year after retirement includes only investment income and franking earned from the retirement date. Salary and tax earlier in that financial year are not reconstructed.</p>
            <p>One future-CGT method applies to capital growth generated throughout the projection, using growth above inflation as an estimate and reserving the drag as returns accrue. Actual disposal timing and historical cost bases are not modelled. Legal treatment before the future regime begins differs from this modelling assumption.</p>
            <p>Known legislated values are used where available. Some later government values are projected using your inflation assumption or a separate national wage-growth assumption.</p>
          </details>
        </fieldset>
        <fieldset className="input-group">
          <legend>Retirement target</legend>
          <AssumptionField field="targetAge" label="Plan runs until age" value={draft.assumptions.targetAge} error={errorFor('targetAge')} onChange={(value) => update('targetAge', value)} kind="number" help="The calculation continues until the younger person reaches this age." />
          <AssumptionField field="targetEndingBalanceReal" label="Amount to leave at the end" value={draft.assumptions.targetEndingBalanceReal} error={errorFor('targetEndingBalanceReal')} onChange={(value) => update('targetEndingBalanceReal', value)} kind="money" help="Assets you want remaining at the plan-through age, in today's dollars." />
        </fieldset>
      </form>
      <AboutTheExampleFigures calculator="fire" />
    </section>
  )
}

function AssumptionField({ field, label, value, error, onChange, kind, help, additionalDescriptionId }: {
  field: keyof AssumptionsDraft
  label: string
  value: string
  error?: InputValidationError
  onChange: (value: string) => void
  kind: 'percent' | 'money' | 'number'
  help?: string
  additionalDescriptionId?: string
}) {
  const id = `assumption-${field}`
  const inputProps = {
    id,
    value,
    onChange,
    invalid: error !== undefined,
    describedBy: [help && `${id}-help`, additionalDescriptionId, error && `${id}-error`].filter(Boolean).join(' ') || undefined,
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
