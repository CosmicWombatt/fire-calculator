import type { Page } from '@playwright/test'

export function blockStorage(page: Page) {
  return page.addInitScript(() => {
    const throwStorageError = () => {
      throw new DOMException('Storage is unavailable', 'SecurityError')
    }
    for (const method of ['getItem', 'setItem', 'removeItem', 'key', 'clear'] as const) {
      Storage.prototype[method] = throwStorageError
    }
    Object.defineProperty(window, 'localStorage', { get: throwStorageError })
  })
}
