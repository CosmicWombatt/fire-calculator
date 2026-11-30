import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, it, vi } from 'vitest'

import { analytics } from '../../src/analytics'
import { ErrorBoundary } from '../../src/ErrorBoundary'

vi.mock('../../src/analytics', () => ({ analytics: { holdError: vi.fn() } }))

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('holds only the render failure code and renders the fixed fallback silently', () => {
  const spies = Object.getOwnPropertyNames(console).flatMap((key) => {
    const method = key as keyof Console
    return typeof console[method] === 'function' ? [vi.spyOn(console, method)] : []
  })
  // The real crash path is covered by tests/e2e/errorBoundary.spec.ts; Vitest runs in Node with no DOM.
  vi.stubGlobal('window', { location: { pathname: '/debt-recycling' } })
  const boundary = new ErrorBoundary({ children: null })
  boundary.state = ErrorBoundary.getDerivedStateFromError()
  boundary.componentDidCatch()

  const html = renderToStaticMarkup(boundary.render()).replaceAll('&#x27;', "'")
  expect(html).toContain('<div class="crash-screen" role="alert">')
  expect(html).toContain('<h1 tabindex="-1">Something went wrong</h1>')
  expect(html).toContain("<p>This page couldn't be shown. Reload the page to try again.</p>")
  expect(html).toContain('<p>Error code: render-failed</p>')
  expect(analytics.holdError).toHaveBeenCalledExactlyOnceWith('render_failed', 'debt_recycling')
  for (const spy of spies) expect(spy).not.toHaveBeenCalled()
})
