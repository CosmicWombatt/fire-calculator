import { existsSync, readFileSync } from 'node:fs'
import {
  createSourceFile,
  forEachChild,
  isCallExpression,
  isIdentifier,
  isNoSubstitutionTemplateLiteral,
  isPropertyAccessExpression,
  isStringLiteral,
  isTemplateExpression,
  ScriptTarget,
  type Node,
} from 'typescript'
import { expect, it } from 'vitest'

const repoRoot = new URL('../../', import.meta.url)

function readRepoFile(path: string): string {
  return readFileSync(new URL(path, repoRoot), 'utf8')
}

function section(markdown: string, heading: string, nextHeading = '## '): string {
  const lines = markdown.split(/\r?\n/)
  const start = lines.findIndex((line) => line.startsWith(heading))
  if (start === -1) throw new Error(`Missing section ${heading}`)
  const end = lines.findIndex((line, index) => index > start && line.startsWith(nextHeading))
  return lines.slice(start + 1, end === -1 ? undefined : end).join('\n')
}

function rows(markdown: string, hasDerivation = false) {
  return markdown.split('\n')
    .filter((line) => line.startsWith('|') && !/^\|\s*(?:Id\s*\||[-:])/.test(line))
    .map((line) => {
      const cells = line.split('|').slice(1, -1).map((cell) => cell.trim())
      const expectedCells = hasDerivation ? 6 : 5
      if (cells.length !== expectedCells || !line.endsWith('|')) {
        throw new Error(`Expected ${expectedCells} table cells in ${line}`)
      }
      const [id, , status, tests, derivation] = cells
      return { id, status, refs: tests ? tests.split('<br>') : [], derivation: hasDerivation ? derivation : '' }
    })
}

function testTitles(path: string, source: string): Set<string> {
  const titles = new Set<string>()
  const file = createSourceFile(path, source, ScriptTarget.Latest)
  function visit(node: Node) {
    if (isCallExpression(node)) {
      const callee = node.expression
      const factory = isCallExpression(callee) ? callee.expression : undefined
      const test = factory && isPropertyAccessExpression(factory) && factory.name.text === 'each'
        ? factory.expression
        : callee
      const title = node.arguments[0]
      if (isIdentifier(test) && ['it', 'test'].includes(test.text) && title) {
        if (isStringLiteral(title) || isNoSubstitutionTemplateLiteral(title)) titles.add(title.text)
        // Match generated titles to the exact declaration without evaluating test fixtures.
        else if (isTemplateExpression(title)) titles.add(title.getText(file).slice(1, -1))
      }
    }
    forEachChild(node, visit)
  }
  visit(file)
  return titles
}

function referenceErrors(
  tableRows: ReturnType<typeof rows>,
  readSource: (path: string) => string | undefined,
): string[] {
  const errors: string[] = []
  const titlesByFile = new Map<string, Set<string> | undefined>()
  for (const { id, status, refs } of tableRows) {
    if (!['Covered', 'Partial', 'Gap'].includes(status)) errors.push(`${id}: invalid status ${status}`)
    if (status !== 'Gap' && refs.length === 0) errors.push(`${id}: missing test reference`)
    for (const ref of refs) {
      const match = /^`(tests\/[^\x60]+)` › `([^\x60]+)`$/.exec(ref)
      if (!match) {
        errors.push(`${id}: invalid test reference ${ref}`)
        continue
      }
      const [, path, title] = match
      if (!titlesByFile.has(path)) {
        const source = readSource(path)
        titlesByFile.set(path, source === undefined ? undefined : testTitles(path, source))
      }
      const titles = titlesByFile.get(path)
      if (!titles) errors.push(`${id}: missing test file ${path}`)
      else if (!titles.has(title)) errors.push(`${id}: missing test title "${title}" in ${path}`)
    }
  }
  return errors
}

function specIds(specSection: string, prefix: string): string[] {
  return Array.from(specSection.matchAll(/^(\d+[A-Z]?)\. /gm), ([, id]) => `${prefix}.${id}`)
}

