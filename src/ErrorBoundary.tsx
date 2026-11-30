import './App.css'
import { Component, createRef, type ReactNode } from 'react'
import { analytics } from './analytics'
import { pageFromPath } from './analytics/events'
import { CALCULATOR_STORAGE_KEY } from './features/calculator/calculatorPersistence'
import { DEBT_RECYCLING_STORAGE_KEY } from './features/debt-recycling/debtRecyclingPersistence'
import { REPORT_PROBLEM_URL } from './features/reportProblem'
import { removeSaved } from './features/savedDraftStorage'

// UI_DESIGN §23: Render errors replace the page with fixed recovery text.
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean; clearFailed: boolean }> {
  state = { failed: false, clearFailed: false }
  private readonly heading = createRef<HTMLHeadingElement>()

  static getDerivedStateFromError() {
    return { failed: true, clearFailed: false }
  }

  componentDidCatch(): void {
    analytics.holdError('render_failed', pageFromPath(window.location.pathname))
    this.heading.current?.focus()
  }

  private clearSavedData = (): void => {
    if (!window.confirm('Clear saved data? This deletes the FIRE Planner and Debt Recycling scenarios saved on this device. Your usage counts choice is kept.')) return

    const fireRemoved = removeSaved(CALCULATOR_STORAGE_KEY)
    const debtRecyclingRemoved = removeSaved(DEBT_RECYCLING_STORAGE_KEY)
    if (fireRemoved && debtRecyclingRemoved) {
      window.location.reload()
    } else {
      this.setState({ clearFailed: true })
    }
  }

  render(): ReactNode {
    if (!this.state.failed) return this.props.children
    return <main className="about-page" id="main-content" tabIndex={-1}>
      <div className="crash-screen" role="alert">
        <p className="eyebrow">Ocker Calcs</p>
        <h1 ref={this.heading} tabIndex={-1}>Something went wrong</h1>
        <p>This page couldn't be shown. Reload the page to try again.</p>
        <p>If it happens again, saved figures on this device may be causing it. Clearing saved data deletes the scenarios saved by both calculators, and they open with the example figures.</p>
        <div className="crash-screen__actions">
          <button className="primary-action" type="button" onClick={() => window.location.reload()}>Reload page</button>
          <button className="text-action" type="button" onClick={this.clearSavedData}>Clear saved data</button>
        </div>
        {this.state.clearFailed && <p className="crash-screen__failure">Saved data couldn't be deleted from this device. You can clear this site's data in your browser's settings.</p>}
        <p>Error code: render-failed</p>
        <a href={REPORT_PROBLEM_URL}>Report a problem</a>
      </div>
    </main>
  }
}
