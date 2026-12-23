// Mahjong multi-table knockout (feature WL25a): a tournament with format 'external' and three phases
// (初賽 four tables A1..A4, 半決賽 two tables B1,B2, 決賽 one table F). The Result tab opens on the final; picking a phase
// shows one standings table per group; the Player Stats tab splits by phase and sends the phase's table ids as ?phase=.
// Date: 2026-12-09. Dev URL: http://localhost:3000 (nuxt dev). Read-only; the tournament, phases, posts, stats, playstyle and
// yakuman APIs are MOCKED with page.route, so no database is needed (run the dev server with dummy SUPABASE_* env vars).
// Scenarios: MJMT-01 Result opens on 決賽: one table, columns TOTAL G1 G2 G3;
//            MJMT-02 初賽: tables A1..A4, 4 rows each, top-2 ranks promoted (green), columns TOTAL G1 G2, A1 order P2 then P1;
//            MJMT-03 半決賽: tables B1,B2 with 2 game columns;
//            MJMT-04 Player Stats: phase sub-tabs, 初賽 sends phase=A1,A2,A3,A4 and 決賽 sends phase=F to stats/playstyle/yakuman;
//            MJMT-05 axe wcag2a/2aa (colour-contrast included) on the 初賽 standings.
// Preconditions: none (no login, no seed data). Navigation is client-side via the Nuxt router (see mahjong-penalties.spec.ts for why:
// page.route cannot intercept requests made by the Nuxt server during SSR).
// Optional: WL25A_SHOTS=<dir> also saves PNG screenshots of the result tabs and the stats tab into that folder (wl25a-*.png).
import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { test, expect } from './fixtures'
import { isPreview, watchWrites } from './helpers'

const ID = 'ce54da96-2df6-433c-a0c8-1c684041ef3e'
const TOURNAMENT = `/games/mahjongsoul/tournaments/${ID}`
const SHOTS = process.env.WL25A_SHOTS

const col = (key: string, label: string, main = false) => ({ key, label, ...(main ? { main: true } : {}) })
const row = (rank: number, name: string, total: number, ...games: number[]) =>
  ({ rank, entrant: { name }, stats: { total, ...Object.fromEntries(games.map((g, i) => [`game_${i + 1}`, g])) } })

// Four rows per table; A1 is the one the spec checks the order of (P2 and P1 level on 30.0, P2 first)
const table = (id: string, title: string | undefined, rows: ReturnType<typeof row>[]) => ({ id, ...(title ? { title } : {}), standings: rows, rounds: [] })
const four = (p: string) => [row(1, `${p}-甲`, 40, 20, 20), row(2, `${p}-乙`, 20, 10, 10), row(3, `${p}-丙`, 0, 0, 0), row(4, `${p}-丁`, -60, -30, -30)]

const PHASES = [
  {
    id: 'P1', title: '初賽', stage: 'league', sides: 4, entrant: 'player',
    columns: [col('total', 'TOTAL', true), col('game_1', 'G1'), col('game_2', 'G2')], promotedRanks: [1, 2],
    groups: [
      table('A1', 'A1', [row(1, 'P2', 30, 15, 15), row(2, 'P1', 30, 10, 20), row(3, 'P3', 10, 5, 5), row(4, 'P4', -70, -35, -35)]),
      table('A2', 'A2', four('B')), table('A3', 'A3', four('C')), table('A4', 'A4', four('D'))
    ]
  },
  {
    id: 'P2', title: '半決賽', stage: 'league', sides: 4, entrant: 'player',
    columns: [col('total', 'TOTAL', true), col('game_1', 'G1'), col('game_2', 'G2')], promotedRanks: [1, 2],
    groups: [table('B1', 'B1', four('E')), table('B2', 'B2', four('F'))]
  },
  {
    id: 'F', title: '決賽', stage: 'league', sides: 4, entrant: 'player', final: true,
    columns: [col('total', 'TOTAL', true), col('game_1', 'G1'), col('game_2', 'G2'), col('game_3', 'G3')],
    groups: [table('F', undefined, [row(1, 'P2', 60, 20, 20, 20), row(2, 'P5', 30, 10, 10, 10), row(3, 'P6', 0, 0, 0, 0), row(4, 'P7', -90, -30, -30, -30)])]
  }
]

