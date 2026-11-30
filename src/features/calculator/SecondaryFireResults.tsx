import { useId, useMemo, useState, type ReactNode } from 'react'
import type { FireResult } from '../../engine'
import { formatDetailMoney, formatMoney, formatSignedMoney } from '../displayMoney'
import { buildSecondaryFireResultView, type CapitalRequirementRow, type ResultEvent } from './fireResultView'
import { SequenceRisk } from './SequenceRisk'

function formatDate(value: string, includeDay = false): string {
  const [year, month, day] = value.split('-').map(Number)
  return new Intl.DateTimeFormat('en-AU', { ...(includeDay ? { day: 'numeric' as const } : {}), month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(year!, month! - 1, day!)))
}
function compactMoney(value: number): string {
  return new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD', notation: 'compact', maximumFractionDigits: 1 }).format(value)
}

interface ChartPoint { date: string; first: number; second: number; third?: number; firstDetails?: Array<{ label: string; value: number }>; thirdDetails?: Array<{ label: string; value: number }> }
function ResultsChart({ title, context, points, events, firstLabel, secondLabel, thirdLabel }: { title: string; context?: string; points: ChartPoint[]; events: ResultEvent[]; firstLabel: string; secondLabel: string; thirdLabel?: string }) {
  const titleId = useId()
  const summaryId = useId()
  const [selected, setSelected] = useState(Math.max(0, points.length - 1))
  const [isSliderFocused, setIsSliderFocused] = useState(false)
  const width = 640, height = 250
  const plot = { left: 54, right: 12, top: 24, bottom: 34 }
  const max = Math.max(1, ...points.flatMap(({ first, second, third }) => [first, second, third ?? 0]))
  const x = (index: number) => plot.left + index / Math.max(1, points.length - 1) * (width - plot.left - plot.right)
  const y = (value: number) => plot.top + (1 - value / max) * (height - plot.top - plot.bottom)
  const path = (key: 'first' | 'second') => points.map((point, index) => `${index === 0 ? 'M' : 'L'}${x(index).toFixed(1)},${y(point[key]).toFixed(1)}`).join(' ')
  const eventPositions = useMemo(() => events.map((event) => ({ event, index: points.findIndex(({ date }) => date.slice(0, 7) === event.date.slice(0, 7)) })).filter(({ index }) => index >= 0), [events, points])
  const selectedIndex = Math.min(selected, Math.max(0, points.length - 1))
  const point = points[selectedIndex]
  if (point === undefined) return null
  const dateText = formatDate(point.date, true)
  return <section className="result-chart" aria-labelledby={titleId}>
    <header><div><h3 id={titleId}>{title}</h3>{context && <p>{context}</p>}</div><ul className="chart-legend" aria-label="Series"><li><span className="chart-key chart-key--primary" />{firstLabel}</li><li><span className="chart-key chart-key--secondary" />{secondLabel}</li>{thirdLabel && <li><span className="chart-key chart-key--cash" />{thirdLabel}</li>}</ul></header>
    <div className="chart-frame"><svg viewBox={`0 0 ${width} ${height}`} role="img" aria-labelledby={titleId} aria-describedby={summaryId}>
      {[0, .5, 1].map((fraction) => { const lineY = y(max * fraction); return <g key={fraction}><line className="chart-grid" x1={plot.left} x2={width - plot.right} y1={lineY} y2={lineY} /><text className="chart-axis" x={plot.left - 8} y={lineY + 4}>{compactMoney(max * fraction)}</text></g> })}
      <path className="chart-line chart-line--secondary" d={path('second')} />{thirdLabel && <path className="chart-line chart-line--cash" d={points.map((item, index) => `${index === 0 ? 'M' : 'L'}${x(index).toFixed(1)},${y(item.third ?? 0).toFixed(1)}`).join(' ')} />}<path className="chart-line chart-line--primary" d={path('first')} />
      {eventPositions.map(({ event, index }) => <line key={`${event.label}-${event.date}`} className={`chart-event chart-event--${event.kind}`} x1={x(index)} x2={x(index)} y1={plot.top} y2={height - plot.bottom}><title>{`${event.label}: ${formatDate(event.date, true)}`}</title></line>)}
      <line className="chart-cursor" x1={x(selectedIndex)} x2={x(selectedIndex)} y1={plot.top} y2={height - plot.bottom} /><circle className="chart-dot chart-dot--primary" cx={x(selectedIndex)} cy={y(point.first)} r="4" /><circle className="chart-dot chart-dot--secondary" cx={x(selectedIndex)} cy={y(point.second)} r="4" />
      <text className="chart-axis" x={plot.left} y={height - 8}>{formatDate(points[0]!.date)}</text><text className="chart-axis chart-axis--end" x={width - plot.right} y={height - 8}>{formatDate(points.at(-1)!.date)}</text>
    </svg><output className="chart-tooltip" aria-live={isSliderFocused ? 'polite' : 'off'}><strong>{dateText}</strong><span>{firstLabel} <b>{formatDetailMoney(point.first)}</b></span>{point.firstDetails?.filter(({ value }) => value !== 0).map((detail) => <span className="chart-tooltip__detail" key={detail.label}>{detail.label} <b>{formatDetailMoney(detail.value)}</b></span>)}<span>{secondLabel} <b>{formatDetailMoney(point.second)}</b></span>{thirdLabel && <><span>{thirdLabel} <b>{formatDetailMoney(point.third ?? 0)}</b></span>{point.thirdDetails?.filter(({ value }) => value !== 0).map((detail) => <span className="chart-tooltip__detail" key={detail.label}>{detail.label} <b>{formatDetailMoney(detail.value)}</b></span>)}</>}{eventPositions.filter(({ index }) => index === selectedIndex).map(({ event }) => <em key={event.label}>{event.label}</em>)}</output></div>
    <label className="chart-inspector">
      <span>Inspect month</span>
      <input
        type="range"
        min="0"
        max={points.length - 1}
        value={selectedIndex}
        aria-describedby={summaryId}
        aria-valuetext={dateText}
        onChange={(event) => setSelected(Number(event.target.value))}
        onFocus={() => setIsSliderFocused(true)}
        onBlur={() => setIsSliderFocused(false)}
      />
    </label>
    <p id={summaryId} className="sr-only">Interactive line chart from {formatDate(points[0]!.date)} to {formatDate(points.at(-1)!.date)}. Use the Inspect month slider to hear projected amounts. Events: {events.map(({ label, date }) => `${label}, ${formatDate(date, true)}`).join('; ')}.</p>
  </section>
}
const DetailList = ({ children }: { children: ReactNode }) => <dl className="secondary-detail-list">{children}</dl>

