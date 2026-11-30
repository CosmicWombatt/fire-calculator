export function formatDate(value: string, includeDay = true, monthStyle: 'short' | 'long' = 'short'): string {
  const [year, month, day] = value.split('-').map(Number)
  const formatted = new Intl.DateTimeFormat('en-AU', {
    day: includeDay ? 'numeric' : undefined, month: monthStyle, year: 'numeric', timeZone: 'UTC',
  }).format(new Date(Date.UTC(year!, month! - 1, day!)))
  return includeDay ? formatted : formatted.replace(/^Sept /, 'Sep ')
}
