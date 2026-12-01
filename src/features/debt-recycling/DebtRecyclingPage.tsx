import { useEffect, useMemo, useRef, useState } from 'react'

import { analytics } from '../../analytics'
import { DebtRecyclingWealthChart } from './DebtRecyclingWealthChart'
import { DebtRecyclingYears } from './DebtRecyclingYears'
import { formatMonth, strategyLabel, trancheLabel } from './debtRecyclingYearsView'
import {
  buildDebtRecyclingScenarioSummary,
  buildDebtRecyclingYearlyCsv,
  debtRecyclingExportFileName,
  selectedDebtRecyclingCases,
  type DebtRecyclingExportKind,
} from './debtRecyclingExport'
import {
  identifyHighestOutcomeIds,
  ownershipId,
  trancheStrategyId,
} from '../../model/debtRecyclingScenarioMatrix'
import type {
  DebtRecyclingComparisonInput,
  DebtRecyclingScenarioMatrixResult,
  InvestmentOwnership,
} from '../../types/debtRecycling'
import {
  CalculationController,
  effectivePhase,
  emptyCalculationSnapshot,
  noWorkersMessage,
  pendingAnnouncement,
  type CalculationPhase,
} from '../calculator/calculationLifecycle'
import { calculateDebtRecyclingInWorker } from './debtRecyclingCalculationClient'
import { GovernmentValuesUsed } from '../calculator/GovernmentValuesUsed'
import { MoneyInput, PercentInput, RateInput } from '../calculator/NumericInput'
import { localTodayISODate } from '../calculator/sessionDate'
import { formatDetailMoney, formatHeadlineMoney, formatSignedDetailMoney } from '../displayMoney'
import { downloadFile } from '../downloadFile'
import { AboutTheExampleFigures, ExampleFiguresLink } from '../AboutTheExampleFigures'
import { FixedAssumptions } from '../FixedAssumptions'
import { AboutTheseEstimates } from '../AboutTheseEstimates'
import { SupportPanel } from '../SupportPanel'
import {
  debtRecyclingInputFromDraft,
  defaultDebtRecyclingDraft,
  deriveDebtRecyclingAmortisationTermMonths,
  type DebtRecyclingDraft,
  type DebtRecyclingDraftError,
  updateDebtRecyclingMortgageDraft,
} from './debtRecyclingDraft'
import {
  clearDebtRecyclingDraft,
  loadDebtRecyclingDraftLoadState,
  saveDebtRecyclingDraft,
} from './debtRecyclingPersistence'

const fixedDebtRecyclingAssumptions = [
  ["Estimated CGT", " on investments still held assumes they are sold after employment income has stopped."],
  ["Loan split sizes", " are $25k, $50k, $100k and $200k for the fixed strategies, and $25k, $50k, $100k, $200k, $400k and so on for Stepped."],
  ["Loan splits", " all have the same interest rate and the same maturity date."],
  ["Fees:", " no lender, split, brokerage, refinance or account fees."],
  ["Borrowing:", " no borrowing other than the recycled home loan."],
  ["Taxable income:", " each person's entered taxable income is the same every year, and all of it is treated as labour income for the Working Australians Tax Offset (WATO)."],
  ["Returns and interest:", " the same investment return, income share, franking and interest rate every month."],
  ["Compared at:", " the first 12-month anniversary on or after the scheduled mortgage payoff."],
] as const

const asOfDateFormat = new Intl.DateTimeFormat('en-AU', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
})

function ownershipLabel(value: InvestmentOwnership): string {
  if (value.type === 'joint50') return 'Joint 50/50'
  return value.personId === 'you' ? 'You' : 'Partner'
}

interface CalculatedDebtRecyclingResult {
  input: DebtRecyclingComparisonInput
  result: DebtRecyclingScenarioMatrixResult
}

