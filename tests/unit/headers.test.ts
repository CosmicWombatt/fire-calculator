import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'

function read(path: string) {
  return readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')
}

test('Cloudflare Pages headers match UI_DESIGN §23', () => {
  const metaPolicy = read('index.html').match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)"/)?.[1]
  expect(metaPolicy).toBeDefined()

  const [path, ...lines] = read('public/_headers').split('\n')
  expect(path).toBe('/*')
  expect(lines.pop()).toBe('')
  const headers = lines.map((line) => {
    const match = line.match(/^ {2}([\w-]+): (\S.*)$/)
    expect(match, line).not.toBeNull()
    return match?.slice(1)
  })

  expect(headers).toEqual([
    ['Strict-Transport-Security', 'max-age=31536000; includeSubDomains'],
    ['Referrer-Policy', 'no-referrer'],
    ['X-Content-Type-Options', 'nosniff'],
    ['Permissions-Policy', 'accelerometer=(), autoplay=(), browsing-topics=(), camera=(), display-capture=(), encrypted-media=(), fullscreen=(), geolocation=(), gyroscope=(), hid=(), magnetometer=(), microphone=(), midi=(), payment=(), picture-in-picture=(), publickey-credentials-get=(), screen-wake-lock=(), serial=(), usb=(), xr-spatial-tracking=()'],
    ['Content-Security-Policy', `${metaPolicy}; frame-ancestors 'none'`],
  ])
})

test('robots.txt allows crawlers to visit every path', () => {
  expect(read('public/robots.txt')).toBe('User-agent: *\nAllow: /\n')
})
