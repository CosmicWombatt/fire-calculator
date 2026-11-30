import { useId, useState, type PointerEvent } from 'react'
import type { DebtRecyclingStrategyWealthSeries } from '../../types/debtRecycling'
import { formatDetailMoney } from '../displayMoney'

function compactMoney(value: number): string {
  const absolute = Math.abs(value)
  const sign = value < 0 ? '−' : ''
  if (absolute >= 1_000_000) return `${sign}$${(absolute / 1_000_000).toFixed(1)}m`
  if (absolute >= 1_000) return `${sign}$${Math.round(absolute / 1_000)}k`
  return `${sign}$${Math.round(absolute)}`
}

function formatDate(value: string, includeDay = false): string {
  const [year, month, day] = value.split('-').map(Number)
  return new Intl.DateTimeFormat('en-AU', {
    ...(includeDay ? { day: 'numeric' as const } : {}), month: 'short', year: 'numeric', timeZone: 'UTC',
  }).format(new Date(Date.UTC(year!, month! - 1, day!)))
}

export function DebtRecyclingWealthChart({ series }: { series: DebtRecyclingStrategyWealthSeries[] }) {
  const titleId = useId()
  const summaryId = useId()
  const svgTitleId = useId()
  const svgDescriptionId = useId()
  const pointCount = series[0]?.snapshots.length ?? 0
  const [selected, setSelected] = useState(0)
  const [isSliderFocused, setIsSliderFocused] = useState(false)
  const selectedIndex = Math.min(selected, Math.max(0, pointCount - 1))
  if (series.length === 0 || pointCount === 0) return null

  const width = 720, height = 300
  const plot = { left: 62, right: 14, top: 18, bottom: 38 }
  const values = series.flatMap((item) => item.snapshots.map((snapshot) => snapshot.afterTaxWealthReal))
  const rawMin = Math.min(...values), rawMax = Math.max(...values)
  const span = Math.max(1, rawMax - rawMin)
  const min = rawMin - span * 0.06, max = rawMax + span * 0.06
  const x = (index: number) => plot.left + index / Math.max(1, pointCount - 1) * (width - plot.left - plot.right)
  const y = (value: number) => plot.top + (max - value) / (max - min) * (height - plot.top - plot.bottom)
  const path = (item: DebtRecyclingStrategyWealthSeries) => item.snapshots.map((snapshot, index) => `${index === 0 ? 'M' : 'L'}${x(index).toFixed(1)},${y(snapshot.afterTaxWealthReal).toFixed(1)}`).join(' ')
  const inspectPointer = (event: PointerEvent<SVGSVGElement>) => {
    const rect = event.currentTarget.getBoundingClientRect()
    const pointerX = (event.clientX - rect.left) / rect.width * width
    const index = Math.round((pointerX - plot.left) / (width - plot.left - plot.right) * Math.max(1, pointCount - 1))
    setSelected(Math.max(0, Math.min(pointCount - 1, index)))
  }
  const selectedDate = series[0]!.snapshots[selectedIndex]!.date
  const dateText = formatDate(selectedDate, true)

  return <section className="dr-wealth-chart result-chart" aria-labelledby={titleId}>
    <header><div><h3 id={titleId}>Projected after-tax wealth over time</h3><p>Home value is excluded, so wealth may start below zero while mortgage debt remains.</p></div>
      <ul className="chart-legend dr-wealth-chart__legend" aria-label="Strategy series">{series.map((item, index) => <li key={item.strategyId}><span className={`chart-key dr-wealth-chart__key dr-wealth-chart__key--${index + 1}`} />{item.label}</li>)}</ul>
    </header>
    <div className="chart-frame"><svg viewBox={`0 0 ${width} ${height}`} role="img" aria-labelledby={`${svgTitleId} ${svgDescriptionId}`} onPointerMove={inspectPointer}>
      <title id={svgTitleId}>Projected after-tax wealth over time</title>
      <desc id={svgDescriptionId}>Prioritise offset, Invest directly and Debt recycle in today&apos;s dollars from {formatDate(series[0]!.snapshots[0]!.date)} to {formatDate(series[0]!.snapshots.at(-1)!.date)}.</desc>
      {[min, (min + max) / 2, max].map((tick) => <g key={tick}><line className="chart-grid" x1={plot.left} x2={width - plot.right} y1={y(tick)} y2={y(tick)} /><text className="chart-axis" x={plot.left - 9} y={y(tick) + 4}>{compactMoney(tick)}</text></g>)}
      {min < 0 && max > 0 && <line className="dr-wealth-chart__zero" x1={plot.left} x2={width - plot.right} y1={y(0)} y2={y(0)} />}
      {series.map((item, index) => <path key={item.strategyId} className={`chart-line dr-wealth-chart__line dr-wealth-chart__line--${index + 1}`} d={path(item)} />)}
      <line className="chart-cursor" x1={x(selectedIndex)} x2={x(selectedIndex)} y1={plot.top} y2={height - plot.bottom} />
      {series.map((item, index) => <circle key={item.strategyId} className={`dr-wealth-chart__dot dr-wealth-chart__dot--${index + 1}`} cx={x(selectedIndex)} cy={y(item.snapshots[selectedIndex]!.afterTaxWealthReal)} r="3" />)}
      <text className="chart-axis" x={plot.left} y={height - 8}>{formatDate(series[0]!.snapshots[0]!.date)}</text><text className="chart-axis chart-axis--end" x={width - plot.right} y={height - 8}>{formatDate(series[0]!.snapshots.at(-1)!.date)}</text>
    </svg><output className="chart-tooltip dr-wealth-chart__values" aria-live={isSliderFocused ? 'polite' : 'off'}><strong>{dateText}</strong>{series.map((item) => <span key={item.strategyId}>{item.label} <b>{formatDetailMoney(item.snapshots[selectedIndex]!.afterTaxWealthReal)}</b></span>)}</output></div>
    <label className="chart-inspector">
      <span>Inspect year</span>
      <input
        type="range"
        min="0"
        max={pointCount - 1}
        value={selectedIndex}
        aria-describedby={summaryId}
        aria-valuetext={dateText}
        onChange={(event) => setSelected(Number(event.target.value))}
        onFocus={() => setIsSliderFocused(true)}
        onBlur={() => setIsSliderFocused(false)}
      />
    </label>
    <p id={summaryId} className="sr-only">Interactive line chart with three strategies from {formatDate(series[0]!.snapshots[0]!.date)} to {formatDate(series[0]!.snapshots.at(-1)!.date)}. Use the Inspect year slider or move across the chart to hear projected amounts.</p>
  </section>
}