const STATS = [
  { player_id: 'p1', nickname: 'P1', avatar: null, play_count: 4, avg_rank: 1.5, east_count: 2, avg_rank_east: 1.5, south_count: 2, avg_rank_south: 1.5, west_count: 0, avg_rank_west: null, top_rate_pct: 50, top2_rate_pct: 75, busting_rate: 0, avg_score: 10, highest_point: 30, lowest_point: -10 },
  { player_id: 'p2', nickname: 'P2', avatar: null, play_count: 4, avg_rank: 2.25, east_count: 2, avg_rank_east: 2, south_count: 2, avg_rank_south: 2.5, west_count: 0, avg_rank_west: null, top_rate_pct: 25, top2_rate_pct: 50, busting_rate: 0, avg_score: 5, highest_point: 20, lowest_point: -20 },
  // A player who never won a game on the plus side: highest uma is negative, lowest is too
  { player_id: 'p3', nickname: 'P3', avatar: null, play_count: 4, avg_rank: 3.5, east_count: 2, avg_rank_east: 3.5, south_count: 2, avg_rank_south: 3.5, west_count: 0, avg_rank_west: null, top_rate_pct: 0, top2_rate_pct: 0, busting_rate: 25, avg_score: -15, highest_point: -1.1, lowest_point: -7.1 }
]
const PLAYSTYLE = [
  { player_id: 'p1', nickname: 'P1', avatar: null, win_rate: 22.5, deal_in_rate: 10.1, tsumo_rate: 30, dama_rate: 20, exhaustive_draw_rate: 8, draw_tenpai_rate: 50, call_rate: 25, riichi_rate: 18, avg_turns: 10.2, avg_win_score: 6500, avg_deal_in_score: 5200, babei_rate_pct: 0, avg_baopai: 1.1, li_baopai_rate_pct: 20 }
]

type NuxtWindow = { useNuxtApp?: () => { isHydrating: boolean, $router: { push: (to: string) => unknown } } }

/** Mock every endpoint the page needs; returns, per stats endpoint, the `phase` query values it received (null = param absent). */
async function mockApis(page: Page) {
  const seen: Record<'stats' | 'playstyle' | 'yakuman', (string | null)[]> = { stats: [], playstyle: [], yakuman: [] }
  await page.route(/\/api\/mahjong\/tournaments\/[^/?]+(\?.*)?$/, route => route.fulfill({ json: {
    id: ID, title: '模擬多桌淘汰賽', tier: 'invitational', region: 'TW', imageUrl: null,
    duration: '2026-11-01 ~ 2026-11-30', status: '已結束 · Ended', organizer: 'ForestWork', dnfThreshold: 4, format: 'external',
    created_at: '2026-11-01T00:00:00Z', content_url: null
  } }))
  await page.route('**/api/mahjong/tournaments/*/phases*', route => route.fulfill({ json: PHASES }))
  await page.route('**/api/mahjong/tournaments/*/posts*', route => route.fulfill({ json: [] }))
  for (const [name, json] of [['stats', STATS], ['playstyle', PLAYSTYLE], ['yakuman', []]] as const) {
    await page.route(`**/api/mahjong/tournaments/*/${name}*`, (route) => {
      seen[name].push(new URL(route.request().url()).searchParams.get('phase'))
      return route.fulfill({ json })
    })
  }
  return seen
}

