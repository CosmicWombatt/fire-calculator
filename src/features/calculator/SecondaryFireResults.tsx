import type { FireResult } from '../../engine'
import {
  buildSecondaryFireResultView,
  formatResultMoney,
} from './fireResultView'

export function SecondaryFireResults({ result }: { result: FireResult }) {
  const view = buildSecondaryFireResultView(result)
  if (view === null) return null

  return (
    <div className="secondary-results">
      <section className="capital-summary" aria-labelledby="capital-summary-heading">
        <h3 id="capital-summary-heading">Required at FIRE</h3>
        <dl className="capital-breakdown">
          {view.rows.map(({ label, value }) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{formatResultMoney(value)}</dd>
            </div>
          ))}
          <div className="capital-breakdown__total">
            <dt>Total required at FIRE</dt>
            <dd>{formatResultMoney(view.totalRequiredAtFire)}</dd>
          </div>
        </dl>
        {view.emergencyFund !== null && (
          <div className="emergency-fund-result">
            <span>Emergency fund</span>
            <strong>{formatResultMoney(view.emergencyFund)}</strong>
            <p>Held separately as a ring-fenced cash reserve and not included in the accessible capital total.</p>
          </div>
        )}
      </section>

      {view.superFundingSurplus !== null && (
        <section className="super-position" aria-labelledby="super-position-heading">
          <h3 id="super-position-heading">Super position</h3>
          <dl>
            <div>
              <dt>Super funding surplus</dt>
              <dd>{formatResultMoney(view.superFundingSurplus)}</dd>
            </div>
          </dl>
          <p>May indicate scope to reduce future super contributions. This surplus does not reduce the capital required at FIRE.</p>
        </section>
      )}
    </div>
  )
}
