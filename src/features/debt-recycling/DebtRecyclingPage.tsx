import { useEffect, useMemo, useState } from 'react'

import { calculateBreakevenReturn } from '../../model/debtRecyclingBreakeven'
import { DebtRecyclingWealthChart } from './DebtRecyclingWealthChart'
import {
  calculateDebtRecyclingScenarioMatrix,
  ownershipId,
  trancheStrategyId,
} from '../../model/debtRecyclingScenarioMatrix'
import type {
  BreakevenReturnResult,
  DebtRecyclingComparisonInput,
  DebtRecyclingScenarioMatrixResult,
  InvestmentOwnership,
  ScenarioComparisonEntry,
} from '../../types/debtRecycling'
import type { CalculationPhase } from '../calculator/calculationLifecycle'
import { MoneyInput, PercentInput } from '../calculator/NumericInput'
import { localTodayISODate } from '../calculator/sessionDate'
import {
  debtRecyclingInputFromDraft,
  defaultDebtRecyclingDraft,
  type DebtRecyclingDraft,
  type DebtRecyclingDraftError,
} from './debtRecyclingDraft'
import {
  clearDebtRecyclingDraft,
  hasSavedDebtRecyclingDraft,
  loadDebtRecyclingDraft,
  saveDebtRecyclingDraft,
} from './debtRecyclingPersistence'

const money = new Intl.NumberFormat('en-AU', {
  style: 'currency',
  currency: 'AUD',
  maximumFractionDigits: 0,
})
const percent = new Intl.NumberFormat('en-AU', {
  style: 'percent',
  minimumFractionDigits: 1,
  maximumFractionDigits: 2,
})
const month = new Intl.DateTimeFormat('en-AU', {
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
})

function formatMonth(date: string): string {
  const [year, monthNumber] = date.split('-').map(Number)
  return month.format(new Date(Date.UTC(year!, monthNumber! - 1, 1)))
}

function formatSignedMoney(value: number): string {
  return `${value >= 0 ? '+' : '−'}${money.format(Math.abs(value))}`
}

function ownershipLabel(value: InvestmentOwnership): string {
  if (value.type === 'joint50') return 'Joint 50/50'
  return value.personId === 'you' ? 'You' : 'Partner'
}

function trancheLabel(value: { type: 'fixed'; trancheNominal: number } | { type: 'ladder' }): string {
  return value.type === 'ladder' ? 'Ladder' : `$${value.trancheNominal / 1_000}k`
}

function useDebtRecyclingCalculation(draft: DebtRecyclingDraft) {
  const asOfDate = useMemo(() => localTodayISODate(), [])
  const submission = useMemo(
    () => debtRecyclingInputFromDraft(draft, asOfDate),
    [asOfDate, draft],
  )
  const [snapshot, setSnapshot] = useState<{
    phase: CalculationPhase
    result: DebtRecyclingScenarioMatrixResult | null
    input: DebtRecyclingComparisonInput | null
    errors: DebtRecyclingDraftError[]
  }>(() => {
    if (!submission.valid) return { phase: 'invalid', result: null, input: null, errors: submission.errors }
    try {
      return {
        phase: 'current',
        result: calculateDebtRecyclingScenarioMatrix(submission.input),
        input: submission.input,
        errors: [],
      }
    } catch {
      return { phase: 'error', result: null, input: null, errors: [] }
    }
  })

  useEffect(() => {
    if (!submission.valid) {
      setSnapshot((current) => ({ ...current, phase: 'invalid', errors: submission.errors }))
      return
    }
    setSnapshot((current) => ({ ...current, phase: 'debouncing', errors: [] }))
    let calculationTimer: number | undefined
    const debounce = window.setTimeout(() => {
      setSnapshot((current) => ({ ...current, phase: 'calculating' }))
      calculationTimer = window.setTimeout(() => {
        try {
          const result = calculateDebtRecyclingScenarioMatrix(submission.input)
          setSnapshot({ phase: 'current', result, input: submission.input, errors: [] })
        } catch {
          setSnapshot((current) => ({ ...current, phase: 'error', errors: [] }))
        }
      }, 0)
    }, 220)
    return () => {
      window.clearTimeout(debounce)
      if (calculationTimer !== undefined) window.clearTimeout(calculationTimer)
    }
  }, [submission])

  return { ...snapshot, submission, asOfDate }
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
  return <fieldset className="dr-choice-group">
    <legend>{legend}</legend>
    <div className={`dr-choice-grid dr-choice-grid--${options.length}`}>
      {options.map((option) => <label key={option.value}>
        <input type="radio" name={name} value={option.value} checked={value === option.value} onChange={() => onChange(option.value)} />
        <span><strong>{option.label}</strong>{option.detail && <small>{option.detail}</small>}</span>
      </label>)}
    </div>
    {help && <p className="field-help">{help}</p>}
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
}: {
  field: keyof DebtRecyclingDraft
  label: string
  draft: DebtRecyclingDraft
  error?: DebtRecyclingDraftError
  onChange: (field: keyof DebtRecyclingDraft, value: string) => void
  kind?: 'money' | 'percent'
  help?: string
}) {
  const id = `dr-${field}`
  const describedBy = [help && `${id}-help`, error && `${id}-error`].filter(Boolean).join(' ') || undefined
  const props = { id, value: String(draft[field]), onChange: (value: string) => onChange(field, value), invalid: error !== undefined, describedBy }
  return <div className="field-row">
    <label htmlFor={id}>{label}</label>
    <div className="field-control">
      {kind === 'money' ? <MoneyInput {...props} /> : <PercentInput {...props} />}
      {help && <p className="field-help" id={`${id}-help`}>{help}</p>}
      {error && <p className="field-error" id={`${id}-error`}>{error.message}</p>}
    </div>
  </div>
}