function bulletIds(specSection: string, prefix: string): string[] {
  return Array.from(specSection.matchAll(/^- /gm), (_, index) => `${prefix}${index + 1}`)
}

it('maps every MODEL §22, §29, §23.1–23.3 and DEBT_RECYCLING §26 item with valid statuses and existing test references', () => {
  const model = readRepoFile('docs/MODEL.md')
  const debtRecycling = readRepoFile('docs/DEBT_RECYCLING.md')
  const traceability = readRepoFile('tests/golden/TRACEABILITY.md')
  const invariants = rows(section(traceability, '## MODEL §22 core invariants'))
  const workingV1 = rows(section(traceability, '## MODEL §29 definition of a working v1 engine'))
  const unitTests = rows(section(traceability, '## MODEL §23.1 unit tests'))
  const boundaryTests = rows(section(traceability, '## MODEL §23.2 boundary tests'))
  const goldens = rows(section(traceability, '## MODEL §23.3 golden scenarios'), true)
  const debtTests = rows(section(traceability, '## DEBT_RECYCLING §26 acceptance and invariant tests'))
  const sequenceHeading = '#### Sequence of returns'
  const [definition, hardening] = section(model, '## 29.').split('Additional v1 hardening conditions:')
  expect(hardening?.match(/^- /gm)).toHaveLength(9)
  expect(invariants.map(({ id }) => id).sort()).toEqual(specIds(section(model, '## 22.'), '22').sort())
  expect(workingV1.map(({ id }) => id).sort()).toEqual([
    ...specIds(definition, '29'),
    ...Array.from({ length: 9 }, (_, index) => `29.H${index + 1}`),
  ].sort())
  expect(unitTests.map(({ id }) => id).sort()).toEqual([
    ...bulletIds(section(model, '### 23.1', sequenceHeading), '23.1.'),
    ...bulletIds(section(model, sequenceHeading, '### 23.2'), '23.1.S'),
  ].sort())
  expect(boundaryTests.map(({ id }) => id).sort()).toEqual([
    ...bulletIds(section(model, '### 23.2', 'Each government threshold'), '23.2.'),
    ...Array.from({ length: 6 }, (_, index) => `23.2.T${index + 1}`),
    '23.2.F',
  ].sort())
  const goldenHardeningHeading = 'Additional hardening scenarios must include:'
  expect(goldens.map(({ id }) => id).sort()).toEqual([
    ...specIds(section(model, '### 23.3', goldenHardeningHeading), '23.3'),
    ...bulletIds(section(model, goldenHardeningHeading, '### 23.4'), '23.3.H'),
  ].sort())
  const debtHeadings = section(debtRecycling, '## 26.').matchAll(/^### (26\.\d+[A-Z]*) /gm)
  expect(debtTests.map(({ id }) => id).sort()).toEqual(Array.from(debtHeadings, ([, id]) => id).sort())
  const derivations = ['hand calculation', 'formula case', 'published example', 'reference', 'relational', 'not recorded']
  for (const { id, status, derivation } of goldens) {
    if (status === 'Gap' && derivation === '') continue
    expect(derivations, `${id}: invalid derivation`).toContain(derivation)
  }
  expect(referenceErrors([...invariants, ...workingV1, ...unitTests, ...boundaryTests, ...goldens, ...debtTests], (path) => {
    const file = new URL(path, repoRoot)
    return existsSync(file) ? readFileSync(file, 'utf8') : undefined
  })).toEqual([])
})

it('reports a missing referenced title even when the text occurs outside a test call', () => {
  const table = '| 22.1 | finite balances | Covered | `tests/unit/example.test.ts` › `missing title` | |'
  const source = '// it("missing title", () => {})\nit("missing title suffix", () => {})'
  expect(referenceErrors(rows(table), () => source)).toEqual([
    '22.1: missing test title "missing title" in tests/unit/example.test.ts',
  ])
})
