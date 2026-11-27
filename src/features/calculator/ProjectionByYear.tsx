import { useId, useMemo, useState } from 'react'

import { analytics } from '../../analytics'
import { buildProjectionYears, type ProjectionYear } from '../../model/projectionYears'
import type { FireResult } from '../../types/result'
import { buildProjectionByYearView, type ProjectionTable } from './projectionByYearView'

const basisOptions = [
  ['today', "Today's dollars"],
  ['future', 'Future dollars'],
] as const

export function ProjectionByYear({ result }: { result: FireResult }) {
  const [basis, setBasis] = useState<ProjectionYear['basis']>('today')
  const basisName = useId()
  const { tables, unfundedHelp } = useMemo(() => buildProjectionByYearView(
    buildProjectionYears(result, basis),
    result.projection[0]?.people ?? [],
  ), [result, basis])
  const [income, spending, ...balances] = tables

  return (
    <details className="projection-by-year" onToggle={(event) => {
      if (event.currentTarget.open && event.target === event.currentTarget) analytics.sectionOpened('projection_by_year')
    }}>
      <summary>Projection by year</summary>
      <div className="projection-by-year__body">
        <div className="segmented-control" role="radiogroup" aria-label="Dollar basis">
          {basisOptions.map(([value, label]) => (
            <label key={value}>
              <input type="radio" name={basisName} checked={basis === value} onChange={() => setBasis(value)} />
              <span>{label}</span>
            </label>
          ))}
        </div>
        <p>Each row is a financial year, July to June, and balances are at its end. In each balance table, the opening balance plus the changes equals the closing balance. Investment return is after any tax taken from returns; in retirement, tax on investments outside super is shown separately. In today's dollars, Inflation adjustment shows the effect of valuing each month in today's dollars. Future dollars are the amounts in the year they happen, which is how tax thresholds are set.</p>
        {unfundedHelp && <p>{unfundedHelp}</p>}
        <YearTable table={income!} />
        <YearTable table={spending!} />
        {balances.length > 0 && (
          <p>Opening balances are after any offset cash above the useful amount is moved to investments, as the projection starts, so they can differ from what you entered.</p>
        )}
        {balances.map((table) => <YearTable key={table.caption} table={table} />)}
      </div>
    </details>
  )
}

function YearTable({ table }: { table: ProjectionTable }) {
  const { caption, columnGroups, columns, rows } = table
  const rowSpan = columnGroups?.length ? 2 : undefined
  return (
    <div className="projection-by-year__region" role="region" tabIndex={0} aria-label={caption}>
      <table>
        <caption>{caption}</caption>
        <colgroup><col className="projection-by-year__year" /></colgroup>
        {columnGroups?.map(({ label, columns }) => <colgroup key={label} span={columns.length} />)}
        <colgroup span={columns.length} />
        <thead>
          <tr>
            <th scope="col" rowSpan={rowSpan}>Year</th>
            {columnGroups?.map(({ label, columns }) => <th key={label} scope="colgroup" colSpan={columns.length}><span>{label}</span></th>)}
            {columns.map((label) => <th key={label} scope="col" rowSpan={rowSpan}>{label}</th>)}
          </tr>
          {rowSpan && <tr>
            {columnGroups?.flatMap(({ label, columns }) => columns.map((column) =>
              <th key={`${label}:${column}`} scope="col">{column}</th>))}
          </tr>}
        </thead>
        <tbody>
          {rows.map(({ year, ages, markers, cells }) => <tr key={year}>
            <th scope="row">{year}<span>{ages}</span>
              {markers.map((marker) => <strong key={marker}>{marker}</strong>)}
            </th>
            {cells.map((cell, index) => <td key={index}>{cell}</td>)}
          </tr>)}
        </tbody>
      </table>
    </div>
  )
}
