import { defineConfig, type Plugin } from 'vitest/config'
import react from '@vitejs/plugin-react'

// UI_DESIGN §23: the Content Security Policy applies to the production build.
// Vite's development client needs inline scripts and styles, so dev serves the page without it.
// Dev also drops the analytics beacon, so local runs and tests never report to Cloudflare.
const stripCspInDevelopment: Plugin = {
  name: 'strip-csp-and-beacon-in-development',
  apply: 'serve',
  transformIndexHtml(html) {
    return html
      .replace(/\s*<meta http-equiv="Content-Security-Policy"[^>]*>/, '')
      .replace(/\s*<!-- Cloudflare Web Analytics -->[\s\S]*?<!-- End Cloudflare Web Analytics -->/, '')
  },
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), stripCspInDevelopment],
  test: {
    exclude: ['tests/e2e/**', 'tests/e2e-build/**', 'node_modules/**', 'dist/**'],
  },
})
