// PB2 clutches: the `headshots` column was renamed `clutches` (1vN rounds won); the UI now says Clutches.
// Date: 2026-12-23. Dev URL: BASE_URL (local build served by scripts/e2e-nodb.mjs).
// Scenarios:
//   PB2CL-1 match page: per-player tables have a `Clutches` header (accessible name "Clutches (1vN rounds won)") with a focusable tooltip, no title attr, no `HS` header
//   PB2CL-2 match page: each player's CL cell equals the seeded clutches (player n has n, 1..4 in this match)
//   PB2CL-3 match page in dark mode: same header and values
//   PB2CL-4 tournament stats tab: `Clutches` column shows the seeded non-zero numbers and the 1vN legend is visible
// Preconditions: local DB seeded by supabase/seed/40_plazmaburst.sql (tournament 1111..., match 5555...0001,
// players seed_player_1..8, clutches = player number). Read-only: no login, nothing is written.
// Run: node scripts/e2e-nodb.mjs e2e/pb2-clutches.spec.ts   (or BASE_URL=<url> npx playwright test e2e/pb2-clutches.spec.ts --project=desktop)
import { test, expect } from './fixtures'
import { hydrated } from './helpers'

const T = '11111111-1111-4111-8111-111111111111'
const MATCH = `/games/plazmaburst/tournaments/${T}/matches/55555555-0000-4000-8000-000000000001`
const STATS = `/games/plazmaburst/tournaments/${T}?tab=stats`
// Match 5555...0001 is team 1 (players 1,2) vs team 2 (players 3,4); clutches = player number.
const MATCH_PLAYERS = [1, 2, 3, 4]

async function expectMatchClutches(page: import('@playwright/test').Page) {
  await expect(page.getByRole('table')).toHaveCount(2)
  const headers = page.getByRole('columnheader', { name: 'Clutches (1vN rounds won)', exact: true })
  await expect(headers).toHaveCount(2)
  await expect(page.getByRole('columnheader', { name: 'CL', exact: true })).toHaveCount(0)
  // the explanation is a keyboard-focusable tooltip, not a title attribute
  const trigger = headers.first().getByRole('button', { name: /^Clutches/ })
  await expect(headers.first()).not.toHaveAttribute('title', /.+/)
  await trigger.focus()
  await expect(page.getByRole('tooltip')).toContainText('1vN')
  await expect(page.getByRole('columnheader', { name: 'HS', exact: true })).toHaveCount(0)
  await expect(page.getByText('Headshots')).toHaveCount(0)
  for (const n of MATCH_PLAYERS) {
    const row = page.getByRole('row').filter({ hasText: `seed_player_${n}` })
    await expect(row).toHaveCount(1)
    // columns: Player, K, D, K/D, Clutches, ACE
    await expect(row.getByRole('cell').nth(4)).toHaveText(String(n))
  }
}

test.describe('PB2 clutches', () => {
  test('PB2CL-1/2 match page: CL header with tooltip, no HS, seeded values', async ({ page }) => {
    await test.step('open the seeded match', async () => {
      await page.goto(MATCH)
      await expect(page.getByRole('heading', { level: 4 })).toHaveCount(2)
    })
    await test.step('CL header, tooltip, no HS, values equal the seed', () => expectMatchClutches(page))
  })

  test.describe('dark', () => {
    test.use({ colorScheme: 'dark' })
    test('PB2CL-3 match page in dark mode shows the same CL column', async ({ page }) => {
      await page.goto(MATCH)
      await expect(page.getByRole('heading', { level: 4 })).toHaveCount(2)
      await expect(page.locator('html')).toHaveClass(/dark/)
      await expectMatchClutches(page)
    })
  })

  test('PB2CL-4 tournament stats tab: Clutch column has the seeded non-zero numbers', async ({ page }) => {
    await test.step('open the Player Stats tab', async () => {
      await page.goto(STATS)
      await hydrated(page)
      await expect(page.getByRole('columnheader', { name: 'Clutches', exact: true })).toBeVisible()
    })
    await expect(page.getByText('rounds won as the last player alive against N opponents (1vN)')).toBeVisible()
    await test.step('no HS / Headshots column', async () => {
      await expect(page.getByRole('columnheader', { name: /^HS$|headshot/i })).toHaveCount(0)
    })
    await test.step('each seeded player row shows its clutches', async () => {
      const headers = await page.getByRole('columnheader').allTextContents()
      const col = headers.findIndex(h => h.trim() === 'Clutches')
      expect(col, 'Clutch column index').toBeGreaterThanOrEqual(0)
      for (let n = 1; n <= 8; n++) {
        const row = page.getByRole('row').filter({ hasText: `seed_player_${n}` })
        await expect(row).toHaveCount(1)
        await expect(row.getByRole('cell').nth(col)).toHaveText(String(n))
      }
    })
  })
})
