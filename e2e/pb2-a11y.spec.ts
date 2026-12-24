// PB2 accessibility: axe sweep of a PB2 match page and the PB2 stats tab, light and dark, desktop and phone projects.
// Date: 2026-12-24. Dev URL: BASE_URL (local build served by scripts/e2e-nodb.mjs).
// Scenarios:
//   PB2A11Y-1 match page: 0 serious/critical axe violations (light)
//   PB2A11Y-2 stats tab: 0 serious/critical axe violations (light)
//   PB2A11Y-3 / 4 same two pages in dark mode
//   PB2A11Y-5 match page: the Clutches header tooltip opens by keyboard focus and by tap (phone project)
// Preconditions: local DB seeded by supabase/seed/40_plazmaburst.sql. Read-only: nothing is written.
// Run: node scripts/e2e-nodb.mjs e2e/pb2-a11y.spec.ts
import AxeBuilder from '@axe-core/playwright'
import { mkdirSync } from 'node:fs'
import type { Page } from '@playwright/test'
import { test, expect } from './fixtures'
import { hydrated } from './helpers'

const T = '11111111-1111-4111-8111-111111111111'
const MATCH = `/games/plazmaburst/tournaments/${T}/matches/55555555-0000-4000-8000-000000000001`
const STATS = `/games/plazmaburst/tournaments/${T}?tab=stats`
// Screenshots are written only when PB2_SHOTS names a folder
const SHOTS = process.env.PB2_SHOTS
// html-has-lang is a site-wide known finding (A11Y-F1, see a11y-axe.spec.ts); no other rule is ignored.
const LANG = 'html-has-lang'

async function violations(page: Page) {
  const res = await new AxeBuilder({ page }).analyze()
  return res.violations
    .filter(v => (v.impact === 'serious' || v.impact === 'critical') && v.id !== LANG)
    .map(v => `${v.id} (${v.impact}) x${v.nodes.length}: ${v.nodes[0].target.join(' ')}`)
}

async function openMatch(page: Page) {
  await page.goto(MATCH)
  await hydrated(page)
  await expect(page.getByRole('heading', { level: 4 })).toHaveCount(2)
}
async function openStats(page: Page) {
  await page.goto(STATS)
  await hydrated(page)
  await expect(page.getByRole('columnheader', { name: 'Clutches', exact: true })).toBeVisible()
}

// Light/Dark evidence for the PR (not an assertion); no-op without PB2_SHOTS
async function shot(page: Page, target: import('@playwright/test').Locator, name: string) {
  if (!SHOTS) return
  mkdirSync(SHOTS, { recursive: true })
  await target.screenshot({ path: `${SHOTS}/pb2-polish-${name}.png` })
}

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`PB2 axe (${scheme})`, () => {
    test.use({ colorScheme: scheme })
    const n = scheme === 'light' ? [1, 2] : [3, 4]
    test(`PB2A11Y-${n[0]} axe serious/critical on a PB2 match page`, async ({ page }, info) => {
      await openMatch(page)
      await shot(page, page.getByRole('table').first(), `match-header-${scheme}-${info.project.name}`)
      expect(await violations(page)).toEqual([])
    })
    test(`PB2A11Y-${n[1]} axe serious/critical on the PB2 stats tab`, async ({ page }, info) => {
      await openStats(page)
      await shot(page, page.getByRole('table').first(), `stats-tab-${scheme}-${info.project.name}`)
      expect(await violations(page)).toEqual([])
    })
  })
}

test('PB2A11Y-5 Clutches tooltip opens on focus (keyboard) and on tap', async ({ page, isMobile }) => {
  await openMatch(page)
  const trigger = page.getByRole('columnheader', { name: /^Clutches/ }).first().getByRole('button')
  if (isMobile) await trigger.tap()
  else await trigger.focus()
  await expect(page.getByRole('tooltip')).toContainText('1vN')
})
