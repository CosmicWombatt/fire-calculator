import { defineConfig } from '@playwright/test'
import { PRODUCTION_ORIGIN } from './src/analytics/track'

export default defineConfig({
  timeout: 30_000,
  use: { trace: 'retain-on-failure' },
  projects: [
    {
      name: 'dev',
      testDir: './tests/e2e',
      use: { baseURL: 'http://127.0.0.1:5173' },
    },
    {
      name: 'build',
      testDir: './tests/e2e-build',
      testIgnore: 'slowPhone.spec.ts',
      use: { baseURL: PRODUCTION_ORIGIN },
    },
    {
      name: 'slow-phone',
      testDir: './tests/e2e-build',
      testMatch: 'slowPhone.spec.ts',
      dependencies: ['dev', 'build'],
      use: { baseURL: PRODUCTION_ORIGIN },
    },
  ],
  webServer: [
    {
      command: 'pnpm dev -- --host 127.0.0.1',
      url: 'http://127.0.0.1:5173',
      reuseExistingServer: true,
    },
    {
      command: 'pnpm exec vite build && pnpm exec vite preview --host 127.0.0.1 --port 4173 --strictPort',
      url: 'http://127.0.0.1:4173',
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
})
