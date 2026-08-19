import { useId, useMemo, useState, type ReactNode } from 'react'
import type { FireResult } from '../../engine'
import { buildSecondaryFireResultView, formatResultMoney, type ResultEvent } from './fireResultView'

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
  return <section className="result-chart" aria-labelledby={titleId}>
    <header><div><h3 id={titleId}>{title}</h3>{context && <p>{context}</p>}</div><ul className="chart-legend" aria-label="Series"><li><span className="chart-key chart-key--primary" />{firstLabel}</li><li><span className="chart-key chart-key--secondary" />{secondLabel}</li>{thirdLabel && <li><span className="chart-key chart-key--cash" />{thirdLabel}</li>}</ul></header>
    <div className="chart-frame"><svg viewBox={`0 0 ${width} ${height}`} role="img" aria-describedby={summaryId}>
      {[0, .5, 1].map((fraction) => { const lineY = y(max * fraction); return <g key={fraction}><line className="chart-grid" x1={plot.left} x2={width - plot.right} y1={lineY} y2={lineY} /><text className="chart-axis" x={plot.left - 8} y={lineY + 4}>{compactMoney(max * fraction)}</text></g> })}
      <path className="chart-line chart-line--secondary" d={path('second')} />{thirdLabel && <path className="chart-line chart-line--cash" d={points.map((item, index) => `${index === 0 ? 'M' : 'L'}${x(index).toFixed(1)},${y(item.third ?? 0).toFixed(1)}`).join(' ')} />}<path className="chart-line chart-line--primary" d={path('first')} />
      {eventPositions.map(({ event, index }) => <line key={`${event.label}-${event.date}`} className={`chart-event chart-event--${event.kind}`} x1={x(index)} x2={x(index)} y1={plot.top} y2={height - plot.bottom}><title>{event.label}: {formatDate(event.date, true)}</title></line>)}
      <line className="chart-cursor" x1={x(selectedIndex)} x2={x(selectedIndex)} y1={plot.top} y2={height - plot.bottom} /><circle className="chart-dot chart-dot--primary" cx={x(selectedIndex)} cy={y(point.first)} r="4" /><circle className="chart-dot chart-dot--secondary" cx={x(selectedIndex)} cy={y(point.second)} r="4" />
      <text className="chart-axis" x={plot.left} y={height - 8}>{formatDate(points[0]!.date)}</text><text className="chart-axis chart-axis--end" x={width - plot.right} y={height - 8}>{formatDate(points.at(-1)!.date)}</text>
    </svg><output className="chart-tooltip" aria-live="polite"><strong>{formatDate(point.date, true)}</strong><span>{firstLabel} <b>{formatResultMoney(point.first)}</b></span>{point.firstDetails?.map((detail) => <span className="chart-tooltip__detail" key={detail.label}>{detail.label} <b>{formatResultMoney(detail.value)}</b></span>)}<span>{secondLabel} <b>{formatResultMoney(point.second)}</b></span>{thirdLabel && <><span>{thirdLabel} <b>{formatResultMoney(point.third ?? 0)}</b></span>{point.thirdDetails?.map((detail) => <span className="chart-tooltip__detail" key={detail.label}>{detail.label} <b>{formatResultMoney(detail.value)}</b></span>)}</>}{eventPositions.filter(({ index }) => index === selectedIndex).map(({ event }) => <em key={event.label}>{event.label}</em>)}</output></div>
    <label className="chart-inspector"><span>Inspect month</span><input type="range" min="0" max={points.length - 1} value={selectedIndex} onChange={(event) => setSelected(Number(event.target.value))} aria-describedby={summaryId} /></label>
    <p id={summaryId} className="sr-only">Interactive line chart from {formatDate(points[0]!.date)} to {formatDate(points.at(-1)!.date)}. Use the Inspect month slider to hear exact values. Events: {events.map(({ label, date }) => `${label}, ${formatDate(date, true)}`).join('; ')}.</p>
  </section>
}
const DetailList = ({ children }: { children: ReactNode }) => <dl className="secondary-detail-list">{children}</dl>

