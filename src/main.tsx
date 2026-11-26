import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { ErrorBoundary } from './ErrorBoundary.tsx'

window.addEventListener('error', (event) => event.preventDefault())
window.addEventListener('unhandledrejection', (event) => event.preventDefault())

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
