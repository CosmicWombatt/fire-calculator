import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'

const policy = "default-src 'self'; script-src 'self' https://static.cloudflareinsights.com; style-src 'self'; img-src 'self'; font-src 'self'; connect-src 'self' https://cloudflareinsights.com; worker-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'"
const beaconUrl = 'https://static.cloudflareinsights.com/beacon.min.js'

declare global {
  interface Window {
    cspViolations: Array<{ violatedDirective: string; blockedURI: string }>
  }
}

function readPolicyMeta(page: Page, html: string | null = null) {
  return page.evaluate((html) => {
    const doc = html === null ? document : new DOMParser().parseFromString(html, 'text/html')
    const metas = doc.querySelectorAll('meta[http-equiv="Content-Security-Policy"]')
    return {
      contents: Array.from(metas, (meta) => meta.getAttribute('content')),
      followsCharset: doc.head.children[0]?.matches('meta[charset]') && doc.head.children[1] === metas[0],
    }
  }, html)
}

test.beforeEach(async ({ page }) => {
  await page.route('https://static.cloudflareinsights.com/**', (route) => route.fulfill({
    status: 200,
    body: '',
    contentType: 'application/javascript',
    headers: { 'access-control-allow-origin': '*' },
  }))
  await page.route('https://cloudflareinsights.com/**', (route) => route.abort())
})

test('production HTML and live DOM put the exact CSP after the charset', async ({ page, request }) => {
  const response = await request.get('/')
  await expect(response).toBeOK()
  const expectedMeta = { contents: [policy], followsCharset: true }

  expect(await readPolicyMeta(page, await response.text())).toEqual(expectedMeta)

  await page.goto('/')
  expect(await readPolicyMeta(page)).toEqual(expectedMeta)
})

test('built HTML uses root-relative resources apart from the Cloudflare beacon', async ({ page }) => {
  const html = await readFile(new URL('../../dist/index.html', import.meta.url), 'utf8')
  const urls = await page.evaluate((html) => {
    const doc = new DOMParser().parseFromString(html, 'text/html')
    return Array.from(doc.querySelectorAll('[src], [href]')).flatMap((element) =>
      Array.from(element.attributes)
        .filter(({ name }) => name === 'src' || name === 'href')
        .map(({ value }) => value),
    )
  }, html)

  expect(urls.filter((url) => !/^\/(?!\/)/.test(url))).toEqual([beaconUrl])
})

test('production pages load and calculate without CSP violations or browser messages', async ({ page }) => {
  const pageErrors: string[] = []
  const consoleMessages: string[] = []
  page.on('pageerror', (error) => pageErrors.push(error.message))
  page.on('console', (message) => consoleMessages.push(message.text()))
  await page.addInitScript(() => {
    window.cspViolations = []
    window.addEventListener('securitypolicyviolation', ({ violatedDirective, blockedURI }) => {
      window.cspViolations.push({ violatedDirective, blockedURI })
    })
  })

  // `/fire` is pushed by the app but not restored on load, so the FIRE Planner is opened from Home.
  for (const path of ['/', '/fire', '/debt-recycling']) {
    await page.goto(path === '/fire' ? '/' : path)
    if (path === '/fire') await page.getByRole('button', { name: 'Open FIRE Planner' }).click()
    if (path === '/') {
      await expect(page.getByRole('heading', { name: 'Available calculators' })).toBeVisible()
    } else {
      await expect(page.getByText('Results up to date', { exact: true })).toBeVisible({ timeout: 15_000 })
    }

    expect(await page.evaluate(() => window.cspViolations), `CSP violations on ${path}`).toEqual([])
    expect(pageErrors, `Page errors on ${path}`).toEqual([])
    expect(consoleMessages, `Console messages on ${path}`).toEqual([])
  }
})

test('development HTML omits the CSP and the analytics beacon', async ({ page, request }) => {
  const response = await request.get('http://127.0.0.1:5173/')
  await expect(response).toBeOK()
  const html = await response.text()
  expect((await readPolicyMeta(page, html)).contents).toEqual([])
  expect(html).not.toContain('cloudflareinsights')
})