function useDebtRecyclingCalculation(draft: DebtRecyclingDraft) {
  const draftKey = JSON.stringify(draft)
  const asOfDate = useMemo(() => localTodayISODate(), [])
  const preparation = useMemo(() => debtRecyclingInputFromDraft(draft, asOfDate), [draft, asOfDate])
  const [snapshot, setSnapshot] = useState(() =>
    emptyCalculationSnapshot<CalculatedDebtRecyclingResult, DebtRecyclingDraftError>(
      preparation.valid ? undefined : preparation.errors,
    ),
  )
  const controllerRef = useRef<CalculationController<DebtRecyclingComparisonInput, CalculatedDebtRecyclingResult, DebtRecyclingDraftError> | null>(null)
  const submitImmediately = useRef(true)

  useEffect(() => {
    const controller = new CalculationController<DebtRecyclingComparisonInput, CalculatedDebtRecyclingResult, DebtRecyclingDraftError>({
      calculate: async (input) => ({ input, result: await calculateDebtRecyclingInWorker(input) }),
      onChange: setSnapshot,
      resultAnnouncement: () => 'Results updated.',
    })
    controllerRef.current = controller
    submitImmediately.current = true

    return () => {
      controller.destroy()
      controllerRef.current = null
    }
  }, [])

  useEffect(() => {
    const immediate = submitImmediately.current
    submitImmediately.current = false
    controllerRef.current?.submit(
      preparation.valid ? { valid: true, inputs: preparation.input } : preparation,
      draftKey,
      { immediate },
    )
  }, [preparation, draftKey])

  const discardResult = () => {
    submitImmediately.current = true
    controllerRef.current?.discardResult()
  }

  const phase = effectivePhase(snapshot, draftKey)
  const hasResult = snapshot.result !== null
  return {
    ...snapshot,
    phase,
    isStale: hasResult && phase !== 'current',
    announcement: phase === 'current' ? snapshot.announcement : pendingAnnouncement(phase, hasResult),
    discardResult,
  }
}

function ResultStatus({ phase, announcement, hasResult }: {
  phase: CalculationPhase
  announcement: string
  hasResult: boolean
}) {
  const status = {
    current: 'Results up to date',
    debouncing: hasResult ? 'Update pending' : 'Calculating',
    calculating: 'Calculating',
    invalid: 'Check inputs',
    error: 'Calculation error',
  }[phase]
  return <p className="calculation-status" data-phase={phase} role="status" aria-live="polite" aria-atomic="true">
    <span className="calculation-status__dot" aria-hidden="true" />
    <span aria-hidden="true">{status}</span>
    <span className="sr-only">{phase === 'current' ? 'Results are up to date.' : announcement}</span>
  </p>
}

function ChoiceGroup<Value extends string>({
  legend,
  name,
  value,
  options,
  onChange,
  help,
}: {
  legend: string
  name: string
  value: Value
  options: readonly { value: Value; label: string; detail?: string }[]
  onChange: (value: Value) => void
  help?: string
}) {
  const helpId = help ? `${name}-help` : undefined
  return <fieldset className="dr-choice-group" aria-describedby={helpId}>
    <legend>{legend}</legend>
    <div className={`dr-choice-grid dr-choice-grid--${options.length}`}>
      {options.map((option) => <label key={option.value}>
        <input type="radio" name={name} value={option.value} checked={value === option.value} onChange={() => onChange(option.value)} />
        <span><strong>{option.label}</strong>{option.detail && <small>{option.detail}</small>}</span>
      </label>)}
    </div>
    {help && <p className="field-help" id={helpId}>{help}</p>}
  </fieldset>
}

function DraftField({
  field,
  label,
  draft,
  error,
  onChange,
  kind = 'money',
  help,
  syncExternalValue = false,
}: {
  field: keyof DebtRecyclingDraft
  label: string
  draft: DebtRecyclingDraft
  error?: DebtRecyclingDraftError
  onChange: (field: keyof DebtRecyclingDraft, value: string) => void
  kind?: 'money' | 'percent' | 'rate'
  help?: string
  syncExternalValue?: boolean
}) {
  const id = `dr-${field}`
  const describedBy = [help && `${id}-help`, error && `${id}-error`].filter(Boolean).join(' ') || undefined
  const props = { id, value: String(draft[field]), onChange: (value: string) => onChange(field, value), invalid: error !== undefined, describedBy, syncExternalValue }
  const Input = kind === 'money' ? MoneyInput : kind === 'rate' ? RateInput : PercentInput
  return <div className="field-row">
    <label htmlFor={id}>{label}</label>
    <div className="field-control">
      <Input {...props} />
      {help && <p className="field-help" id={`${id}-help`}>{help}</p>}
      {error && <p className="field-error" id={`${id}-error`}>{error.message}</p>}
    </div>
  </div>
}

