import { readFileSync, readdirSync } from 'node:fs'
import { relative, resolve, sep } from 'node:path'

import { expect, it } from 'vitest'

const SRC = resolve(import.meta.dirname, '../../src')
const ROUTES = resolve(SRC, 'routes.ts')
const ENGINE_ENTRIES = new Set(['engine.ts', 'model', 'tax', 'super', 'pension', 'rules', 'types'])
const WORKERS = new Set([
  'features/calculator/fireCalculation.worker.ts',
  'features/debt-recycling/debtRecyclingCalculation.worker.ts',
].map((path) => resolve(SRC, path)))
const analyticsImport = /\b(?:from\s*|import\s*(?:\(\s*)?|require\s*\(\s*)['"][^'"\r\n]*analytics[^'"\r\n]*['"]/
const fetchCall = /\bfetch\s*\(/

const forbiddenApis = [
  /\bconsole\./,
  /\bURLSearchParams\b/,
  /\blocation\.(search|hash|href)\b/,
  /\bsessionStorage\b/,
  /\bindexedDB\b/,
  /\bdocument\.cookie/,
  /\bXMLHttpRequest\b/,
  /\bWebSocket\b/,
  /\bEventSource\b/,
  /\bsendBeacon\b/,
]

const routeApis = [/\bdocument\.title\b/, /\breplaceState\b/, /\bpushState\b/]

function sourceFiles(directory = SRC): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = resolve(directory, entry.name)
    if (entry.isDirectory()) return sourceFiles(path)
    return [path]
  })
}

function isEngineFile(path: string): boolean {
  return ENGINE_ENTRIES.has(relative(SRC, path).split(sep)[0])
}

function uiSourceFiles(): string[] {
  return sourceFiles().filter((path) => /\.tsx?$/.test(path) && !isEngineFile(path))
}

it('scans UI entry points and detects URL-state access in a fixture', () => {
  const files = uiSourceFiles()
  expect(files.length).toBeGreaterThan(0)
  expect(files).toContain(resolve(SRC, 'App.tsx'))
  expect(files).toContain(resolve(SRC, 'main.tsx'))
  expect(forbiddenApis.some((pattern) => pattern.test('new URLSearchParams(location.search)'))).toBe(true)
})

it('restricts UI use of logging, URL state, storage and network APIs', () => {
  const violations = uiSourceFiles().flatMap((path) => {
    const source = readFileSync(path, 'utf8')
    const patterns = [...forbiddenApis]
    if (path !== resolve(SRC, 'features/savedDraftStorage.ts')) patterns.push(/\blocalStorage\b/)
    return patterns.filter((pattern) => pattern.test(source))
      .map((pattern) => `${relative(SRC, path)} matches ${pattern}`)
  })

  expect(violations).toEqual([])
})

it('restricts page title and history writes to the route module', () => {
  const violations = sourceFiles().filter((path) => /\.tsx?$/.test(path) && path !== ROUTES)
    .flatMap((path) => {
      const source = readFileSync(path, 'utf8')
      return routeApis.filter((pattern) => pattern.test(source))
        .map((pattern) => `${relative(SRC, path)} matches ${pattern}`)
    })
  expect(violations).toEqual([])
})

it('sets the title once from the selected route in the route table', () => {
  const source = readFileSync(ROUTES, 'utf8')
  expect(source.match(/\bdocument\.title\s*=(?!=)/g)).toHaveLength(1)
  expect(source).toMatch(/\bconst (\w+) = routes\[view\][\s\S]*?\bdocument\.title = \1\.title\b/)
})

it('restricts fetch calls and the analytics storage key to their designated files', () => {
  const violations = sourceFiles().flatMap((path) => {
    const source = readFileSync(path, 'utf8')
    const file = relative(SRC, path)
    const violations: string[] = []
    if (path !== resolve(SRC, 'analytics/transport.ts') && fetchCall.test(source)) {
      violations.push(`${file} calls fetch`)
    }
    if (path !== resolve(SRC, 'analytics/consent.ts') && source.includes('fire-calculator:analytics')) {
      violations.push(`${file} contains the analytics storage key`)
    }
    return violations
  })

  expect(violations).toEqual([])
})

it('detects an analytics import in a fixture', () => {
  expect(analyticsImport.test("import { analytics } from '../../analytics'")).toBe(true)
})

it('keeps analytics imports out of the engine and calculation workers', () => {
  const files = sourceFiles().filter((path) => isEngineFile(path) || WORKERS.has(path))
  for (const worker of WORKERS) expect(files).toContain(worker)

  const violations = files
    .filter((path) => analyticsImport.test(readFileSync(path, 'utf8')))
    .map((path) => relative(SRC, path))
  expect(violations).toEqual([])
})
