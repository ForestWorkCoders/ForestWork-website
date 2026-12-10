// Mahjong bubble ladder (feature WL25b): a tournament with two phases, 'league' (standings) and 'ladder' (stage 'gauntlet', final).
// The Result tab opens on the ladder: one lane of four 3-player match cards (labels Seeds 4, 5, 6 enter / Seed 3 enters /
// Seed 2 enters / Seed 1 enters), the player who went out greyed, and a "Final placings" table under it.
// Date: 2026-12-09. Dev URL: http://localhost:3000 (BASE_URL overrides). Read-only; tournament, phases, posts, stats, playstyle
// and yakuman APIs are MOCKED with page.route, so no database is needed (dummy SUPABASE_* env is fine).
// Worked example: M1 S4/S6/S5 (S5 out, 6th); M2 S3/S4/S6 (S6 out, 5th); M3 S2/S3/S4 (S2 out, 4th); M4 S1/S3/S4 -> S3, S1, S4.
// Scenarios: MJGL-01 four cards in order with their labels, 3 sides each, 175px high (45*3 + 40 label);
//            MJGL-02 the player who went out (S5, card 1) is present and muted; M4 winner S3 is not;
//            MJGL-03 Final placings table: S3, S1, S4, S2, S6, S5 in rank order;
//            MJGL-04 Player Stats phase sub-tabs send ?phase=ladder / ?phase=league;
//            MJGL-05 axe colour-contrast on the ladder + placings, light and dark;
//            MJGL-06 full wcag2a/2aa on the ladder + placings (the bracket scroll region is a focusable, labelled region).
// Preconditions: none (no login, no seed data). Navigation is client-side via the Nuxt router (page.route cannot intercept
// requests the Nuxt server makes during SSR; see mahjong-multi-table.spec.ts).
// Optional: WL25B_SHOTS=<dir> saves ladder.png of the result tab into that folder.
import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { test, expect } from './fixtures'
import { isPreview, watchWrites } from './helpers'

const ID = 'ce54da96-2df6-433c-a0c8-1c684041ef3e'
const TOURNAMENT = `/games/mahjongsoul/tournaments/${ID}`
const SHOTS = process.env.WL25B_SHOTS

const LABELS = ['種子 4、5、6 加入 · Seeds 4, 5, 6 enter', '種子 3 加入 · Seed 3 enters', '種子 2 加入 · Seed 2 enters', '種子 1 加入 · Seed 1 enters']

const side = (name: string, seat: string, score: number, points: number, extra: object = {}) =>
  ({ entrant: { name }, score, seat, points, ...extra })
const card = (k: number, sides: object[], next: string | null) =>
  ({ id: `m${k}`, title: `Match ${k}`, label: LABELS[k - 1], sides, next })
const placing = (rank: number, name: string, out: number) => ({ rank, entrant: { name }, stats: { out } })

const MATCHES = [
  card(1, [side('S4', '東', 41200, 31), side('S6', '南', 36000, 6), side('S5', '西', 27800, -37, { out: true })], 'm2'),
  card(2, [side('S3', '東', 40000, 30), side('S4', '南', 34000, 4), side('S6', '西', 26000, -34, { out: true })], 'm3'),
  card(3, [side('S3', '東', 40000, 30), side('S4', '南', 33000, 3), side('S2', '西', 27000, -33, { out: true })], 'm4'),
  card(4, [side('S3', '東', 45000, 35, { winner: true }), side('S1', '南', 33000, 3), side('S4', '西', 27000, -38)], null)
]

