import { Component, type ReactNode } from 'react'
import { analytics } from './analytics'
import { pageFromPath } from './analytics/events'

// UI_DESIGN §23 Security posture (D22): a render error replaces the page with a fixed
// message. Error details can contain input values, so they are never shown or logged.
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true }
  }

  componentDidCatch(): void {
    analytics.holdError('render_failed', pageFromPath(window.location.pathname))
  }

  render(): ReactNode {
    if (!this.state.failed) return this.props.children
    return <main className="about-page" id="main-content" tabIndex={-1}>
      <p role="alert">Something went wrong. Reload the page to try again.</p>
    </main>
  }
}
