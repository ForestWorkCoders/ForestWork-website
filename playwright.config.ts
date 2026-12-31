import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { defineConfig, devices } from '@playwright/test'
import { writeRefusal } from './e2e/writeGuard'

// Read-only regression suite, plus the `*.write.spec.ts` files that run only through `pnpm e2e:local`. Point it at any deployment:
//   BASE_URL=https://forestwork.vercel.app pnpm e2e
// Default is the local dev server (which reads whatever Supabase .env points at: never write from tests).
const baseURL = process.env.BASE_URL || 'http://localhost:3000'
// Write specs (they change data, on the throwaway local stack only) are left out of every other run: deployed sites, the dev
// server, smoke. e2e/write-fixtures.ts refuses again at test time. E2E_FORCE_WRITE_SPECS=1 only keeps them in the list so
// that refusal can be seen; it never lifts the refusal.
const WRITE_SPECS = '**/*.write.spec.ts'
const skipWrite = writeRefusal(baseURL) && !process.env.E2E_FORCE_WRITE_SPECS ? [WRITE_SPECS] : []
// The Cards and Minecraft tab specs are read-only (Cards: apart from an idempotent bucket upload), so they also run on the
// phone project; they are write specs only because they need the local seed
const WRITE_SPECS_EXCEPT_PROFILE_TABS = /^(?!.*profile-(cards|minecraft)).*\.write\.spec\.ts$/
const BYPASS_STATE = 'node_modules/.cache/e2e-bypass-state.json'

// One output folder per local run, so two runs cannot delete or overwrite each other's files. CI keeps test-results/
// (scripts/e2e-summary.mjs, run by both e2e workflows, reads it). Set once in the environment: workers reload this file and inherit it.
function newestFinishedRun() {
  const root = join(import.meta.dirname, 'test-results')
  if (!existsSync(root)) return undefined
  const runs = readdirSync(root).filter(d => d.startsWith('run-') && existsSync(join(root, d, '.last-run.json')))
  const newest = runs.sort().at(-1)
  return newest && `test-results/${newest}`
}
function runDir() {
  if (process.env.CI) return 'test-results'
  // --last-failed reads <outputDir>/.last-run.json, and without that file Playwright runs every test
  const last = process.argv.includes('--last-failed') ? newestFinishedRun() : undefined
  return last ?? `test-results/run-${new Date().toISOString().replace(/[:.]/g, '-')}-${process.pid}`
}
process.env.E2E_RUN_DIR ??= runDir()

export default defineConfig({
  testDir: './e2e',
  testMatch: '*.spec.ts',
  testIgnore: skipWrite,
  outputDir: process.env.E2E_RUN_DIR,
  fullyParallel: true,
  retries: 0,
  workers: process.env.E2E_WORKERS ? Number(process.env.E2E_WORKERS) : 4,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  // CI: annotations on the PR/commit, an HTML report (uploaded as an artifact) and a JSON file for scripts/e2e-summary.mjs.
  reporter: process.env.CI
    ? [['list'], ['github'], ['html', { open: 'never' }], ['json', { outputFile: 'test-results/report.json' }]]
    : [['list']],
  globalSetup: './e2e/global-setup.ts',
  use: {
    baseURL,
    trace: 'retain-on-failure',
    // The app registers no service worker we test against; blocking keeps runs deterministic.
    // (Analytics: Vercel scripts only load on Vercel and the suite never POSTs; a prod page sends no
    // non-GET or /_vercel request of its own, so there is nothing to stub.)
    serviceWorkers: 'block',
    // Keeps Vercel's preview feedback toolbar (vercel.live) out of preview pages. Not a secret, so unlike the
    // bypass header in global-setup.ts it is fine to send everywhere. Production ignores it.
    extraHTTPHeaders: { 'x-vercel-skip-toolbar': '1' },
    // Cookie from e2e/global-setup.ts, only when the Vercel protection-bypass secret is set.
    storageState: process.env.VERCEL_AUTOMATION_BYPASS_SECRET ? BYPASS_STATE : undefined
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } } },
    // Chromium with a phone viewport + touch; avoids needing WebKit.
    // HTTP-only and axe sweeps do not depend on the viewport, so they run once (desktop).
    // Write specs run once (desktop): a second run would meet the first one's data. Exception: profile-cards and profile-minecraft run on both.
    { name: 'phone', use: { ...devices['Pixel 7'] }, testIgnore: ['**/seo-api.spec.ts', '**/a11y-axe.spec.ts', '**/discord-embeds.spec.ts', WRITE_SPECS_EXCEPT_PROFILE_TABS] }
  ]
})