const PHASES = [
  {
    id: 'league', title: 'League', stage: 'league', sides: 3, entrant: 'player',
    columns: [{ key: 'total', label: 'TOTAL', main: true }],
    groups: [{
      id: 'league', standings: ['S1', 'S2', 'S3', 'S4', 'S5', 'S6'].map((name, i) =>
        ({ rank: i + 1, entrant: { name }, stats: { total: 60 - i * 20 } })), rounds: []
    }]
  },
  {
    id: 'ladder', title: 'Ladder', stage: 'gauntlet', sides: 3, entrant: 'player', final: true,
    columns: [{ key: 'out', label: 'MATCH', main: true }],
    groups: [{
      id: 'ladder', rounds: [],
      placings: [placing(1, 'S3', 4), placing(2, 'S1', 4), placing(3, 'S4', 4), placing(4, 'S2', 3), placing(5, 'S6', 2), placing(6, 'S5', 1)],
      sections: [{
        id: 'ladder', title: '淘汰階梯 · Bubble ladder',
        rounds: MATCHES.map((m, i) => ({ id: `match_${i + 1}`, title: `Match ${i + 1}`, matches: [m] }))
      }]
    }]
  }
]

const STATS = [
  { player_id: 'p1', nickname: 'S1', avatar: null, play_count: 4, avg_rank: 1.5, east_count: 2, avg_rank_east: 1.5, south_count: 2, avg_rank_south: 1.5, west_count: 0, avg_rank_west: null, top_rate_pct: 50, top2_rate_pct: 75, busting_rate: 0, avg_score: 10, highest_point: 30, lowest_point: -10 }
]

type NuxtWindow = { useNuxtApp?: () => { isHydrating: boolean, $router: { push: (to: string) => unknown } } }

