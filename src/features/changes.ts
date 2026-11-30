interface Release {
  date: string
  tag: string
  version: string
  sentences: readonly string[]
}

export function listChanges(releases: readonly Release[]) {
  const newestFirst = releases.toSorted((a, b) => b.date.localeCompare(a.date))
  return newestFirst.map((release, index) => {
    const older = newestFirst[index + 1]
    return { ...release, resultsChanged: older !== undefined && release.version !== older.version }
  })
}

export const changes = listChanges([
  {
    date: '2026-12-01',
    tag: 'release-2026-12-01',
    version: '2026.12.0',
    sentences: ['First public release.'],
  },
])
