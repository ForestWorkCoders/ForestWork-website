// Mahjong Player Stats tab: 役滿紀錄 · Yakuman section after 綜合數據 · Overall Statistics (feature: yakuman list).
// Date: 2026-12-04. Dev URL: http://localhost:3000 (pnpm dev). Read-only: no POST, no login.
// Scenarios: MJYK-01 section sits after the Overall Statistics section, request carries no phase for a monthly cup;
//            MJYK-02 mocked rows (id-based, counted 累計役滿, double yakuman + 本場): count and texts;
//            MJYK-03 empty state; MJYK-04 phase switch sends ?phase=<id> (default phase on first load too);
//            MJYK-05 PB2 stats tab never calls the mahjong yakuman endpoint; MJYK-06/07 axe colour-contrast, light and dark.
// Preconditions: none. The yakuman RPC is not live on the prod/dev database, so the endpoint is MOCKED, together with the
// tournament, phases, stats and playstyle APIs. Navigation is client-side via the Nuxt router (page.route cannot intercept the
// Nuxt server's SSR fetches; see mahjong-penalties.spec.ts). MJYK-01..04, 06, 07 skip on production until deployed; MJYK-05 runs everywhere.
import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { test, expect } from './fixtures'
import { isPreview, watchErrors, watchWrites } from './helpers'

const ID = 'ce54da96-2df6-433c-a0c8-1c684041ef3e'
const PATH = `/games/mahjongsoul/tournaments/${ID}`

const ROWS = [
  { match_id: 'm1', game_no: 3, played_on: '2024-02-28', chang: 0, ju: 0, ben: 0, player_id: 'p1', nickname: 'starekingz', avatar: null,
    yaku_ids: [8002], yaku_names: ['大三元'], is_counted: false, han_total: 13, won_type: 'ron', points: 33800 },
  { match_id: 'm2', game_no: 5, played_on: '2024-03-02', chang: 1, ju: 2, ben: 0, player_id: 'p2', nickname: '玩家乙', avatar: null,
    yaku_ids: [], yaku_names: [], is_counted: true, han_total: 13, won_type: 'zimo', points: 48000 },
  { match_id: 'm3', game_no: 1, played_on: '2024-03-09', chang: 0, ju: 1, ben: 1, player_id: 'p3', nickname: '玩家丙', avatar: null,
    yaku_ids: [8010, 8007], yaku_names: ['字一色', '小四喜'], is_counted: false, han_total: 26, won_type: 'ron', points: 64000 }
]

const entrant = (name: string) => ({ name })
function phase(id: string, title: string, final: boolean) {
  return {
    id, title, stage: 'league', sides: 4, entrant: 'player', final,
    columns: [{ key: 'total', label: '總分', main: true }],
    // A phase without configured tables comes back as one table with the phase's own id
    groups: [{ id, standings: [{ rank: 1, entrant: entrant('玩家甲'), stats: { total: 30 } }], rounds: [] }]
  }
}

type NuxtWindow = { useNuxtApp?: () => { isHydrating: boolean, $router: { push: (to: string) => unknown } } }

/** Mock every API the stats tab uses, open it client-side, and return the yakuman request URLs seen. */
async function openStats(page: Page, opts: { yakuman: unknown[], format?: string, phases?: ReturnType<typeof phase>[] }) {
  const seen: string[] = []
  await page.route(/\/api\/mahjong\/tournaments\/[^/?]+(\?.*)?$/, route => route.fulfill({ json: {
    id: ID, title: '模擬賽事', tier: 'monthly', region: 'TW', imageUrl: null, duration: '2024-02-01 ~ 2024-03-31',
    status: '已結束 · Ended', organizer: 'ForestWork', dnfThreshold: 4, format: opts.format ?? 'monthly',
    created_at: '2024-02-01T00:00:00Z', content_url: null
  } }))
  await page.route('**/api/mahjong/tournaments/*/phases*', route => route.fulfill({ json: opts.phases ?? [phase('MAIN', '個人積分賽', true)] }))
  await page.route('**/api/mahjong/tournaments/*/posts*', route => route.fulfill({ json: [] }))
  await page.route('**/api/mahjong/tournaments/*/stats*', route => route.fulfill({ json: [] }))
  await page.route('**/api/mahjong/tournaments/*/playstyle*', route => route.fulfill({ json: [] }))
  await page.route('**/api/mahjong/tournaments/*/yakuman*', (route) => {
    const u = new URL(route.request().url())
    seen.push(u.pathname + u.search)
    return route.fulfill({ json: opts.yakuman })
  })
  await page.goto('/games/mahjongsoul')
  await expect(page.getByRole('heading', { name: '雀魂麻將 · Mahjong Soul' })).toBeVisible()
  await page.waitForFunction(() => {
    const n = (window as NuxtWindow).useNuxtApp
    return !!n && !n().isHydrating
  })
  await expect(async () => {
    await page.evaluate(to => (window as NuxtWindow).useNuxtApp!().$router.push(to), PATH)
    await expect(page).toHaveURL(new RegExp(PATH), { timeout: 3_000 })
  }).toPass({ timeout: 20_000 })
  await page.getByRole('tab', { name: '玩家數據 · Player Stats' }).click()
  await expect(page.getByTestId('yakuman-section')).toBeVisible()
  return seen
}

