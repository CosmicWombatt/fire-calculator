import type { RuleSetSummary } from '../../types/result'
import { buildGovernmentValuesView, type GovernmentValue } from './governmentValuesView'

function VersionValues({ values }: { values: readonly GovernmentValue[] }) {
  return <dl className="rule-provenance__values">
    {values.map((value, index) => <div key={index} className={'table' in value ? 'rule-provenance__table-value' : undefined}>
      <dt>{value.label}</dt>
      <dd>{'text' in value ? value.text : <table aria-label={value.label}>
        {value.table.columns && <thead><tr>
          {value.table.columns.map((column, columnIndex) => column
            ? <th scope="col" key={column}>{column}</th>
            : <td key={columnIndex} />)}
        </tr></thead>}
        <tbody>{value.table.rows.map(({ label, cells }, rowIndex) => <tr key={rowIndex}>
          {label && <th scope="row">{label}</th>}
          {cells.map((cell, columnIndex) => <td key={columnIndex}>{cell}</td>)}
        </tr>)}</tbody>
      </table>}</dd>
    </div>)}
  </dl>
}

export function GovernmentValuesUsed({ summary, onOpen }: {
  summary: RuleSetSummary | RuleSetSummary<'tax' | 'medicare'>
  onOpen?: () => void
}) {
  const { families, methodology } = buildGovernmentValuesView(summary)

  return <details className="rule-provenance" onToggle={onOpen && ((event) => {
    if (event.currentTarget.open && event.target === event.currentTarget) onOpen()
  })}>
    <summary>Government values used</summary>
    {families.map(({ label, asOfAvailable, versions, projectedValues }) => <section key={label}>
      <h3>{label}</h3>
      {!asOfAvailable && <p>Not available</p>}
      {versions.map((version) => <div className="rule-provenance__version" key={version.effectiveFrom}>
        <p><a href={version.sourceUrl} target="_blank" rel="noopener noreferrer">Source</a>{' '}{version.sourceName}</p>
        <p>{version.effectiveDates}</p>
        <p>{version.sourceChecked}</p>
        <p>{version.usedMonths}</p>
        {version.isAsOf
          ? <VersionValues values={version.values} />
          : <details><summary>Show values</summary><VersionValues values={version.values} /></details>}
      </div>)}
      {projectedValues.length > 0 && <ul>{projectedValues.map((line, index) => <li key={index}>{line}</li>)}</ul>}
    </section>)}
    {methodology && <p>{methodology}</p>}
  </details>
}