const capitalRowHelp: Record<CapitalRequirementRow['label'], string> = {
  'Living costs before super is available': 'Estimated accessible investments needed before the first super balance becomes available, after allowing for the full retirement projection.',
  'Mortgage costs before super is available': 'Accessible investments needed for mortgage costs before the first super balance becomes available.',
  'Extra capital needed after super access': 'Extra capital needed at retirement for the later years as super becomes available for withdrawals.',
}

export function SecondaryFireResults({ result }: { result: FireResult }) {
  const view = buildSecondaryFireResultView(result)
  if (view === null) return null
  const postSuperTopUp = view.rows.find(({ label }) => label === 'Extra capital needed after super access')

  return <div className="secondary-results">
    {view.totalRequiredAtFire !== null && <section className="capital-summary" aria-labelledby="capital-summary-heading">
      <h3 id="capital-summary-heading">Investments needed when you retire</h3>
      <dl className="capital-breakdown">
        {view.rows.map(({ label, value }) => (
          <div key={label}>
            <dt>{label}<small className="detail-value-help">{capitalRowHelp[label]}</small></dt>
            <dd>{formatMoney(value)}</dd>
          </div>
        ))}
        <div className="capital-breakdown__total"><dt>Total investments needed at retirement</dt><dd>{formatMoney(view.totalRequiredAtFire)}</dd></div>
      </dl>
      <p className="result-note">Based on the full retirement projection, including progressive tax on investment income.</p>
      {postSuperTopUp !== undefined && <p className="result-note">Extra capital is included to cover the later part of the retirement plan.</p>}
      {view.capitalRowsReconcile === false && <p className="result-mapping-warning">The displayed capital components do not match the calculated total.</p>}
      {view.reconciliationRows.length > 0 && <details className="capital-reconciliation">
        <summary>How this total adds up</summary>
        <p>The quick estimate adds up three parts. The full month-by-month retirement projection then corrects it for what the quick estimate leaves out, such as progressive tax, timing, Age Pension and the balance you want left at the end. The adjustment is that correction. It is not a tax or a fee.</p>
        <dl className="capital-breakdown">
          {view.reconciliationRows.map(({ label, value }) => (
            <div key={label} className={label === 'Total investments needed at retirement' ? 'capital-breakdown__total' : undefined}>
              <dt>{label}</dt>
              <dd>{label === 'Adjustment from the full retirement projection' ? formatSignedMoney(value) : formatMoney(value)}</dd>
            </div>
          ))}
        </dl>
      </details>}
    </section>}
    {view.emergencyFund !== null && <div className="emergency-fund-result"><span>Emergency cash kept aside</span><strong>{formatDetailMoney(view.emergencyFund)}</strong><p>This cash remains set aside throughout the calculation.</p></div>}
    {view.estimatedDebtRecyclingTaxBenefit !== null && <div className="dr-tax-benefit-result"><span>Estimated tax benefit from deductible interest</span><strong>{formatDetailMoney(view.estimatedDebtRecyclingTaxBenefit)}</strong><p>Estimated reduction in household tax from modelled deductible mortgage interest between now and your retirement date.</p></div>}
    {(view.superFundingSurplus !== null || postSuperTopUp !== undefined) && <section className="secondary-detail super-position">
      <h3>Retirement funding after super becomes available</h3>
      <p>Covers the later retirement years as each person's super becomes available and can be withdrawn.</p>
      {view.superFundingSurplus !== null ? <>
        <DetailList><div><dt>Estimated surplus</dt><dd>{formatDetailMoney(view.superFundingSurplus)}</dd></div></DetailList>
        <p>Projected funding exceeds the estimated later-retirement requirement.</p>
        <p>It does not reduce the investments needed before super becomes available.</p>
      </> : postSuperTopUp !== undefined && <>
        <DetailList><div><dt>Extra capital needed</dt><dd>{formatMoney(postSuperTopUp.value)}</dd></div></DetailList>
        <p>Included in Investments needed when you retire.</p>
      </>}
    </section>}
    <ResultsChart title="Retirement assets" points={view.assets.map((point) => ({ date: point.date, first: point.accessible, second: point.nonSuper, third: point.cashReserves, thirdDetails: [{ label: 'Retirement cash reserve', value: point.retirementReserve }, { label: 'Emergency cash kept aside', value: point.emergencyFund }, { label: 'Excess offset', value: point.excessOffset }] }))} events={view.events} firstLabel="Assets available to spend" secondLabel="Investments outside super" thirdLabel="Cash reserves" />
    <ResultsChart title="Retirement funding" context="Annual amounts in today's dollars" points={view.funding.map((point) => ({ date: point.date, first: point.householdSpending, second: point.portfolioFunding, firstDetails: [{ label: 'Living expenses', value: point.livingExpenses }, { label: 'Mortgage', value: point.mortgage }] }))} events={view.events} firstLabel="Total household spending" secondLabel="Withdrawn from investments" />
    <SequenceRisk sequenceOfReturns={result.sequenceOfReturns} targetEndingBalanceReal={result.targetEndingBalanceReal} />
    <section className="secondary-detail secondary-detail--tertiary">
      <h3>Super access</h3>
      {view.superAccess.map((person) => (
        <div className="person-result" key={person.id}>
          <h4>{person.label}</h4>
          <DetailList>
            <div>
              <dt>Expected super access</dt>
              <dd>{person.accessDate <= result.fireDate! ? 'Already accessible' : formatDate(person.accessDate)}</dd>
            </div>
            <div>
              <dt>Estimated balance at access</dt>
              <dd>{person.balance === null ? 'After plan end' : formatDetailMoney(person.balance)}</dd>
            </div>
          </DetailList>
        </div>
      ))}
    </section>
    <section className="secondary-detail secondary-detail--tertiary"><h3>Later-life outlook</h3><DetailList><div><dt>Estimated first Age Pension payment</dt><dd>{view.agePensionStart === null ? 'Not projected' : view.agePensionStart.alreadyReceiving ? 'Already receiving' : formatDate(view.agePensionStart.date)}<small className="detail-value-help">Subject to eligibility and future rules.</small></dd></div>{view.endingBalance !== null && <div><dt>Estimated assets at plan end</dt><dd>{formatDetailMoney(view.endingBalance)}</dd></div>}</DetailList></section>
  </div>
}
