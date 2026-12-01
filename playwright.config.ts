import { defineConfig, devices } from '@playwright/test'

// Read-only regression suite. Point it at any deployment:
//   BASE_URL=https://forestwork.vercel.app pnpm e2e
// Default is the local dev server (which reads whatever Supabase .env points at: never write from tests).
const baseURL = process.env.BASE_URL || 'http://localhost:3000'

export default defineConfig({
  testDir: './e2e',
  testMatch: '*.spec.ts',
  fullyParallel: true,
  retries: 0,
  workers: process.env.E2E_WORKERS ? Number(process.env.E2E_WORKERS) : 4,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  reporter: [['list']],
  use: {
    baseURL,
    trace: 'retain-on-failure',
    // Block the browser from posting analytics so a run never pollutes Vercel stats.
    serviceWorkers: 'block',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } } },
    // Chromium with a phone viewport + touch; avoids needing WebKit.
    // HTTP-only and axe sweeps do not depend on the viewport, so they run once (desktop).
    { name: 'phone', use: { ...devices['Pixel 7'] }, testIgnore: ['**/seo-api.spec.ts', '**/a11y-axe.spec.ts'] },
  ],
})
