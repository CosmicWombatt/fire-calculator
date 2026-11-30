export function formatPercentage(value: number): string {
  return new Intl.NumberFormat('en-AU', { style: 'percent', maximumFractionDigits: 2 }).format(value)
}
