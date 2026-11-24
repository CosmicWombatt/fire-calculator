#!/usr/bin/env node
// Checks that every section reference (for example "MODEL §14.2",
// "UI_DESIGN.md section 23", or a bare "§7.4" inside a spec) points at a
// numbered heading that exists. Section numbers are cited by code, tests and
// tests/golden/TRACEABILITY.md, so they must never move (ROADMAP D6).
//
// Usage: node scripts/check-spec-refs.mjs
// A bare "§N" resolves to the spec named earlier on the same line, otherwise
// to the file it appears in (if that file is a spec), otherwise to any spec.

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, basename } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const SPECS = ['MODEL', 'DEBT_RECYCLING', 'UI_DESIGN', 'STYLE'];
const SCAN_DIRS = ['docs', 'src', 'tests'];
const SCAN_FILES = ['AGENTS.md', 'CLAUDE.md', 'README.md'];
const SCAN_EXT = /\.(md|ts|tsx|mjs|js)$/;

const ID = String.raw`\d+[A-Z]*(?:\.\d+[A-Z]*)*`;
const HEADING = new RegExp(String.raw`^#{2,4} (${ID})\.?\s`);

const headings = Object.fromEntries(
  SPECS.map((spec) => {
    const ids = new Set();
    for (const line of readFileSync(join(root, 'docs', `${spec}.md`), 'utf8').split('\n')) {
      const m = HEADING.exec(line);
      if (m) ids.add(m[1]);
    }
    return [spec, ids];
  }),
);

const TOKEN = new RegExp(
  [
    String.raw`\b(?<file>${SPECS.join('|')})(?:\.md)?\b` +
      String.raw`(?:\`?\s+(?<word>sections?)\s+(?<list>${ID}(?:(?:\s*,\s*|\s+and\s+|\s+or\s+)${ID})*))?`,
    String.raw`§\s?(?<ref>${ID})(?:\s?[–-]\s?(?<to>${ID}))?`,
  ].join('|'),
  'g',
);

function walk(dir, out) {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name.startsWith('.')) continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, out);
    else if (SCAN_EXT.test(name)) out.push(path);
  }
  return out;
}

const files = [
  ...SCAN_DIRS.flatMap((d) => walk(join(root, d), [])),
  ...SCAN_FILES.map((f) => join(root, f)),
];

const failures = [];
let checked = 0;

function check(path, lineNo, target, id) {
  checked += 1;
  const ok = target ? headings[target].has(id) : SPECS.some((s) => headings[s].has(id));
  if (!ok) failures.push(`${relative(root, path)}:${lineNo}: §${id} not found in ${target ?? 'any spec'}`);
}

for (const path of files) {
  const own = basename(path, '.md');
  const home = path.startsWith(join(root, 'docs')) && SPECS.includes(own) ? own : null;
  readFileSync(path, 'utf8')
    .split('\n')
    .forEach((line, i) => {
      let current = home;
      for (const m of line.matchAll(TOKEN)) {
        const g = m.groups;
        if (g.file) {
          current = g.file;
          if (g.list) for (const id of g.list.split(/\s*,\s*|\s+and\s+|\s+or\s+/)) check(path, i + 1, current, id);
        } else {
          check(path, i + 1, current, g.ref);
          if (g.to) check(path, i + 1, current, g.to);
        }
      }
    });
}

for (const f of failures) console.log(f);
console.log(`${checked} section references checked, ${failures.length} unresolved.`);
process.exit(failures.length ? 1 : 0);