function ComparisonRows({ entries, labelBy }: { entries: ScenarioComparisonEntry[]; labelBy: 'direct' | 'recycled' | 'tranche' }) {
  return <div className="dr-comparison-list">
    {entries.map((entry) => <div className="dr-comparison-row" key={entry.scenarioId}>
      <span>{labelBy === 'direct' ? ownershipLabel(entry.directOwnership) : labelBy === 'recycled' ? ownershipLabel(entry.debtRecyclingOwnership!) : trancheLabel(entry.trancheStrategy!)}</span>
      <strong>{money.format(entry.afterTaxStrategyWealthReal)}</strong>
      <small>{entry.isTiedHighestOutcome ? 'Highest projected' : `${formatSignedMoney(entry.differenceFromHighestOutcomeReal)} from highest`}</small>
      {entry.recyclingEventCount !== undefined && <small>{entry.recyclingEventCount} recycling events</small>}
    </div>)}
  </div>
}

export function DebtRecyclingBreakevenResult({ result, assumedReturn }: { result: BreakevenReturnResult; assumedReturn: number }) {
  return <div className="dr-breakeven-result">
    {result.status === 'found' ? <>
      <p>Debt recycling matches Offset at</p>
      <strong>{percent.format(result.breakevenAnnualNominalReturn)} p.a.</strong>
      <p>Your assumed investment return: {percent.format(assumedReturn)}</p>
      <p>Difference: {result.breakevenAnnualNominalReturn <= assumedReturn ? '+' : '−'}{percent.format(Math.abs(assumedReturn - result.breakevenAnnualNominalReturn))}</p>
    </> : result.status === 'no_crossing' ? <p>No breakeven was found within the modelled return range.</p> : <p>A single breakeven return could not be calculated reliably for this setup.</p>}
  </div>
}


