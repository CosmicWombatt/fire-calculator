import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import { routes } from '../../src/routes'
import { previewOrigin } from './network'

test.use({ baseURL: previewOrigin })

const origin = 'https://ockercalcs.pages.dev'
const image = `${origin}/og-image.png`

function readHtml(fileName: string) {
  return readFile(new URL(`../../dist/${fileName}`, import.meta.url), 'utf8')
}

function escapeHtml(value: string) {
  return value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
}

function routeTags(route: (typeof routes)[keyof typeof routes]) {
  const title = escapeHtml(route.title)
  const description = escapeHtml(route.description)
  const url = `${origin}${escapeHtml(route.path)}`

  return [
    `<title>${title}</title>`,
    `<meta name="description" content="${description}" />`,
    `<link rel="canonical" href="${url}" />`,
    '<meta property="og:type" content="website" />',
    '<meta property="og:site_name" content="Ocker Calcs" />',
    '<meta property="og:locale" content="en_AU" />',
    `<meta property="og:title" content="${title}" />`,
    `<meta property="og:description" content="${description}" />`,
    `<meta property="og:url" content="${url}" />`,
    `<meta property="og:image" content="${image}" />`,
    '<meta property="og:image:width" content="1200" />',
    '<meta property="og:image:height" content="630" />',
    '<meta property="og:image:alt" content="Ocker Calcs: Australian FIRE and debt recycling calculators" />',
    '<meta name="twitter:card" content="summary_large_image" />',
    `<meta name="twitter:title" content="${title}" />`,
    `<meta name="twitter:description" content="${description}" />`,
    `<meta name="twitter:image" content="${image}" />`,
  ].join('\n    ')
}

for (const route of Object.values(routes)) {
  test(`build writes the app shell and sharing tags for ${route.path}`, async ({ page }) => {
    const fileName = route.path === '/' ? 'index.html' : `${route.path.slice(1)}.html`
    const indexHtml = await readHtml('index.html')
    const html = await readHtml(fileName)
    const tags = routeTags(route)
    expect(html).toContain(tags)
    expect(html.replace(tags, '')).toBe(indexHtml.replace(routeTags(routes.home), ''))

    const source = await readFile(new URL('../../index.html', import.meta.url), 'utf8')
    const csp = source.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)"/)?.[1]
    expect(csp).toBeDefined()

    const metadata = await page.evaluate((html) => {
      const doc = new DOMParser().parseFromString(html, 'text/html')
      const policies = [...doc.querySelectorAll('meta[http-equiv="Content-Security-Policy" i]')]
      return {
        followsCharset: doc.head.children[0]?.matches('meta[charset]') && doc.head.children[1] === policies[0],
        policies: policies.map((meta) => meta.getAttribute('content')),
        titles: doc.querySelectorAll('title').length,
        descriptions: doc.querySelectorAll('meta[name="description" i]').length,
        canonicals: doc.querySelectorAll('link[rel="canonical" i]').length,
        shareTags: doc.querySelectorAll('meta[property^="og:" i], meta[name^="twitter:" i], meta[name^="og:" i], meta[property^="twitter:" i]').length,
      }
    }, html)
    expect(metadata).toEqual({
      followsCharset: true,
      policies: [csp],
      titles: 1,
      descriptions: 1,
      canonicals: 1,
      shareTags: 14,
    })
  })
}

for (const route of [routes.fire, routes.about]) {
  test(`preview serves the prebuilt title at ${route.path}`, async ({ request }) => {
    const response = await request.get(route.path)
    await expect(response).toBeOK()
    expect(response.headers()['content-type']).toMatch(/^text\/html\b/)
    const html = await response.text()
    expect(html).toContain(`<title>${escapeHtml(route.title)}</title>`)
    expect(html).toBe(await readHtml(`${route.path.slice(1)}.html`))
  })
}

test('preview serves the share image and robots.txt', async ({ request }) => {
  const [shareImage, robots] = await Promise.all([request.get('/og-image.png'), request.get('/robots.txt')])
  expect(shareImage.status()).toBe(200)
  expect(shareImage.headers()['content-type']).toBe('image/png')
  await expect(robots).toBeOK()
  expect(await robots.text()).toBe('User-agent: *\nAllow: /\n')
})

test('the Pages headers file is copied into the build', async () => {
  const source = await readFile(new URL('../../public/_headers', import.meta.url), 'utf8')
  expect(await readFile(new URL('../../dist/_headers', import.meta.url), 'utf8')).toBe(source)
})
