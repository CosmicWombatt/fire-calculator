export function focusAfterRender(id = 'main-content') {
  requestAnimationFrame(() => document.getElementById(id)?.focus())
}
