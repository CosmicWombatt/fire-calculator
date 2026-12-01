import type {
  SequenceOfReturnsResult,
  SequenceOfReturnsScenarioResult,
} from '../../engine'
import { formatDetailMoney } from '../displayMoney'

const scenarioLabels: Record<SequenceOfReturnsScenarioResult['id'], string> = {
  expected: 'Expected returns',
  early_downturn: 'Early downturn (−10%, 0%)',
  market_crash: 'Market crash (−40%)',
  extended_downturn: 'Extended downturn (−13%, −17%, −20%)',
}

const scenarioOrder: SequenceOfReturnsScenarioResult['id'][] = [
  'expected',
  'early_downturn',
  'market_crash',
  'extended_downturn',
]

function orderedSequenceScenarios(
  scenarios: readonly SequenceOfReturnsScenarioResult[],
): SequenceOfReturnsScenarioResult[] | null {
  const byId = new Map<SequenceOfReturnsScenarioResult['id'], SequenceOfReturnsScenarioResult>()
  for (const scenario of scenarios) {
    if (!scenarioOrder.includes(scenario.id) || byId.has(scenario.id)) return null
    byId.set(scenario.id, scenario)
  }
  if (byId.size !== scenarioOrder.length) return null
  return scenarioOrder.map((id) => byId.get(id)!)
}

export function SequenceRisk({
  sequenceOfReturns,
  targetEndingBalanceReal,
}: {
  sequenceOfReturns: SequenceOfReturnsResult | null
  targetEndingBalanceReal: number
}) {
  if (sequenceOfReturns === null) return null
  const hasReserve = sequenceOfReturns.retirementCashReserveMonths > 0
  const scenarios = orderedSequenceScenarios(sequenceOfReturns.scenarios)

  return (
    <section className="sequence-risk" aria-labelledby="sequence-risk-heading">
      <header>
        <h3 id="sequence-risk-heading">Sequence risk</h3>
        <p>Stress-tests your retirement date against poor returns early in retirement. The returns in brackets apply from the first year of retirement; later returns bring the first 10 years back to your expected average. These are fixed scenarios, not forecasts or probabilities.</p>
      </header>

      {hasReserve && (
        <dl className="sequence-risk__reserve">
          <div>
            <dt>Retirement cash reserve</dt>
            <dd>{formatDetailMoney(sequenceOfReturns.openingRetirementCashReserveAtFireReal)}</dd>
          </div>
        </dl>
      )}

      {scenarios === null ? (
        <p className="result-mapping-warning" role="alert">Sequence risk results are incomplete. Recalculate or reload the calculator.</p>
      ) : <div className="sequence-risk__scenarios">
        {scenarios.map((scenario) => {
          const label = scenarioLabels[scenario.id]
          const status = scenarioStatus(scenario)
          return (
            <details className="sequence-risk__scenario" key={scenario.id}>
              <summary aria-label={`${label}: ${status}`}>
                <span>{label}</span>
                <strong>{status}</strong>
              </summary>
              <dl className="sequence-risk__diagnostics">
                {scenario.failureReason === 'unfunded_month' ? <>
                  {scenario.failureDate !== null && (
                    <Diagnostic label="First funding shortfall" value={formatMonth(scenario.failureDate)} />
                  )}
                  <Diagnostic
                    label="Spending not covered"
                    value={`${formatDetailMoney(scenario.unfundedSpendingReal)} over ${scenario.unfundedMonthCount} ${scenario.unfundedMonthCount === 1 ? 'month' : 'months'}`}
                  />
                </> : <>
                  <Diagnostic
                    label="Lowest assets available to spend"
                    value={`${formatDetailMoney(scenario.minimumAccessibleAssetsReal)} (${formatMonth(scenario.minimumAccessibleAssetsMonth)})`}
                  />
                  <Diagnostic label="Projected ending assets" value={formatDetailMoney(scenario.projectedEndingAssetsReal)} />
                  {scenario.failureReason === 'target_ending_balance' && (
                    <Diagnostic label="Target ending balance" value={formatDetailMoney(targetEndingBalanceReal)} />
                  )}
                </>}
                {hasReserve && <>
                  <Diagnostic label="Retirement cash used" value={formatDetailMoney(scenario.retirementCashUsedReal)} />
                  <Diagnostic label="Cash reserve exhausted" value={scenario.retirementCashExhausted ? 'Yes' : 'No'} />
                </>}
              </dl>
            </details>
          )
        })}
      </div>}
    </section>
  )
}

function Diagnostic({ label, value }: { label: string; value: string }) {
  return <div><dt>{label}</dt><dd>{value}</dd></div>
}

function scenarioStatus(scenario: SequenceOfReturnsScenarioResult): string {
  if (scenario.passed) return 'Pass'
  if (scenario.failureReason === 'target_ending_balance') return 'Below ending-balance target'
  const ages = scenario.failureAgeByPerson === null
    ? []
    : Object.values(scenario.failureAgeByPerson).filter(Number.isFinite)
  if (ages.length === 1) return `Runs short at age ${Math.floor(ages[0]!)}`
  if (scenario.failureDate !== null) return `Runs short ${formatMonth(scenario.failureDate)}`
  return 'Runs short'
}

function formatMonth(value: string): string {
  const [year, month] = value.split('-').map(Number)
  return new Intl.DateTimeFormat('en-AU', {
    month: 'short', year: 'numeric', timeZone: 'UTC',
  }).format(new Date(Date.UTC(year!, month! - 1, 1)))
}
