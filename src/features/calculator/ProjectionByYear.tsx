import { useId, useMemo, useState } from 'react'

import { analytics } from '../../analytics'
import { buildProjectionYears, type ProjectionYear } from '../../model/projectionYears'
import type { FireResult } from '../../types/result'
import { buildProjectionByYearView } from './projectionByYearView'

const basisOptions = [
  ['today', "Today's dollars"],
  ['future', 'Future dollars'],
] as const

export function ProjectionByYear({ result }: { result: FireResult }) {
  const [basis, setBasis] = useState<ProjectionYear['basis']>('today')
  const basisName = useId()
  const { table: { caption, columns, rows }, unfundedHelp } = useMemo(() => buildProjectionByYearView(
    buildProjectionYears(result, basis),
    result.projection[0]?.people ?? [],
  ), [result, basis])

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
        <p>Each row is a financial year, July to June, and balances are at its end. Future dollars are the amounts in the year they happen, which is how tax thresholds are set. Employment income after tax includes any tax benefit from deductible interest. The monthly projection export has every account and line.</p>
        {unfundedHelp && <p>{unfundedHelp}</p>}
        <div className="projection-by-year__region" role="region" tabIndex={0} aria-label={caption}>
          <table>
            <caption>{caption}</caption>
            <thead>
              <tr>
                <th scope="col">Year</th>
                {columns.map((label) => <th key={label} scope="col">{label}</th>)}
              </tr>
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
      </div>
    </details>
  )
}