export function DebtRecyclingResults({ result, input, phase, announcement, onOpenChecks }: CalculatedDebtRecyclingResult & {
  phase: CalculationPhase
  announcement: string
  onOpenChecks: () => void
}) {
  const { offset, direct: selectedDirect, debtRecycle: selectedDr } = selectedDebtRecyclingCases(result, input)
  const split = result.debtRecycle.trancheComparisons.find((group) => group.id === `debt_tranche|direct:${ownershipId(input.ownership)}|recycled:${ownershipId(input.debtRecyclingOwnership)}`)!
  const visibleOutcomes = [
    { id: 'offset', label: 'Prioritise offset', wealth: offset.result.afterTaxStrategyWealthReal },
    { id: 'direct', label: 'Invest directly', wealth: selectedDirect.result.afterTaxStrategyWealthReal },
    { id: 'debt-recycle', label: 'Debt recycle', wealth: selectedDr.result.afterTaxStrategyWealthReal },
  ]
  const winningIds = new Set(identifyHighestOutcomeIds(visibleOutcomes.map(({ id, wealth }) => ({ id, afterTaxStrategyWealthReal: wealth }))))
  const selectedApproach = trancheLabel(selectedDr.trancheStrategy)
  const splitComparisonTitle = 'Compare loan split strategies'
  const chartSeries = result.selectedWealthSeries.map((series) => ({ ...series, label: strategyLabel(series) }))
  return <section className="dr-results" aria-labelledby="dr-results-heading">
    <header className="dr-results__header">
      <h2 id="dr-results-heading">Results</h2>
      <p>Projected after-tax wealth in today&apos;s dollars. Today&apos;s dollars are future amounts converted back to today&apos;s value using your Inflation assumption.</p>
      <div className="result-meta">
        <p>As at <strong>{asOfDateFormat.format(new Date(result.asOfDate))}</strong> · Calculator version <strong>{result.modelVersion}</strong></p>
        <ResultStatus phase={phase} announcement={announcement} hasResult />
      </div>
    </header>
    {phase !== 'current' && <p className="result-freshness">Showing the previous valid result while inputs update.</p>}
    <div className="dr-outcome-grid">
      <article className={winningIds.has('offset') ? 'dr-outcome-card--highest' : undefined}><div className="dr-outcome-card__heading"><h3>Prioritise offset</h3>{winningIds.has('offset') && <span>Highest estimate</span>}</div><strong>{formatHeadlineMoney(offset.result.afterTaxStrategyWealthReal)}</strong><dl className="dr-card-metadata"><div><dt>Excess investments owner</dt><dd>{ownershipLabel(offset.directOwnership)}</dd></div></dl></article>
      <article className={winningIds.has('direct') ? 'dr-outcome-card--highest' : undefined}><div className="dr-outcome-card__heading"><h3>Invest directly</h3>{winningIds.has('direct') && <span>Highest estimate</span>}</div><strong>{formatHeadlineMoney(selectedDirect.result.afterTaxStrategyWealthReal)}</strong><p>{formatSignedDetailMoney(selectedDirect.afterTaxWealthDifferenceVsOffsetReal)} vs Prioritise offset</p><small>Owner: {ownershipLabel(selectedDirect.directOwnership)}</small></article>
      <article className={winningIds.has('debt-recycle') ? 'dr-outcome-card--highest' : undefined}><div className="dr-outcome-card__heading"><h3>Debt recycle</h3>{winningIds.has('debt-recycle') && <span>Highest estimate</span>}</div><strong>{formatHeadlineMoney(selectedDr.result.afterTaxStrategyWealthReal)}</strong><p>{formatSignedDetailMoney(selectedDr.afterTaxWealthDifferenceVsOffsetReal)} vs Prioritise offset</p><dl className="dr-card-metadata"><div><dt>Loan split strategy</dt><dd>{selectedApproach}</dd></div><div><dt>Direct investments</dt><dd>{ownershipLabel(selectedDr.directOwnership)}</dd></div><div><dt>Debt-recycled investments</dt><dd>{ownershipLabel(selectedDr.debtRecyclingOwnership)}</dd></div></dl></article>
    </div>
    <p className="dr-highest-caveat">Which strategy has the highest estimate depends on the assumptions entered, especially the investment return and interest rate. It isn't a recommendation of a strategy or financial product.</p>
    <div className="dr-comparison-date"><span>Compared at</span><strong>{formatMonth(result.comparisonDate)}</strong><small>All three strategies use the same comparison date: the first 12-month anniversary on or after the baseline scheduled mortgage payoff month.</small></div>
    <DebtRecyclingWealthChart series={chartSeries} />
    <AboutTheseEstimates
      calculator="debt_recycling"
      ruleCurrency={result.ruleCurrency}
      focusId="dr-assumptions-and-limitations"
    />
    <details className="dr-details" onToggle={(event) => {
      if (event.currentTarget.open && event.target === event.currentTarget) analytics.sectionOpened('details')
    }}>
      <summary>Details</summary>
      <div className="dr-details__content">
        <section><h3>Outcome</h3><dl><div><dt>Projected investment balance <small>Gross before estimated CGT</small></dt><dd>{formatDetailMoney(selectedDr.result.investmentMarketValueReal)}</dd></div><div><dt>Home-loan debt recycled</dt><dd>{formatDetailMoney(selectedDr.result.totalRecycledReal)}</dd></div><div><dt>Loan splits required</dt><dd>{selectedDr.result.loanSplitsRequired}</dd></div></dl><p>A modelled loan-structure count only. Actual lender limits, minimum split sizes, fees and account administration vary.</p></section>
        <section><h3>Tax effects</h3><dl><div><dt>Total deductible interest</dt><dd>{formatDetailMoney(selectedDr.result.cumulativeDeductibleInterestReal)}</dd></div><div><dt>Total estimated tax benefit</dt><dd>{formatDetailMoney(selectedDr.result.cumulativeDeductibleInterestTaxBenefitReal)}</dd></div><div><dt>Estimated CGT on investments still held</dt><dd>{formatDetailMoney(selectedDr.result.terminalEmbeddedCgtTaxReal)}</dd></div></dl><p>Assumes these investments are eventually sold after employment income has ceased. This is an estimated liability, not tax already paid.</p></section>
        <details className="dr-split-comparison" onToggle={(event) => {
          if (event.currentTarget.open && event.target === event.currentTarget) analytics.sectionOpened('loan_split_comparison')
        }}>
          <summary>{splitComparisonTitle}</summary>
          <div className="dr-split-comparison__content">
            <p>Smaller fixed splits can recycle cash sooner but may require many lender splits. Stepped uses one split at each standard rung and normally progresses with each additional $25k of fresh cash.</p>
            <div className="dr-split-table-wrap" role="region" tabIndex={0} aria-label={splitComparisonTitle}>
              <table>
                <caption className="sr-only">{splitComparisonTitle}</caption>
                <thead>
                  <tr>
                    <th scope="col">Loan split strategy</th>
                    <th scope="col">Projected after-tax wealth</th>
                    <th scope="col">Loan splits required</th>
                  </tr>
                </thead>
                <tbody>{split.entries.map((entry) => {
                  const isSelected = trancheStrategyId(entry.trancheStrategy!) === trancheStrategyId(input.recyclingTrancheStrategy)
                  return <tr key={entry.scenarioId}><th scope="row"><span>{trancheLabel(entry.trancheStrategy!)}</span>{isSelected && <small>Selected</small>}</th><td>{formatDetailMoney(entry.afterTaxStrategyWealthReal)}</td><td>{entry.loanSplitsRequired}</td></tr>
                })}</tbody>
              </table>
            </div>
          </div>
        </details>
        <DebtRecyclingYears series={result.selectedWealthSeries} />
        <GovernmentValuesUsed summary={result.ruleSetSummary} />
        <section>
          <h3 id="dr-assumptions-and-limitations" tabIndex={-1}>Assumptions and limitations</h3>
          <ul>
            <li>All three strategies start with the same allocatable cash and monthly excess cash and use the same comparison date.</li>
            <li>Returns are deterministic assumptions, home value is excluded, and lender split fees, brokerage and administration are not modelled.</li>
            <li>The calculator assumes recycled borrowing is kept separate and used only for the modelled investments. It does not determine whether interest on your actual loan is tax deductible.</li>
            <li>Fixed strategies use repeated equal-sized loan splits plus a final residual. Stepped uses at most one $25k, $50k, $100k, $200k, $400k and higher standard split, plus a final residual where required.</li>
            <li>Normal Stepped progression uses another $25k of fresh cash plus eligible lower-rung sale proceeds to carry into the next higher planned split. Every carry holding must be more than 12 months old; otherwise, or when funding is insufficient, cash waits rather than creating a duplicate split.</li>
            <li>The final remainder keeps the loan structure equal to the actual loan balance without duplicate split sizes. It may require more than $25k of fresh cash at the end.</li>
            <li>CGT on investments still held assumes eventual sale after employment income has ceased. An actual Stepped sale uses the entered taxable income for that owner.</li>
            <li>Loan splits required is a structural model indicator, not a guarantee of lender product limits, minimum split sizes or account administration.</li>
          </ul>
          <FixedAssumptions lines={fixedDebtRecyclingAssumptions} />
        </section>
        <DebtRecyclingExport result={result} input={input} phase={phase} />
        <button type="button" className="text-action" onClick={onOpenChecks}>How the calculators have been checked</button>
      </div>
    </details>
    <SupportPanel heading="h3" />
  </section>
}

