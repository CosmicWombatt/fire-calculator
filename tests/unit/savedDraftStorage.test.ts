import { afterEach, describe, expect, it, vi } from 'vitest'
import { readSaved, removeSaved, writeSaved } from '../../src/features/savedDraftStorage'

const key = 'test-draft'

afterEach(() => vi.unstubAllGlobals())

describe('saved draft storage', () => {
  it('reports unavailable storage when the global is missing', () => {
    vi.stubGlobal('localStorage', undefined)
    expect(readSaved(key)).toStrictEqual({ ok: false })
    expect(writeSaved(key, 'draft')).toBe(false)
    expect(removeSaved(key)).toBe(false)
  })

  it('guards access to the localStorage global', () => {
    vi.stubGlobal('localStorage', undefined)
    Object.defineProperty(globalThis, 'localStorage', {
      get() { throw new DOMException('blocked', 'SecurityError') },
      configurable: true,
    })
    expect(readSaved(key)).toStrictEqual({ ok: false })
    expect(writeSaved(key, 'draft')).toBe(false)
    expect(removeSaved(key)).toBe(false)
  })

  it('guards getItem', () => {
    vi.stubGlobal('localStorage', {
      getItem() { throw new DOMException('blocked', 'SecurityError') },
    })
    expect(readSaved(key)).toStrictEqual({ ok: false })
  })

  it('guards setItem', () => {
    vi.stubGlobal('localStorage', {
      setItem() { throw new DOMException('full', 'QuotaExceededError') },
    })
    expect(writeSaved(key, 'draft')).toBe(false)
  })

  it('guards removeItem', () => {
    vi.stubGlobal('localStorage', {
      removeItem() { throw new DOMException('blocked', 'SecurityError') },
    })
    expect(removeSaved(key)).toBe(false)
  })

  it('round-trips a saved value and reports a missing key', () => {
    const values = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (storageKey: string) => values.get(storageKey) ?? null,
      setItem: (storageKey: string, value: string) => values.set(storageKey, value),
      removeItem: (storageKey: string) => values.delete(storageKey),
    })
    expect(readSaved(key)).toStrictEqual({ ok: true, value: null })
    expect(writeSaved(key, 'draft')).toBe(true)
    expect(readSaved(key)).toStrictEqual({ ok: true, value: 'draft' })
    expect(removeSaved(key)).toBe(true)
    expect(readSaved(key)).toStrictEqual({ ok: true, value: null })
  })
})