const section = (page: Page) => page.getByTestId('yakuman-section')
const yrows = (page: Page) => page.getByTestId('yakuman-row')

test.describe('mahjong yakuman list (mocked)', () => {
  test.beforeEach(() => {
    test.skip(!isPreview(), 'feature not deployed to production yet')
  })

  test('MJYK-01 section follows Overall Statistics; a monthly cup requests no phase', async ({ page }) => {
    const writes = watchWrites(page)
    const errors = watchErrors(page)
    const seen = await openStats(page, { yakuman: ROWS })
    await test.step('both headings are visible', async () => {
      await expect(page.getByRole('heading', { name: '綜合數據 · Overall Statistics' })).toBeVisible()
      await expect(section(page).getByRole('heading', { name: '役滿紀錄 · Yakuman' })).toBeVisible()
    })
    await test.step('the yakuman section comes after the Overall Statistics section in DOM order', async () => {
      const follows = await page.evaluate(() => {
        const h = [...document.querySelectorAll('main h2')].find(e => e.textContent?.includes('綜合數據'))!
        const sec = document.querySelector('[data-testid=yakuman-section]')!
        return !!(h.compareDocumentPosition(sec) & Node.DOCUMENT_POSITION_FOLLOWING) && !sec.contains(h)
      })
      expect(follows).toBe(true)
    })
    await test.step('the request is the plain endpoint, with no phase', async () => {
      expect(seen.length).toBeGreaterThan(0)
      for (const s of seen) expect(s).toBe(`/api/mahjong/tournaments/${ID}/yakuman`)
    })
    expect(writes).toEqual([])
    expect(errors).toEqual([])
  })

  test('MJYK-02 rows: id-based, counted (累計役滿) and double yakuman with 本場', async ({ page }) => {
    await openStats(page, { yakuman: ROWS })
    await expect(yrows(page)).toHaveCount(3)
    await expect(page.getByTestId('yakuman-empty')).toHaveCount(0)

    await test.step('id-based row: 大三元, ron, +33,800', async () => {
      const r = yrows(page).filter({ hasText: 'starekingz' })
      await expect(r).toContainText('2024-02-28 · Game 3 · 東1局')
      await expect(r).not.toContainText('本場')
      await expect(r).toContainText('大三元')
      await expect(r).toContainText('榮和')
      await expect(r).toContainText('+33,800')
    })
    await test.step('counted row: 累計役滿 (13翻), tsumo', async () => {
      const r = yrows(page).filter({ hasText: '玩家乙' })
      await expect(r).toContainText('2024-03-02 · Game 5 · 南3局')
      await expect(r).toContainText('累計役滿 (13翻)')
      await expect(r).toContainText('自摸')
      await expect(r).toContainText('+48,000')
    })
    await test.step('double yakuman row: names joined with +, round with 本場', async () => {
      const r = yrows(page).filter({ hasText: '玩家丙' })
      await expect(r).toContainText('2024-03-09 · Game 1 · 東2局 1本場')
      await expect(r).toContainText('字一色 + 小四喜')
      await expect(r).toContainText('榮和')
      await expect(r).toContainText('+64,000')
    })
  })

  test('MJYK-03 no yakuman: the empty text shows and no rows', async ({ page }) => {
    await openStats(page, { yakuman: [] })
    await expect(page.getByTestId('yakuman-empty')).toHaveText('本階段無役滿 · No yakuman in this phase')
    await expect(yrows(page)).toHaveCount(0)
  })

  test('MJYK-04 invitational with 2 phases: the default phase and each switch send ?phase=<id>', async ({ page }) => {
    const seen = await openStats(page, {
      yakuman: ROWS, format: 'invitational',
      phases: [phase('phase-a', '預賽階段', false), phase('phase-b', '決賽階段', true)]
    })
    const base = `/api/mahjong/tournaments/${ID}/yakuman`
    await test.step('the first request after load carries the default (final) phase', async () => {
      await expect.poll(() => seen.length).toBeGreaterThan(0)
      expect(seen[0]).toBe(`${base}?phase=phase-b`)
      await expect(page.getByRole('button', { name: '決賽階段' })).toHaveAttribute('aria-pressed', 'true')
    })
    await test.step('clicking the other phase requests its id', async () => {
      const before = seen.length
      await page.getByRole('button', { name: '預賽階段' }).click()
      await expect.poll(() => seen.length).toBeGreaterThan(before)
      expect(seen.at(-1)).toBe(`${base}?phase=phase-a`)
      await expect(page.getByRole('button', { name: '預賽階段' })).toHaveAttribute('aria-pressed', 'true')
      await expect(yrows(page)).toHaveCount(3)
    })
    await test.step('switching back requests the first phase id again', async () => {
      const before = seen.length
      await page.getByRole('button', { name: '決賽階段' }).click()
      await expect.poll(() => seen.length).toBeGreaterThan(before)
      expect(seen.at(-1)).toBe(`${base}?phase=phase-b`)
    })
  })

  for (const scheme of ['light', 'dark'] as const) {
    test.describe(`axe colour-contrast (${scheme})`, () => {
      test.use({ colorScheme: scheme })
      test(`MJYK-0${scheme === 'light' ? 6 : 7} yakuman section with rows passes wcag2a/2aa in ${scheme} mode`, async ({ page }, info) => {
        test.skip(info.project.name !== 'desktop', 'axe sweeps run once, on desktop')
        await openStats(page, { yakuman: ROWS })
        await expect(yrows(page)).toHaveCount(3)
        await expect(page.locator('html')).toHaveClass(scheme === 'dark' ? /(^|\s)dark(\s|$)/ : /^((?!dark).)*$/)
        const res = await new AxeBuilder({ page }).include('[data-testid=yakuman-section]')
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
        const bad = res.violations.map(v => ({
          id: v.id, impact: v.impact,
          nodes: v.nodes.map(n => ({ target: n.target, html: n.html, why: n.any.map(a => a.message).join(' ') }))
        }))
        expect(bad).toEqual([])
      })
    })
  }
})