function Results({ result, phase, input, breakeven, onCalculateBreakeven }: { result: DebtRecyclingScenarioMatrixResult; phase: CalculationPhase; input: DebtRecyclingComparisonInput; breakeven: BreakevenReturnResult | null; onCalculateBreakeven: () => void }) {
  const selectedDirect = result.directInvest.cases.find((item) => ownershipId(item.directOwnership) === ownershipId(input.ownership))!
  const selectedDr = result.debtRecycle.cases.find((item) => ownershipId(item.directOwnership) === ownershipId(input.ownership) && ownershipId(item.debtRecyclingOwnership) === ownershipId(input.debtRecyclingOwnership) && trancheStrategyId(item.trancheStrategy) === trancheStrategyId(input.recyclingTrancheStrategy))!
  const offset = result.offset.cases.find((item) => item.id === selectedDr.matchedOffsetCaseId)!
  const split = result.debtRecycle.trancheComparisons.find((group) => group.id === `debt_tranche|direct:${ownershipId(input.ownership)}|recycled:${ownershipId(input.debtRecyclingOwnership)}`)!
  const directSensitivity = result.debtRecycle.directOwnershipComparisons.find((group) => group.id === `dr_direct_ownership|recycled:${ownershipId(input.debtRecyclingOwnership)}|${trancheStrategyId(input.recyclingTrancheStrategy)}`)
  const recycledSensitivity = result.debtRecycle.debtRecyclingOwnershipComparisons.find((group) => group.id === `dr_recycled_ownership|direct:${ownershipId(input.ownership)}|${trancheStrategyId(input.recyclingTrancheStrategy)}`)
  const highest = result.overall.highestProjectedOutcomes
  const highestLabels = highest.map((outcome) => {
    if (outcome.family === 'debt_recycle') {
      const item = result.debtRecycle.cases.find((candidate) => candidate.id === outcome.scenarioId)!
      return `Debt recycle — Direct: ${ownershipLabel(item.directOwnership)} · Recycled: ${ownershipLabel(item.debtRecyclingOwnership)} · ${trancheLabel(item.trancheStrategy)}${item.trancheStrategy.type === 'fixed' ? ' fixed' : ''}`
    }
    if (outcome.family === 'direct_invest') {
      const item = result.directInvest.cases.find((candidate) => candidate.id === outcome.scenarioId)!
      return `Invest directly — ${ownershipLabel(item.directOwnership)}`
    }
    const item = result.offset.cases.find((candidate) => candidate.id === outcome.scenarioId)!
    return `Offset — ${ownershipLabel(item.directOwnership)}`
  })
  const status = phase === 'current' ? 'Results up to date' : phase === 'invalid' ? 'Check inputs' : phase === 'error' ? 'Calculation error' : phase === 'calculating' ? 'Calculating' : 'Update pending'
  return <section className="dr-results" aria-labelledby="dr-results-heading">
    <header className="dr-results__header"><div><p className="eyebrow">Scenario results</p><h2 id="dr-results-heading">Projected after-tax wealth</h2><p>Today&apos;s dollars</p></div><p className="calculation-status" data-phase={phase} role="status" aria-live="polite"><span className="calculation-status__dot" aria-hidden="true" />{status}</p></header>
    {phase !== 'current' && <p className="result-freshness">Showing the previous valid result while inputs update.</p>}
    <div className="dr-comparison-date"><span>Compared at</span><strong>{formatMonth(result.comparisonDate)}</strong><small>All strategies use the scheduled end date of the current mortgage.</small></div>
    <div className="dr-outcome-grid">
      <article><h3>Offset</h3><strong>{money.format(offset.result.afterTaxStrategyWealthReal)}</strong></article>
      <article><h3>Invest directly</h3><strong>{money.format(selectedDirect.result.afterTaxStrategyWealthReal)}</strong><p>{formatSignedMoney(selectedDirect.afterTaxWealthDifferenceVsOffsetReal)} vs Offset</p><small>{ownershipLabel(selectedDirect.directOwnership)}</small></article>
      <article><h3>Debt recycle</h3><strong>{money.format(selectedDr.result.afterTaxStrategyWealthReal)}</strong><p>{formatSignedMoney(selectedDr.afterTaxWealthDifferenceVsOffsetReal)} vs Offset<br />{formatSignedMoney(selectedDr.afterTaxWealthDifferenceVsMatchedDirectInvestReal)} vs matched direct investing</p><small>DR ownership: {ownershipLabel(selectedDr.debtRecyclingOwnership)}<br />Direct ownership: {ownershipLabel(selectedDr.directOwnership)}<br />Approach: {trancheLabel(selectedDr.trancheStrategy)}{selectedDr.trancheStrategy.type === 'fixed' ? ' fixed' : ''}</small></article>
    </div>
    <DebtRecyclingWealthChart series={result.selectedWealthSeries} selectedDebtRecycleConfiguration={`${trancheLabel(selectedDr.trancheStrategy)}${selectedDr.trancheStrategy.type === 'fixed' ? ' fixed' : ''} · DR owner ${ownershipLabel(selectedDr.debtRecyclingOwnership)} · Direct owner ${ownershipLabel(selectedDr.directOwnership)}`} />
    <section className="dr-highlight"><p className="eyebrow">Highest projected outcome</p><h3>{highest.length > 1 ? `${highest.length} configurations tied` : highestLabels[0]}</h3><strong>{money.format(highest[0]!.afterTaxStrategyWealthReal)}</strong>{highest.length > 1 && <ul>{highestLabels.map((label) => <li key={label}>{label}</li>)}</ul>}<p>This is a modelled scenario comparison, not a recommendation.</p></section>
    <section className="dr-result-section"><h3>Compare debt-recycling approaches</h3><ComparisonRows entries={split.entries} labelBy="tranche" /><p className="result-note">Fixed split sizes are modelled as buy-and-hold. Ladder uses available cash immediately across the $25k, $50k, $100k and $200k targets. If cash is short, it may sell the minimum eligible holdings needed to fund the next target, then restarts at $25k after each completed cycle while private debt remains.</p></section>
    {input.relationshipStatus === 'couple' && <details className="dr-detail"><summary>Ownership sensitivity</summary><div className="dr-dual-comparison"><div><h4>Direct investment ownership</h4>{directSensitivity && <ComparisonRows entries={directSensitivity.entries} labelBy="direct" />}</div><div><h4>Debt-recycled investment ownership</h4>{recycledSensitivity && <ComparisonRows entries={recycledSensitivity.entries} labelBy="recycled" />}</div></div></details>}
    <section className="dr-result-section"><h3>Breakeven investment return</h3>{breakeven ? <DebtRecyclingBreakevenResult result={breakeven} assumedReturn={input.assumptions.nonSuperNominalReturnAfterFeesBeforeTax} /> : <button type="button" className="secondary-action" onClick={onCalculateBreakeven}>Calculate selected DR breakeven</button>}</section>
    <details className="dr-detail"><summary>Details</summary><dl><div><dt>Investment value</dt><dd>{money.format(result.selected.debtRecycle.investmentMarketValueReal)}</dd></div><div><dt>Amount recycled</dt><dd>{money.format(result.selected.debtRecycle.totalRecycledReal)}</dd></div><div><dt>Deductible interest</dt><dd>{money.format(result.selected.debtRecycle.cumulativeDeductibleInterestReal)}</dd></div><div><dt>Modelled tax benefit</dt><dd>{money.format(result.selected.debtRecycle.cumulativeDeductibleInterestTaxBenefitReal)}</dd></div><div><dt>Recycling events</dt><dd>{result.selected.debtRecycle.recyclingEventCount}</dd></div><div><dt>Ladder rollovers</dt><dd>{result.selected.debtRecycle.ladderRolloverCount}</dd></div></dl></details>
    <aside className="dr-tax-note"><strong>Tax assumption</strong><p>The model assumes recycled borrowing is kept separate and used only for the modelled investments. It does not determine whether interest on your actual loan is tax deductible.</p></aside>
    <details className="dr-methodology"><summary>How this comparison works</summary><ul><li>Every strategy starts with the same cash available to allocate. Offset keeps cash only up to the outstanding home-loan balance and invests any excess immediately; direct investing invests it immediately; debt recycling makes it available to recycle immediately.</li><li>As the Offset loan balance falls, newly ineffective offset cash is released to direct investment before that month&apos;s investment return.</li><li>Fixed approaches and ordinary direct investing are buy-and-hold.</li><li>Ladder cycles through $25k, $50k, $100k and $200k. Available pool cash can fund several consecutive targets at the same transaction boundary.</li><li>If pool cash cannot fund the next target, eligible holdings older than 12 months are selected in rung and acquisition order. Only the minimum set whose after-tax proceeds plus pool cash fully funds the target is sold.</li><li>On a Ladder sale, the selected holdings&apos; linked deductible principal returns to private character before the replacement target is established. Unsold holdings stay invested, and completing $200k moves the cycle&apos;s holdings into buy-and-hold without a sale.</li><li>For investments still held, projected CGT assumes they are eventually sold after employment income has ceased. This estimated liability is used only to report after-tax wealth and does not reduce investment returns before a sale. A Ladder sale that actually occurs during the projection uses the taxable income entered for that owner.</li><li>The historical individual 50% CGT discount is not used.</li><li>Returns are deterministic assumptions, not forecasts. Results are in today&apos;s dollars and exclude home value, lender fees, brokerage and administrative effort.</li></ul></details>
  </section>
}

