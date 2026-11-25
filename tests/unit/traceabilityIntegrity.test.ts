import { existsSync, readFileSync } from 'node:fs'
import {
  createSourceFile,
  forEachChild,
  isCallExpression,
  isIdentifier,
  isNoSubstitutionTemplateLiteral,
  isStringLiteral,
  ScriptTarget,
  type Node,
} from 'typescript'
import { expect, it } from 'vitest'

const repoRoot = new URL('../../', import.meta.url)

function readRepoFile(path: string): string {
  return readFileSync(new URL(path, repoRoot), 'utf8')
}

function section(markdown: string, heading: string): string {
  const lines = markdown.split(/\r?\n/)
  const start = lines.findIndex((line) => line.startsWith(heading))
  if (start === -1) throw new Error(`Missing section ${heading}`)
  const end = lines.findIndex((line, index) => index > start && line.startsWith('## '))
  return lines.slice(start + 1, end === -1 ? undefined : end).join('\n')
}

function rows(markdown: string) {
  return markdown.split('\n')
    .filter((line) => line.startsWith('|') && !/^\|\s*(?:Id\s*\||[-:])/.test(line))
    .map((line) => {
      const cells = line.split('|').slice(1, -1).map((cell) => cell.trim())
      if (cells.length !== 5 || !line.endsWith('|')) {
        throw new Error(`Expected five table cells in ${line}`)
      }
      const [id, , status, tests] = cells
      return { id, status, refs: tests ? tests.split('<br>') : [] }
    })
}

function testTitles(path: string, source: string): Set<string> {
  const titles = new Set<string>()
  const file = createSourceFile(path, source, ScriptTarget.Latest)
  function visit(node: Node) {
    if (isCallExpression(node) && isIdentifier(node.expression)
      && ['it', 'test'].includes(node.expression.text)) {
      const title = node.arguments[0]
      if (title && (isStringLiteral(title) || isNoSubstitutionTemplateLiteral(title))) {
        titles.add(title.text)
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

it('maps every MODEL §22 and §29 item with valid statuses and existing test references', () => {
  const model = readRepoFile('docs/MODEL.md')
  const traceability = readRepoFile('tests/golden/TRACEABILITY.md')
  const invariants = rows(section(traceability, '## MODEL §22 core invariants'))
  const workingV1 = rows(section(traceability, '## MODEL §29 definition of a working v1 engine'))
  const [definition, hardening] = section(model, '## 29.').split('Additional v1 hardening conditions:')
  expect(hardening?.match(/^- /gm)).toHaveLength(9)
  expect(invariants.map(({ id }) => id).sort()).toEqual(specIds(section(model, '## 22.'), '22').sort())
  expect(workingV1.map(({ id }) => id).sort()).toEqual([
    ...specIds(definition, '29'),
    ...Array.from({ length: 9 }, (_, index) => `29.H${index + 1}`),
  ].sort())
  expect(referenceErrors([...invariants, ...workingV1], (path) => {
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
