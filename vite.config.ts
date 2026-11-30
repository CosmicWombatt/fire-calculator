/// <reference lib="dom" />

import { defineConfig, type Plugin } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { routes } from './src/routes.ts'

// UI_DESIGN §23: the Content Security Policy applies to the production build.
// Vite's development client needs inline scripts and styles, so dev serves the page without it.
const stripCspInDevelopment: Plugin = {
  name: 'strip-csp-in-development',
  apply: 'serve',
  transformIndexHtml(html) {
    return html.replace(/\s*<meta http-equiv="Content-Security-Policy"[^>]*>/, '')
  },
}

const metadataPlaceholder = '<!-- Route metadata -->'
const productionOrigin = 'https://ockercalcs.pages.dev'
const shareImage = `${productionOrigin}/og-image.png`

function escapeHtml(value: string) {
  return value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
}

// UI_DESIGN §23: each route uses the same built shell with its own sharing tags.
function withRouteMetadata(html: string, route: (typeof routes)[keyof typeof routes]) {
  const title = escapeHtml(route.title)
  const description = escapeHtml(route.description)
  const url = escapeHtml(productionOrigin + route.path)

  return html.replace(metadataPlaceholder, () => `<title>${title}</title>
    <meta name="description" content="${description}" />
    <link rel="canonical" href="${url}" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="Ocker Calcs" />
    <meta property="og:locale" content="en_AU" />
    <meta property="og:title" content="${title}" />
    <meta property="og:description" content="${description}" />
    <meta property="og:url" content="${url}" />
    <meta property="og:image" content="${shareImage}" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta property="og:image:alt" content="Ocker Calcs: Australian FIRE and debt recycling calculators" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${title}" />
    <meta name="twitter:description" content="${description}" />
    <meta name="twitter:image" content="${shareImage}" />`)
}

const perRouteHtml: Plugin = {
  name: 'per-route-html',
  transformIndexHtml(html, context) {
    if (context.server) return withRouteMetadata(html, routes.home)
  },
  generateBundle: {
    // Vite's HTML plugin adds the hashed asset links before this hook runs.
    order: 'post',
    handler(_options, bundle) {
      const index = bundle['index.html']
      if (index?.type !== 'asset' || typeof index.source !== 'string' || !index.source.includes(metadataPlaceholder)) {
        this.error('Expected built index.html with a route metadata placeholder')
      }

      const shell = index.source
      index.source = withRouteMetadata(shell, routes.home)
      for (const route of Object.values(routes)) {
        if (route.path === '/') continue
        this.emitFile({
          type: 'asset',
          fileName: `${route.path.slice(1)}.html`,
          source: withRouteMetadata(shell, route),
        })
      }
    },
  },
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), stripCspInDevelopment, perRouteHtml],
  test: {
    exclude: ['tests/e2e/**', 'tests/e2e-build/**', 'node_modules/**', 'dist/**'],
  },
})