function DebtRecyclingExport({ result, input, phase }: CalculatedDebtRecyclingResult & { phase: CalculationPhase }) {
  const disabled = phase !== 'current'
  const description = disabled ? 'dr-export-availability' : undefined

  function save(kind: DebtRecyclingExportKind) {
    if (disabled) return
    const content = kind === 'csv'
      ? buildDebtRecyclingYearlyCsv(result, input)
      : buildDebtRecyclingScenarioSummary(result, input)
    const mimeType = kind === 'csv' ? 'text/csv;charset=utf-8' : 'application/json'
    downloadFile(content, debtRecyclingExportFileName(kind, result), mimeType)
    analytics.exportFile('debt_recycling', kind)
  }

  return <section className="dr-export" aria-labelledby="dr-export-heading">
    <h3 id="dr-export-heading">Export</h3>
    <div className="dr-export__actions">
      <button type="button" disabled={disabled} aria-describedby={description} onClick={() => save('csv')}>Download yearly breakdown (CSV)</button>
      <button type="button" disabled={disabled} aria-describedby={description} onClick={() => save('summary')}>Download scenario summary</button>
    </div>
    {disabled && <p id={description}>Available when results are up to date.</p>}
    <p>These files contain the figures you entered, including taxable income. They're created on this device and aren't sent anywhere.</p>
  </section>
}