test('MJYK-05 PB2 stats tab loads without calling the mahjong yakuman endpoint', async ({ page }) => {
  // Mocked and client-side like the cases above: the PB2 stats come straight from a Supabase RPC, which the browser makes.
  const PB = '/games/plazmaburst/tournaments/11111111-1111-4111-8111-111111111111'
  const errors = watchErrors(page)
  const writes = watchWrites(page)
  const hits: string[] = []
  page.on('request', (r) => {
    if (/\/api\/mahjong\/.*yakuman/.test(r.url())) hits.push(r.url())
  })
  await page.route(/\/api\/plazmaburst\/tournaments\/[^/?]+(\?.*)?$/, route => route.fulfill({ json: {
    id: '11111111-1111-4111-8111-111111111111', title: '模擬 PB2 賽事', tier: 'monthly', region: 'TW', imageUrl: null,
    duration: '2024-02-01 ~ 2024-03-31', status: '已結束 · Ended', organizer: 'ForestWork', created_at: '2024-02-01T00:00:00Z', content_url: null
  } }))
  await page.route('**/api/plazmaburst/tournaments/*/phases*', route => route.fulfill({ json: [] }))
  await page.route('**/api/plazmaburst/tournaments/*/teams*', route => route.fulfill({ json: [] }))
  await page.route('**/rest/v1/rpc/get_tournament_player_stats*', route => route.fulfill({ json: [] }))
  await page.goto('/games/plazmaburst')
  await page.waitForFunction(() => {
    const n = (window as NuxtWindow).useNuxtApp
    return !!n && !n().isHydrating
  })
  await expect(async () => {
    await page.evaluate(to => (window as NuxtWindow).useNuxtApp!().$router.push(to), PB)
    await expect(page).toHaveURL(new RegExp(PB), { timeout: 3_000 })
  }).toPass({ timeout: 20_000 })
  await page.getByRole('tab', { name: '玩家數據 · Player Stats' }).click()
  await expect(page.getByText('No stats available for this tournament yet.')).toBeVisible()
  await expect(page.getByTestId('yakuman-section')).toHaveCount(0)
  expect(hits).toEqual([])
  expect(writes).toEqual([])
  expect(errors).toEqual([])
})