export function SecondaryFireResults({ result }: { result: FireResult }) {
  const view = buildSecondaryFireResultView(result)
  if (view === null) return null
  return <div className="secondary-results">
    <section className="capital-summary" aria-labelledby="capital-summary-heading"><h3 id="capital-summary-heading">Required at FIRE</h3><dl className="capital-breakdown">{view.rows.map(({ label, value }) => <div key={label}><dt>{label}</dt><dd>{formatResultMoney(value)}</dd></div>)}<div className="capital-breakdown__total"><dt>Total required at FIRE</dt><dd>{formatResultMoney(view.totalRequiredAtFire)}</dd></div></dl>{view.rows.some(({ label }) => label === 'Super top-up required') && <p className="result-note">Included in the FIRE capital requirement to cover the modelled super-phase shortfall.</p>}{!view.capitalRowsReconcile && <p className="result-mapping-warning">The displayed capital components do not reconcile with the engine total.</p>}{view.emergencyFund !== null && <div className="emergency-fund-result"><span>Emergency fund</span><strong>{formatResultMoney(view.emergencyFund)}</strong><p>Held separately as a ring-fenced cash reserve and not included in the accessible capital total.</p></div>}</section>
    {(view.superFundingSurplus !== null || view.rows.some(({ label }) => label === 'Super top-up required')) && <section className="secondary-detail super-position"><h3>Super position</h3>{view.superFundingSurplus !== null ? <><DetailList><div><dt>Super funding surplus</dt><dd>{formatResultMoney(view.superFundingSurplus)}</dd></div></DetailList><p>May indicate scope to reduce future super contributions. This surplus does not reduce the capital required at FIRE.</p></> : <><DetailList><div><dt>Top-up required</dt><dd>{formatResultMoney(view.rows.find(({ label }) => label === 'Super top-up required')!.value)}</dd></div></DetailList><p>Included in Total required at FIRE.</p></>}</section>}
    <ResultsChart title="Retirement assets" points={view.assets.map((point) => ({ date: point.date, first: point.accessible, second: point.nonSuper, third: point.cashReserves, thirdDetails: [{ label: 'Emergency fund', value: point.emergencyFund }, { label: 'Excess offset', value: point.excessOffset }] }))} events={view.events} firstLabel="Accessible retirement assets" secondLabel="Non-super assets" thirdLabel="Cash reserves" />
    <ResultsChart title="Retirement funding" context="Annual amounts in today's dollars" points={view.funding.map((point) => ({ date: point.date, first: point.householdSpending, second: point.portfolioFunding, firstDetails: [{ label: 'Living expenses', value: point.livingExpenses }, { label: 'Mortgage', value: point.mortgage }] }))} events={view.events} firstLabel="Household spending" secondLabel="Portfolio withdrawals" />
    <section className="secondary-detail"><h3>Super</h3>{view.superAccess.map((person) => <div className="person-result" key={person.id}><h4>{person.label}</h4><DetailList><div><dt>Super accessible</dt><dd>{person.accessDate <= result.fireDate! ? 'Already accessible' : formatDate(person.accessDate)}</dd></div><div><dt>Balance at access</dt><dd>{formatResultMoney(person.balance)}</dd></div></DetailList></div>)}</section>
    <section className="secondary-detail"><h3>Later retirement</h3><DetailList><div><dt>Estimated Age Pension start</dt><dd>{view.agePensionStart === null ? 'Not projected' : view.agePensionStart.alreadyReceiving ? 'Already receiving' : formatDate(view.agePensionStart.date)}</dd></div>{view.endingBalance !== null && <div><dt>Projected ending balance</dt><dd>{formatResultMoney(view.endingBalance)}</dd></div>}<div><dt>Target ending balance</dt><dd>{formatResultMoney(view.targetEndingBalance)}</dd></div></DetailList></section>
    {view.mortgages.map((mortgage) => <section className="secondary-detail" key={mortgage.id}><h3>Mortgage at FIRE</h3><DetailList><div><dt>Treatment</dt><dd>{mortgage.treatment}</dd></div><div><dt>Projected mortgage balance</dt><dd>{formatResultMoney(mortgage.projectedBalance)}</dd></div><div><dt>Projected offset balance</dt><dd>{formatResultMoney(mortgage.projectedOffset)}</dd></div><div><dt>Emergency fund</dt><dd>{formatResultMoney(mortgage.emergencyFund)}</dd></div>{mortgage.treatment === 'Pay off at retirement' && <><div><dt>Offset available for payoff</dt><dd>{formatResultMoney(mortgage.offsetAvailableForPayoff)}</dd></div><div><dt>Remaining payoff from accessible assets</dt><dd>{formatResultMoney(mortgage.remainingPayoffFromAssets)}</dd></div></>}</DetailList></section>)}
  </div>
}