const unreadableDraftNotice = "Your saved scenario couldn't be restored. The example scenario is shown instead."

const draftStorageLabels = {
  example: 'Example figures',
  saved: 'Saved on this device',
  unsaved: 'Not saved on this device',
}

export function DebtRecyclingPage({ onOpenChecks }: { onOpenChecks: () => void }) {
  const [hydratedDraft] = useState(loadDebtRecyclingDraftLoadState)
  const [draft, setDraft] = useState(hydratedDraft.draft)
  const [amortisationTermMonths, setAmortisationTermMonths] = useState(() =>
    deriveDebtRecyclingAmortisationTermMonths(draft),
  )
  const [formVersion, setFormVersion] = useState(0)
  const [storageNotice, setStorageNotice] = useState(
    hydratedDraft.fallbackReason === 'unreadable' ? unreadableDraftNotice : undefined,
  )
  const [draftStorageStatus, setDraftStorageStatus] = useState<keyof typeof draftStorageLabels>(
    hydratedDraft.saved && hydratedDraft.fallbackReason === undefined ? 'saved' : 'example',
  )
  useEffect(() => {
    if (hydratedDraft.fallbackReason !== undefined) {
      analytics.error('saved_draft_unreadable', 'debt_recycling')
    }
  }, [hydratedDraft.fallbackReason])
  const calculation = useDebtRecyclingCalculation(draft)
  const errorFor = (field: keyof DebtRecyclingDraft) => calculation.validationErrors.find((error) => error.field === field)
  const changeDraft = (nextDraft: DebtRecyclingDraft) => {
    setDraft(nextDraft)
    const saved = saveDebtRecyclingDraft(nextDraft)
    if (!saved) analytics.holdError('storage_unavailable', 'debt_recycling')
    setDraftStorageStatus(saved ? 'saved' : 'unsaved')
  }
  const update = (field: keyof DebtRecyclingDraft, value: string) => {
    if (
      field === 'currentLoanBalance' ||
      field === 'annualInterestRatePercent' ||
      field === 'monthlyRepayment'
    ) {
      const updated = updateDebtRecyclingMortgageDraft(
        draft,
        amortisationTermMonths,
        field,
        value,
      )
      setAmortisationTermMonths(updated.amortisationTermMonths)
      changeDraft(updated.draft)
      return
    }
    changeDraft({ ...draft, [field]: value })
  }
  const reset = () => {
    if (!window.confirm('Reset the Debt Recycling calculator to the example figures? This deletes the Debt Recycling scenario saved on this device.')) return
    analytics.reset('debt_recycling')
    calculation.discardResult()
    const cleared = clearDebtRecyclingDraft()
    if (!cleared) analytics.error('reset_not_deleted', 'debt_recycling')
    setDraftStorageStatus('example')
    setStorageNotice(cleared ? undefined : "Your saved scenario couldn't be deleted from this device.")
    setDraft({ ...defaultDebtRecyclingDraft })
    setAmortisationTermMonths(
      deriveDebtRecyclingAmortisationTermMonths(defaultDebtRecyclingDraft),
    )
    setFormVersion((value) => value + 1)
  }
  const ownershipOptions = [{ value: 'you', label: 'You' }, { value: 'partner', label: 'Partner' }, { value: 'joint50', label: 'Joint 50/50' }] as const
  const approachHelp = draft.trancheStrategy === 'ladder'
    ? 'Uses one planned loan split at each standard size: $25k, $50k, $100k, $200k, $400k and so on, plus a final remainder if needed. As you save each additional $25k, eligible lower-rung investments can be consolidated to recycle the next larger split.'
    : `Each time enough cash is available, $${Number(draft.trancheStrategy).toLocaleString('en-AU')} of home-loan debt is converted into a separate investment-purpose loan split.`

  return <>
    <div className="calculator-header" id="main-content" tabIndex={-1}><div><h1>Debt Recycling</h1><p>Compare prioritising your offset, investing directly, and debt recycling using cash available now and each month.</p></div></div>
    {storageNotice !== undefined && <aside className="migration-notice" aria-label={storageNotice}>
      <div><span>{storageNotice}</span></div>
      <button type="button" className="text-action" onClick={() => {
        setStorageNotice(undefined)
        requestAnimationFrame(() => document.getElementById('main-content')?.focus())
      }}>Dismiss</button>
    </aside>}
    <main className="dr-workspace">
      <section className="dr-inputs" aria-labelledby="dr-input-heading" key={formVersion}>
        <header className="dr-inputs__title">
          <h2 id="dr-input-heading">Inputs and strategy settings</h2>
          {draftStorageStatus === 'example' && <div className="dr-example-notice">
            <span className="dr-example-label">Example figures</span>
            <ExampleFiguresLink calculator="debt-recycling" />
          </div>}
        </header>
        <form>
          <fieldset className="dr-input-group"><legend>Household</legend><ChoiceGroup legend="Household type" name="dr-household" value={draft.relationshipStatus} options={[{ value: 'single', label: 'Single' }, { value: 'couple', label: 'Couple' }]} onChange={(value) => changeDraft({ ...draft, relationshipStatus: value })} /><DraftField field="yourTaxableIncome" label="Your annual taxable income" draft={draft} error={errorFor('yourTaxableIncome')} onChange={update} help="Excludes income from the investments modelled here." />{draft.relationshipStatus === 'couple' && <DraftField field="partnerTaxableIncome" label="Partner annual taxable income" draft={draft} error={errorFor('partnerTaxableIncome')} onChange={update} help="Excludes income from the investments modelled here." />}</fieldset>
          <fieldset className="dr-input-group"><legend>Mortgage and cash available now</legend><DraftField field="currentLoanBalance" label="Current home loan balance" draft={draft} error={errorFor('currentLoanBalance')} onChange={update} /><DraftField field="annualInterestRatePercent" label="Annual mortgage interest rate" kind="rate" draft={draft} error={errorFor('annualInterestRatePercent')} onChange={update} /><DraftField field="monthlyRepayment" label="Required monthly mortgage repayment" draft={draft} error={errorFor('monthlyRepayment')} onChange={update} help="Changing the interest rate updates this repayment to keep the scheduled loan end month the same. Editing the repayment sets a new end month." syncExternalValue /><DraftField field="currentOffsetBalance" label="Offset cash available to allocate" draft={draft} error={errorFor('currentOffsetBalance')} onChange={update} help="Cash in your offset that you are willing to use in this comparison. Exclude cash you want to keep aside." /><DraftField field="monthlyExcessCash" label="Monthly excess cash" draft={draft} error={errorFor('monthlyExcessCash')} onChange={update} help="What you can consistently allocate each month after normal spending and your required mortgage repayment." /></fieldset>
          <details className="dr-input-group dr-input-disclosure">
            <summary>Investment assumptions</summary>
            <p className="shared-input-guidance">Returns are entered after investment fees and before investment tax.</p>
            <DraftField field="inflationPercent" label="Inflation" kind="percent" draft={draft} error={errorFor('inflationPercent')} onChange={update} help="Expected average annual increase in prices and living costs." />
            <DraftField field="expectedInvestmentReturnPercent" label="Investment return" kind="percent" draft={draft} error={errorFor('expectedInvestmentReturnPercent')} onChange={update} help="Expected annual return before personal investment tax and inflation." />
            <DraftField field="incomeReturnSharePercent" label="Income share of investment return" kind="percent" draft={draft} error={errorFor('incomeReturnSharePercent')} onChange={update} help="Share of the return paid as income; the remainder is capital growth." />
            <DraftField field="frankingCreditRatePercent" label="Franking credits relative to distributions" kind="percent" draft={draft} error={errorFor('frankingCreditRatePercent')} onChange={update} help="Estimated franking credits as a percentage of cash investment income." />
            <AboutTheExampleFigures calculator="debt-recycling" />
          </details>
          <fieldset className="dr-input-group"><legend>Strategy settings</legend>{draft.relationshipStatus === 'couple' && <><ChoiceGroup legend="Owner of direct investments" name="direct-owner" value={draft.directOwnership} options={ownershipOptions} onChange={(value) => changeDraft({ ...draft, directOwnership: value })} help="Used for direct and other non-borrowed investments." /><ChoiceGroup legend="Owner of debt-recycled investments" name="dr-owner" value={draft.debtRecyclingOwnership} options={ownershipOptions} onChange={(value) => changeDraft({ ...draft, debtRecyclingOwnership: value })} help="Used for investments bought with recycled borrowing and their deductible-interest tax effect." /></>}<ChoiceGroup legend="Loan split strategy" name="tranche" value={draft.trancheStrategy} options={[{ value: '25000', label: '$25k splits' }, { value: '50000', label: '$50k splits' }, { value: '100000', label: '$100k splits' }, { value: '200000', label: '$200k splits' }, { value: 'ladder', label: 'Stepped' }]} onChange={(value) => changeDraft({ ...draft, trancheStrategy: value })} help={approachHelp} /></fieldset>
        </form>
      </section>
      {calculation.result !== null
        ? <DebtRecyclingResults {...calculation.result} phase={calculation.phase} announcement={calculation.announcement} onOpenChecks={onOpenChecks} />
        : <section className="dr-results dr-results--unavailable" aria-labelledby="dr-results-heading">
          <p className="eyebrow">Scenario results</p>
          <h2 id="dr-results-heading">
            {calculation.phase === 'invalid' || calculation.phase === 'error' ? 'Results unavailable' : 'Calculating results'}
          </h2>
          {calculation.phase === 'invalid' && <p>Correct the highlighted inputs to see results.</p>}
          {calculation.phase === 'error' && <p>
            {calculation.calculationErrorKind === 'no-workers'
              ? noWorkersMessage
              : "The calculation couldn't be completed. Check your inputs or reset to the example figures."}
          </p>}
          <ResultStatus phase={calculation.phase} announcement={calculation.announcement} hasResult={false} />
        </section>}
      <footer className="app-footer"><span>{draftStorageLabels[draftStorageStatus]}</span><button type="button" className="text-action" onClick={reset}>Reset Debt Recycling calculator</button></footer>
    </main>
  </>
}
