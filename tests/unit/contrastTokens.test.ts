import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const css = readFileSync(new URL('../../src/index.css', import.meta.url), 'utf8')
const root = css.match(/:root\s*\{([^}]*)\}/)?.[1]
if (!root) throw new Error('Expected a :root block in src/index.css')

const tokens = new Map(Array.from(
  root.matchAll(/(--[\w-]+)\s*:\s*#([\da-f]{6}|[\da-f]{3})\s*;/gi),
  ([, name, hex]) => [name, hex],
))

function luminance(token: string): number {
  const hex = tokens.get(token)
  if (!hex) throw new Error(`Missing hex colour token ${token} in :root`)

  const rgb = hex.length === 3 ? [...hex].map((digit) => digit.repeat(2)).join('') : hex
  const [red, green, blue] = [0, 2, 4].map((offset) => {
    const channel = Number.parseInt(rgb.slice(offset, offset + 2), 16) / 255
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue
}

function contrast(foreground: string, background: string): number {
  const colours = [luminance(foreground), luminance(background)]
  return (Math.max(...colours) + 0.05) / (Math.min(...colours) + 0.05)
}

describe('STYLE §28 token contrast', () => {
  for (const background of ['--surface', '--surface-subtle']) {
    it.each(['--text', '--text-muted', '--warning', '--danger', '--positive', '--brand-navy'])(
      `%s meets text contrast on ${background}`,
      (token) => expect(contrast(token, background)).toBeGreaterThanOrEqual(4.5),
    )
  }

  for (const background of ['--surface', '--brand-navy-soft']) {
    it.each(['--brand-navy', '--border-control', '--brand-orange-hover'])(
      `%s meets non-text contrast on ${background}`,
      (token) => expect(contrast(token, background)).toBeGreaterThanOrEqual(3),
    )
  }

  it.each([
    ['--border-control', '3.51'],
    ['--brand-orange-hover', '3.48'],
    ['--brand-navy', '15.98'],
  ])('%s has the expected contrast on white', (token, expected) => {
    expect(contrast(token, '--surface').toFixed(2)).toBe(expected)
  })
})
