import { useMemo } from 'react'

import { analytics } from '../../analytics'
import type { DebtRecyclingStrategyWealthSeries } from '../../types/debtRecycling'
import { buildDebtRecyclingYearsView } from './debtRecyclingYearsView'

export function DebtRecyclingYears({ series }: { series: DebtRecyclingStrategyWealthSeries[] }) {
  const tables = useMemo(() => buildDebtRecyclingYearsView(series), [series])

  return (
    <details className="dr-yearly-breakdown" onToggle={(event) => {
      if (event.currentTarget.open && event.target === event.currentTarget) analytics.sectionOpened('yearly_breakdown')
    }}>
      <summary><span>Year by year</span><span className="dr-disclosure-chevron" aria-hidden="true">⌄</span></summary>
      <div className="dr-yearly-breakdown__body">
        <p>Each row adds up: opening wealth plus the flows equals closing wealth. Cash put in is the scheduled mortgage repayments plus monthly excess cash. Inflation adjustment shows the effect of valuing each month in today's dollars. Home value is excluded.</p>
        {tables.map(({ caption, columns, rows }) => (
          <div className="dr-yearly-breakdown__region" key={caption} role="region" tabIndex={0} aria-label={caption}>
            <table>
              <caption>{caption}</caption>
              <thead>
                <tr>
                  <th scope="col">Year</th>
                  {columns.map((label) => <th key={label} scope="col">{label}</th>)}
                </tr>
              </thead>
              <tbody>
                {rows.map(({ year, cells }) => (
                  <tr key={year}>
                    <th scope="row">{year}</th>
                    {cells.map((cell, index) => <td key={columns[index]}>{cell}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
      </div>
    </details>
  )
}
