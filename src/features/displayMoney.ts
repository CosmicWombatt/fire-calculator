const money = new Intl.NumberFormat('en-AU', {
  style: 'currency',
  currency: 'AUD',
  maximumFractionDigits: 0,
})

const cents = new Intl.NumberFormat('en-AU', {
  style: 'currency',
  currency: 'AUD',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

export function formatCents(value: number): string {
  return cents.format(value === 0 ? 0 : value)
}

function roundAmount(value: number, step: number): number {
  const rounded = Math.sign(value) * Math.round(Math.abs(value) / step) * step
  return rounded === 0 ? 0 : rounded
}

export function roundHeadlineAmount(value: number): number {
  if (value === 0) return 0
  if (!Number.isFinite(value)) return value
  const step = Math.max(1, 10 ** (Math.floor(Math.log10(Math.abs(value))) - 2))
  return roundAmount(value, step)
}

export function roundDetailAmount(value: number): number {
  return Number.isFinite(value) ? roundAmount(value, 100) : value
}

export function formatMoney(value: number): string {
  return money.format(value === 0 ? 0 : value)
}

export function formatWholeDollars(value: number): string {
  const rounded = roundAmount(value, 1)
  return rounded < 0 ? `−${formatMoney(Math.abs(rounded))}` : formatMoney(rounded)
}

export function formatHeadlineMoney(value: number): string {
  return formatMoney(roundHeadlineAmount(value))
}

export function formatDetailMoney(value: number): string {
  return formatMoney(roundDetailAmount(value))
}

export function formatSignedMoney(value: number): string {
  if (value === 0 || !Number.isFinite(value)) return formatMoney(value)
  return `${value > 0 ? '+' : '−'}${formatMoney(Math.abs(value))}`
}

export function formatSignedDetailMoney(value: number): string {
  return formatSignedMoney(roundDetailAmount(value))
}
