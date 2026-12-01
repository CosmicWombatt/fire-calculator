interface Release {
  date: string
  tag: string
  version: string
  sentences: readonly string[]
}

function tagSequence(tag: string): number {
  const suffix = /^release-\d{4}-\d{2}-\d{2}-(\d+)$/.exec(tag)
  return suffix === null ? 1 : Number(suffix[1])
}

export function listChanges(releases: readonly Release[]) {
  // Same-day releases are tagged release-YYYY-MM-DD, then -2, -3 (UI_DESIGN §23), so the tag breaks ties.
  const newestFirst = releases.toSorted((a, b) => b.date.localeCompare(a.date) || tagSequence(b.tag) - tagSequence(a.tag))
  return newestFirst.map((release, index) => {
    const older = newestFirst[index + 1]
    return { ...release, resultsChanged: older !== undefined && release.version !== older.version }
  })
}

export const changes = listChanges([
  {
    date: '2026-12-01',
    tag: 'release-2026-12-01-5',
    version: '2026.12.1',
    sentences: [
      'The example investment return is now 8.0% a year, based on 30 years of share index returns, and plans run to age 92 by default. Example results in both calculators change.',
      'Added a Max super choice for extra super contributions.',
      "Sequence risk now shows when a stress test first runs short and how much spending isn't covered, counting only money that can be reached at the time.",
    ],
  },
  {
    date: '2026-12-01',
    tag: 'release-2026-12-01-4',
    version: '2026.12.0',
    sentences: ['Shorter wording in the FIRE Planner capital summary.'],
  },
  {
    date: '2026-12-01',
    tag: 'release-2026-12-01-3',
    version: '2026.12.0',
    sentences: [
      'Clearer layout and wording in both calculators: FIRE Planner results come first, and each Sequence risk scenario shows its returns.',
      'Interest rates show two decimal places, and the Privacy page is shorter.',
    ],
  },
  {
    date: '2026-12-01',
    tag: 'release-2026-12-01',
    version: '2026.12.0',
    sentences: ['First public release.'],
  },
])
