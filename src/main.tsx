import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { ErrorBoundary } from './ErrorBoundary.tsx'
import { installFlushOnHide } from './analytics'

window.addEventListener('error', (event) => event.preventDefault())
window.addEventListener('unhandledrejection', (event) => event.preventDefault())

installFlushOnHide()

createRoot(document.getElementById('root')!, {
  onUncaughtError: () => {},
  onCaughtError: () => {},
  onRecoverableError: () => {},
}).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
)
