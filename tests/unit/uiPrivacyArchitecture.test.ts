import { readFileSync, readdirSync } from 'node:fs'
import { relative, resolve } from 'node:path'

import { expect, it } from 'vitest'

const SRC = resolve(import.meta.dirname, '../../src')
const ENGINE_ENTRIES = new Set(['engine.ts', 'model', 'tax', 'super', 'pension', 'rules', 'types'])

const forbiddenApis = [
  /\bconsole\./,
  /\bURLSearchParams\b/,
  /\blocation\.(search|hash|href\s*=)/,
  /\breplaceState\s*\(/,
  /\bdocument\.title/,
  /\bsessionStorage\b/,
  /\bindexedDB\b/,
  /\bdocument\.cookie/,
  /\bfetch\s*\(/,
  /\bXMLHttpRequest\b/,
  /\bWebSocket\b/,
  /\bEventSource\b/,
  /\bsendBeacon\b/,
]

function uiSourceFiles(directory = SRC): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    if (directory === SRC && ENGINE_ENTRIES.has(entry.name)) return []
    const path = resolve(directory, entry.name)
    if (entry.isDirectory()) return uiSourceFiles(path)
    return /\.tsx?$/.test(entry.name) ? [path] : []
  })
}

it('scans UI entry points and detects URL-state access in a fixture', () => {
  const files = uiSourceFiles()
  expect(files.length).toBeGreaterThan(0)
  expect(files).toContain(resolve(SRC, 'App.tsx'))
  expect(files).toContain(resolve(SRC, 'main.tsx'))
  expect(forbiddenApis.some((pattern) => pattern.test('new URLSearchParams(location.search)'))).toBe(true)
})

it('restricts UI use of logging, URL state, page title, storage and network APIs', () => {
  const violations = uiSourceFiles().flatMap((path) => {
    const source = readFileSync(path, 'utf8')
    const patterns = [...forbiddenApis]
    if (path !== resolve(SRC, 'App.tsx')) patterns.push(/\bpushState\b/)
    if (path !== resolve(SRC, 'features/savedDraftStorage.ts')) patterns.push(/\blocalStorage\b/)
    return patterns.filter((pattern) => pattern.test(source))
      .map((pattern) => `${relative(SRC, path)} matches ${pattern}`)
  })

  expect(violations).toEqual([])
})
