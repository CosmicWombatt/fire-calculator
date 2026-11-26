export function readSaved(key: string): { ok: true; value: string | null } | { ok: false } {
  try {
    const storage = globalThis.localStorage
    if (storage === undefined) return { ok: false }
    return { ok: true, value: storage.getItem(key) }
  } catch {
    return { ok: false }
  }
}

export function writeSaved(key: string, value: string): boolean {
  try {
    const storage = globalThis.localStorage
    if (storage === undefined) return false
    storage.setItem(key, value)
    return true
  } catch {
    return false
  }
}

export function removeSaved(key: string): boolean {
  try {
    const storage = globalThis.localStorage
    if (storage === undefined) return false
    storage.removeItem(key)
    return true
  } catch {
    return false
  }
}