/** Mock every endpoint the page needs; returns, per stats endpoint, the `phase` query values it received. */
async function mockApis(page: Page) {
  const seen: Record<'stats' | 'playstyle' | 'yakuman', (string | null)[]> = { stats: [], playstyle: [], yakuman: [] }
  await page.route(/\/api\/mahjong\/tournaments\/[^/?]+(\?.*)?$/, route => route.fulfill({ json: {
    id: ID, title: '模擬泡沫階梯賽', tier: 'invitational', region: 'TW', imageUrl: null,
    duration: '2026-11-01 ~ 2026-11-30', status: '已結束 · Ended', organizer: 'ForestWork', dnfThreshold: 4, format: 'external',
    created_at: '2026-11-01T00:00:00Z', content_url: null
  } }))
  await page.route('**/api/mahjong/tournaments/*/phases*', route => route.fulfill({ json: PHASES }))
  await page.route('**/api/mahjong/tournaments/*/posts*', route => route.fulfill({ json: [] }))
  for (const [name, json] of [['stats', STATS], ['playstyle', []], ['yakuman', []]] as const) {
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
  await expect(page.getByRole('heading', { level: 2, name: 'Ladder', exact: true })).toBeVisible()
  await expect(page.getByText(LABELS[0], { exact: true })).toBeVisible()
}

/** The match card (a link) that carries the given label strip. */
const cardOf = (page: Page, label: string) => page.locator('a', { has: page.getByText(label, { exact: true }) })

test.beforeEach(() => {
  test.skip(!isPreview(), 'feature not deployed to production yet')
})

test('MJGL-01 ladder shows four 3-player cards in order with their labels', async ({ page }) => {
  const writes = watchWrites(page)
  await mockApis(page)
  await openResult(page)

  await test.step('the four labels appear left to right', async () => {
    const xs: number[] = []
    for (const l of LABELS) {
      await expect(page.getByText(l, { exact: true })).toHaveCount(1)
      xs.push((await page.getByText(l, { exact: true }).boundingBox())!.x)
    }
    expect(xs).toEqual([...xs].sort((a, b) => a - b))
  })
  await test.step('the long first label wraps instead of being cut off', async () => {
    const strip = page.getByText(LABELS[0], { exact: true })
    const fits = await strip.evaluate(e => e.scrollWidth <= e.clientWidth && e.scrollHeight <= e.clientHeight)
    expect(fits).toBe(true)
  })

  await test.step('every card has 3 sides and is 175px high (3 x 45 + 40 label)', async () => {
    for (const l of LABELS) {
      const c = cardOf(page, l)
      await expect(c).toHaveCount(1)
      await expect(c.getByText(/^S\d$/)).toHaveCount(3)
      const h = await c.evaluate(el => el.getBoundingClientRect().height)
      expect(h).toBe(45 * 3 + 40)
    }
  })
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/ladder.png`, fullPage: true })
  expect(writes).toEqual([])
})

test('MJGL-02 the player who went out is shown and muted', async ({ page }) => {
  await mockApis(page)
  await openResult(page)

  await test.step('card 1 lists S5 greyed (text-muted); its two other players are not muted', async () => {
    const c = cardOf(page, LABELS[0])
    await expect(c.getByText('S5', { exact: true })).toHaveClass(/text-muted/)
    await expect(c.getByText('S4', { exact: true })).not.toHaveClass(/text-muted/)
    await expect(c.getByText('S6', { exact: true })).not.toHaveClass(/text-muted/)
  })
  await test.step('in the last card the winner S3 is bold and not muted, the others are muted', async () => {
    const c = cardOf(page, LABELS[3])
    await expect(c.getByText('S3', { exact: true })).not.toHaveClass(/text-muted/)
    await expect(c.getByText('S1', { exact: true })).toHaveClass(/text-muted/)
    await expect(c.getByText('S4', { exact: true })).toHaveClass(/text-muted/)
  })
})

test('MJGL-03 Final placings table lists S3, S1, S4, S2, S6, S5', async ({ page }) => {
  await mockApis(page)
  await openResult(page)

  await expect(page.getByRole('heading', { level: 4, name: '最終名次 · Final placings' })).toBeVisible()
  await expect(page.getByRole('table')).toHaveCount(1)
  const rows = page.getByRole('table').locator('tbody tr')
  await expect(rows).toHaveCount(6)
  await expect(rows).toContainText(['S3', 'S1', 'S4', 'S2', 'S6', 'S5'])
  await expect(rows.first()).toContainText('#1')
  await expect(rows.last()).toContainText('#6')
})

test('MJGL-04 Player Stats phase sub-tabs send ?phase=ladder and ?phase=league', async ({ page }) => {
  const seen = await mockApis(page)
  await openTournament(page)

  await test.step('open Player Stats: the ladder (final) is selected and phase=ladder is sent', async () => {
    await page.getByRole('tab', { name: '玩家數據 · Player Stats' }).click()
    await expect(page.getByRole('button', { name: 'Ladder', exact: true })).toHaveAttribute('aria-pressed', 'true')
    await expect.poll(() => seen.stats).toContain('ladder')
  })
  await test.step('select League: stats, playstyle and yakuman all get phase=league', async () => {
    await page.getByRole('button', { name: 'League', exact: true }).click()
    await expect(page.getByRole('button', { name: 'League', exact: true })).toHaveAttribute('aria-pressed', 'true')
    for (const k of ['stats', 'playstyle', 'yakuman'] as const) await expect.poll(() => seen[k], { message: k }).toContain('league')
  })
})

const axe = (page: Page) => new AxeBuilder({ page }).include('[role="tabpanel"]') // the ladder + placings, not the page chrome
const serious = (res: Awaited<ReturnType<AxeBuilder['analyze']>>) => res.violations
  .filter(v => v.impact === 'serious' || v.impact === 'critical')
  .map(v => `${v.id} (${v.impact}) x${v.nodes.length}: ${v.nodes[0]!.target.join(' ')}`)

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`axe ${scheme}`, () => {
    test.use({ colorScheme: scheme })

    test(`MJGL-05 ladder and placings have no colour-contrast violations in ${scheme} mode`, async ({ page }) => {
      await mockApis(page)
      await openResult(page)
      await expect(page.getByRole('table').locator('tbody tr')).toHaveCount(6)
      expect(serious(await axe(page).withRules(['color-contrast']).analyze())).toEqual([])
    })

    test(`MJGL-06 ladder and placings pass all wcag2a/2aa rules in ${scheme} mode`, async ({ page }) => {
      await mockApis(page)
      await openResult(page)
      await expect(page.getByRole('table').locator('tbody tr')).toHaveCount(6)
      expect(serious(await axe(page).withTags(['wcag2a', 'wcag2aa']).analyze())).toEqual([])
    })
  })
}