export function DebtRecyclingPage() {
  const [draft, setDraft] = useState(loadDebtRecyclingDraft)
  const [formVersion, setFormVersion] = useState(0)
  const [persistenceEnabled, setPersistenceEnabled] = useState(hasSavedDebtRecyclingDraft)
  const calculation = useDebtRecyclingCalculation(draft)
  const [breakeven, setBreakeven] = useState<BreakevenReturnResult | null>(null)
  useEffect(() => {
    if (persistenceEnabled) saveDebtRecyclingDraft(draft)
  }, [draft, persistenceEnabled])
  useEffect(() => setBreakeven(null), [draft])
  const errorFor = (field: keyof DebtRecyclingDraft) => calculation.errors.find((error) => error.field === field)
  const changeDraft = (updater: (current: DebtRecyclingDraft) => DebtRecyclingDraft) => {
    setPersistenceEnabled(true)
    setDraft(updater)
  }
  const update = (field: keyof DebtRecyclingDraft, value: string) => changeDraft((current) => ({ ...current, [field]: value }))
  const reset = () => {
    if (!window.confirm('Reset the Debt Recycling calculator to the example figures?')) return
    clearDebtRecyclingDraft()
    setPersistenceEnabled(false)
    setDraft(defaultDebtRecyclingDraft)
    setFormVersion((value) => value + 1)
  }
  const ownershipOptions = [{ value: 'you', label: 'You' }, { value: 'partner', label: 'Partner' }, { value: 'joint50', label: 'Joint 50/50' }] as const

  return <>
    <header className="calculator-header" id="main-content" tabIndex={-1}><div><h1>Debt Recycling</h1><p>Compare using cash you can allocate now and your monthly excess cash for offset, direct investing or debt recycling.</p></div><a className="text-action" href="#dr-methodology">Methodology and assumptions</a></header>
    <main className="dr-workspace">
      <section className="dr-inputs" aria-labelledby="dr-input-heading" key={formVersion}>
        <header><p className="eyebrow">Scenario inputs</p><h2 id="dr-input-heading">Inputs and strategy settings</h2><p>Each strategy uses the same starting cash flow and comparison date.</p></header>
        <form onChange={() => setPersistenceEnabled(true)}>
          <fieldset className="dr-input-group"><legend>Household</legend><ChoiceGroup legend="Household type" name="dr-household" value={draft.relationshipStatus} options={[{ value: 'single', label: 'Single' }, { value: 'couple', label: 'Couple' }]} onChange={(value) => setDraft((current) => ({ ...current, relationshipStatus: value }))} /><DraftField field="yourTaxableIncome" label="Your taxable income" draft={draft} error={errorFor('yourTaxableIncome')} onChange={update} />{draft.relationshipStatus === 'couple' && <DraftField field="partnerTaxableIncome" label="Partner taxable income" draft={draft} error={errorFor('partnerTaxableIncome')} onChange={update} />}</fieldset>
          <fieldset className="dr-input-group"><legend>Mortgage and cash available now</legend><DraftField field="currentLoanBalance" label="Current home loan balance" draft={draft} error={errorFor('currentLoanBalance')} onChange={update} /><DraftField field="annualInterestRatePercent" label="Interest rate" kind="percent" draft={draft} error={errorFor('annualInterestRatePercent')} onChange={update} /><DraftField field="monthlyRepayment" label="Monthly repayment" draft={draft} error={errorFor('monthlyRepayment')} onChange={update} /><DraftField field="currentOffsetBalance" label="Offset cash available to allocate" draft={draft} error={errorFor('currentOffsetBalance')} onChange={update} help="Cash currently in your offset that you are willing to use in this comparison. Exclude cash you want to keep aside." /><DraftField field="monthlyExcessCash" label="Monthly excess cash" draft={draft} error={errorFor('monthlyExcessCash')} onChange={update} help="What you can consistently allocate each month after normal spending and your required mortgage repayment." /></fieldset>
          <details className="dr-input-group dr-input-disclosure"><summary>Investment assumptions</summary><DraftField field="expectedInvestmentReturnPercent" label="Expected investment return" kind="percent" draft={draft} error={errorFor('expectedInvestmentReturnPercent')} onChange={update} /><DraftField field="incomeReturnSharePercent" label="Income share of investment return" kind="percent" draft={draft} error={errorFor('incomeReturnSharePercent')} onChange={update} /><DraftField field="frankingCreditRatePercent" label="Franking credits relative to distributions" kind="percent" draft={draft} error={errorFor('frankingCreditRatePercent')} onChange={update} /><DraftField field="inflationPercent" label="Inflation" kind="percent" draft={draft} error={errorFor('inflationPercent')} onChange={update} /></details>
          <fieldset className="dr-input-group"><legend>Strategy settings</legend>{draft.relationshipStatus === 'couple' && <><ChoiceGroup legend="Direct investment ownership" name="direct-owner" value={draft.directOwnership} options={ownershipOptions} onChange={(value) => setDraft((current) => ({ ...current, directOwnership: value }))} help="Applies to investments bought without recycled borrowing, including direct investing and later direct contributions inside a debt-recycling scenario." /><ChoiceGroup legend="Debt-recycled investment ownership" name="dr-owner" value={draft.debtRecyclingOwnership} options={ownershipOptions} onChange={(value) => setDraft((current) => ({ ...current, debtRecyclingOwnership: value }))} help="Applies only to investments bought with recycled borrowing and the related deductible-interest tax effect." /></>}<ChoiceGroup legend="Debt-recycling approach" name="tranche" value={draft.trancheStrategy} options={[{ value: '25000', label: '$25k fixed' }, { value: '50000', label: '$50k fixed' }, { value: '100000', label: '$100k fixed' }, { value: '200000', label: '$200k fixed' }, { value: 'ladder', label: 'Ladder' }]} onChange={(value) => setDraft((current) => ({ ...current, trancheStrategy: value }))} help="Cycles through $25k, $50k, $100k and $200k. Available cash can fund several consecutive splits immediately; after $200k, the cycle starts again at $25k while private debt remains." />{draft.trancheStrategy === 'ladder' && <details><summary>How Ladder works</summary><p>Cash waiting in the recycling pool is applied immediately to each target in sequence, so several holdings can coexist in a cycle. If cash cannot fund the next target, holdings older than 12 months are considered in rung and acquisition order, and only the minimum set whose after-tax proceeds plus pool cash fully funds that target is sold. Their linked deductible debt returns to private character before the replacement split is established. Unsold holdings remain invested; completing the $200k target moves the cycle&apos;s holdings into buy-and-hold without a sale.</p></details>}</fieldset>
        </form>
      </section>
      {calculation.result && calculation.input ? <Results result={calculation.result} phase={calculation.phase} input={calculation.input} breakeven={breakeven} onCalculateBreakeven={() => {
        if (!calculation.submission.valid) return
        const input = calculation.submission.input
        setBreakeven(calculateBreakevenReturn(input, { family: 'debt_recycle', directOwnership: input.ownership, debtRecyclingOwnership: input.debtRecyclingOwnership, trancheStrategy: input.recyclingTrancheStrategy }))
      }} /> : <section className="dr-results dr-results--unavailable"><p className="eyebrow">Scenario results</p><h2>Results unavailable</h2><p>Correct the highlighted inputs to calculate this scenario.</p><p className="calculation-status" data-phase={calculation.phase} role="status">Check inputs</p></section>}
    </main>
    <footer className="app-footer"><span>Saved on this device</span><button type="button" className="text-action" onClick={reset}>Reset Debt Recycling calculator</button></footer>
    <span id="dr-methodology" />
  </>
}