async function openTournament(page: Page) {
  await page.goto('/games/mahjongsoul')
  await expect(page.getByRole('heading', { name: '雀魂麻將 · Mahjong Soul' })).toBeVisible()
  await page.waitForFunction(() => {
    const n = (window as NuxtWindow).useNuxtApp
    return !!n && !n().isHydrating
  })
  await expect(async () => {
    await page.evaluate(to => (window as NuxtWindow).useNuxtApp!().$router.push(to), TOURNAMENT)
    await expect(page).toHaveURL(new RegExp(TOURNAMENT), { timeout: 3_000 })
  }).toPass({ timeout: 20_000 })
}

async function openResult(page: Page) {
  await openTournament(page)
  await page.getByRole('tab', { name: '賽事結果 · Result' }).click()
  await expect(page.getByRole('heading', { level: 2, name: '決賽', exact: true })).toBeVisible()
}

const tables = (page: Page) => page.getByRole('table')
const headers = (t: ReturnType<Page['getByRole']>) => t.locator('thead th').evaluateAll(ths => ths.map(th => th.textContent?.trim()))
const shot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}`, fullPage: true })
}

test.beforeEach(() => {
  test.skip(!isPreview(), 'feature not deployed to production yet')
})

test('MJMT-01 Result tab opens on the final: one table, columns TOTAL G1 G2 G3', async ({ page }) => {
  const writes = watchWrites(page)
  await mockApis(page)
  await openResult(page)

  await test.step('exactly one standings table is shown, with no table title', async () => {
    await expect(tables(page)).toHaveCount(1)
    await expect(page.getByRole('heading', { level: 3 })).toHaveCount(0)
    await expect(tables(page).first().locator('tbody tr')).toHaveCount(4)
  })
  await test.step('the game columns are TOTAL, G1, G2 and G3', async () => {
    const h = (await headers(tables(page).first())).join(' ')
    for (const c of ['TOTAL', 'G1', 'G2', 'G3']) expect(h).toContain(c)
  })
  await shot(page, 'wl25a-result-final.png')
  expect(writes).toEqual([])
})

test('MJMT-02 初賽: four tables A1..A4 with 4 rows, top 2 promoted, TOTAL G1 G2 only', async ({ page }) => {
  await mockApis(page)
  await openResult(page)

  await test.step('click 初賽', async () => {
    await page.getByRole('button', { name: '初賽' }).click()
    await expect(page.getByRole('heading', { level: 2, name: '初賽' })).toBeVisible()
  })
  await test.step('four tables titled A1..A4', async () => {
    await expect(page.getByRole('heading', { level: 3 })).toHaveText(['A1', 'A2', 'A3', 'A4'])
    await expect(tables(page)).toHaveCount(4)
  })
  await test.step('each table has 4 rows and only the TOTAL, G1, G2 columns', async () => {
    for (let i = 0; i < 4; i++) {
      const t = tables(page).nth(i)
      await expect(t.locator('tbody tr')).toHaveCount(4)
      const h = (await headers(t)).join(' ')
      expect(h).toContain('G2')
      expect(h).not.toContain('G3')
    }
  })
  await test.step('rank 1 and 2 of every table carry the promoted (green) styling, rank 3 and 4 do not', async () => {
    for (let i = 0; i < 4; i++) {
      const badge = (n: number) => tables(page).nth(i).locator('tbody tr').nth(n).locator('td').first().locator('div div')
      await expect(badge(0)).toHaveClass(/text-green-700/)
      await expect(badge(1)).toHaveClass(/text-green-700/)
      await expect(badge(2)).not.toHaveClass(/text-green-700/)
      await expect(badge(3)).not.toHaveClass(/text-green-700/)
    }
  })
  await test.step('A1 lists P2 before P1 (level on 30.0, order as given)', async () => {
    await expect(tables(page).first().locator('tbody tr')).toContainText(['P2', 'P1', 'P3', 'P4'])
  })
  await shot(page, 'wl25a-result-prelim.png')
})

test('MJMT-03 半決賽: two tables B1, B2 with 2 game columns', async ({ page }) => {
  await mockApis(page)
  await openResult(page)

  await test.step('click 半決賽', async () => {
    await page.getByRole('button', { name: '半決賽' }).click()
    await expect(page.getByRole('heading', { level: 2, name: '半決賽' })).toBeVisible()
  })
  await test.step('tables B1 and B2, each with 4 rows and no G3 column', async () => {
    await expect(page.getByRole('heading', { level: 3 })).toHaveText(['B1', 'B2'])
    await expect(tables(page)).toHaveCount(2)
    for (let i = 0; i < 2; i++) {
      await expect(tables(page).nth(i).locator('tbody tr')).toHaveCount(4)
      const h = (await headers(tables(page).nth(i))).join(' ')
      expect(h).toContain('G1')
      expect(h).toContain('G2')
      expect(h).not.toContain('G3')
    }
  })
  await shot(page, 'wl25a-result-semi.png')
})

test('MJMT-04 Player Stats: phase sub-tabs send ?phase= with the phase table ids', async ({ page }) => {
  const seen = await mockApis(page)
  await openTournament(page)

  await test.step('open Player Stats: three phase sub-tabs, the final is selected and phase=F is sent', async () => {
    await page.getByRole('tab', { name: '玩家數據 · Player Stats' }).click()
    for (const n of ['初賽', '半決賽', '決賽']) await expect(page.getByRole('button', { name: n, exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: '決賽', exact: true })).toHaveAttribute('aria-pressed', 'true')
    await expect.poll(() => seen.stats).toContain('F')
    await expect(page.getByRole('button', { name: '初賽' })).toHaveAttribute('aria-pressed', 'false')
  })
  await test.step('select 初賽: stats, playstyle and yakuman all get phase=A1,A2,A3,A4', async () => {
    await page.getByRole('button', { name: '初賽' }).click()
    await expect(page.getByRole('button', { name: '初賽' })).toHaveAttribute('aria-pressed', 'true')
    for (const k of ['stats', 'playstyle', 'yakuman'] as const) await expect.poll(() => seen[k], { message: k }).toContain('A1,A2,A3,A4')
    await shot(page, 'wl25a-stats-prelim.png')
  })
  await test.step('select 決賽 again: every endpoint is asked for phase=F', async () => {
    seen.stats.length = seen.playstyle.length = seen.yakuman.length = 0
    await page.getByRole('button', { name: '決賽', exact: true }).click()
    await expect(page.getByRole('button', { name: '決賽', exact: true })).toHaveAttribute('aria-pressed', 'true')
    for (const k of ['stats', 'playstyle', 'yakuman'] as const) await expect.poll(() => seen[k], { message: k }).toEqual(['F'])
    await shot(page, 'wl25a-stats-final.png')
  })
  await test.step('uma cells: a + only on positive values, never "+-"', async () => {
    const p1 = page.getByRole('row').filter({ hasText: 'P1' }).filter({ hasText: '+30' })
    await expect(p1).toContainText('-10')
    const p3 = page.getByRole('row').filter({ hasText: 'P3' }).filter({ hasText: '-1.1' })
    await expect(p3).toContainText('-7.1')
    await expect(page.getByText('+-', { exact: false })).toHaveCount(0)
  })
})

test('MJMT-05 初賽 standings pass wcag2a/2aa (colour-contrast included)', async ({ page }) => {
  await mockApis(page)
  await openResult(page)
  await page.getByRole('button', { name: '初賽' }).click()
  await expect(tables(page)).toHaveCount(4)
  await expect(tables(page).first().locator('tbody tr')).toHaveCount(4)
  const res = await new AxeBuilder({ page }).include('table').withTags(['wcag2a', 'wcag2aa']).analyze()
  const bad = res.violations.filter(v => v.impact === 'serious' || v.impact === 'critical')
    .map(v => `${v.id}: ${v.nodes.map(n => n.any.map(a => a.message).join(' ')).join(' | ')}`)
  expect(bad).toEqual([])
})
