// Sanma player stats page ?player=<account_id> (WL14e, #358). Date: 2026-12-11.
// Dev URL: BASE_URL=http://127.0.0.1:3101 (a local dev server started with DUMMY Supabase env only; never prod).
// Scenarios: ?player=<id> selects that player over the signed-in linked member (stats request + picker), an unknown or
//   non-numeric ?player falls back to the signed-in member, signed-out falls back to the first player, no param keeps the
//   old behaviour, achievements section renders for the selected player.
// Preconditions: none. /api/mahjong/players, /api/mahjong/me and /api/mahjong/players/<id>/sanma are stubbed with page.route.
// Navigation is CLIENT-SIDE (load "/", then router.push) because useFetch on a direct load runs inside the dev server,
//   where page.route cannot intercept it.
import type { Page, Route } from '@playwright/test'
import { test, expect } from './fixtures'
import { hydrated, watchErrors } from './helpers'

const PLAYERS = [
  { id: 1001, label: 'FirstPlayer' },
  { id: 1002, label: 'LinkedMember' },
  { id: 1003, label: 'TargetPlayer' }
]

const ACHIEVEMENTS = [
  { title: 'Champion', tournamentId: 'aaaaaaaa-0000-4000-8000-000000000003', tournamentTitle: 'Moss Cup III', date: '2026-03-01', iconUrl: null },
  { title: 'Finalist', tournamentId: 'aaaaaaaa-0000-4000-8000-000000000001', tournamentTitle: 'Pine Invitational', date: '2024-12-02', iconUrl: null }
]

const statsBody = {
  careerBounds: { start: '2025-01', end: '2026-12' },
  basicStats: {
    matchesCount: 3, totalRounds: 12, avgRank: '2.000', bustingRate: 0, winRate: 25, dealInRate: 8, tsumoRate: 33, damaRate: 10,
    callRate: 20, riichiRate: 30, drawRate: 5, drawTenpaiRate: 50, avgWinScore: 6000, avgDealInScore: 5000, avgWinTurn: 9.5,
    mrRating: '未定級 (N/A)', mrLabel: '2026 賽季'
  },
  placements: { rank1: 1, rank2: 1, rank3: 1, total: 3 },
  recentRanks: [1, 2, 3],
  radarStats: { atk: 6000, spd: 9.5, def: 8, luk: 2 },
  winStyles: { riichi: 2, dama: 1, fulo: 0 },
  dealInStyles: { riichi: 0, fulo: 1, menzen: 0 },
  dealInTargetStyles: { riichi: 1, fulo: 0, dama: 0 },
  frequentOpponents: [],
  majorHands: { biggestWin: null, biggestDealIn: null },
  achievements: ACHIEVEMENTS
}

const json = (route: Route, body: unknown) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })

/** Stubs the three sanma APIs. Returns the account ids the stats endpoint was asked for, in order. */
async function stub(page: Page, opts: { linkedId?: number } = {}) {
  const statsIds: number[] = []
  await page.route('**/api/auth/me', route => json(route, { authenticated: false, user: null }))
  await page.route('**/api/mahjong/players', route => json(route, PLAYERS))
  await page.route('**/api/mahjong/me', route => json(route, opts.linkedId
    ? { loggedIn: true, linked: true, player: { accountId: opts.linkedId, nickname: PLAYERS.find(p => p.id === opts.linkedId)!.label } }
    : { loggedIn: false, linked: false, player: null }))
  await page.route(/\/api\/mahjong\/players\/\d+\/sanma(\?.*)?$/, (route) => {
    statsIds.push(Number(new URL(route.request().url()).pathname.split('/')[4]))
    return json(route, statsBody)
  })
  return statsIds
}

/** Loads "/" then moves to the sanma page with the Nuxt router, so the fetches run in the browser (mockable). */
async function openSanma(page: Page, query: string) {
  await page.goto('/')
  await hydrated(page)
  await page.evaluate(path => (window as unknown as { useNuxtApp: () => { $router: { push: (p: string) => Promise<void> } } }).useNuxtApp().$router.push(path), `/games/mahjongsoul/players/sanma${query}`)
  await expect(page).toHaveURL(/\/players\/sanma/)
  await expect(page.getByRole('heading', { name: /榮譽與成就 · Achievements/ })).toBeVisible()
}

const picker = (page: Page) => page.getByRole('button', { name: '選手 · Player' })

test.describe('sanma ?player= param', () => {
  test('SANMA-P1 ?player=<id> wins over the signed-in linked member: stats request and picker use that player', async ({ page }) => {
    const errors = watchErrors(page)
    const statsIds = await stub(page, { linkedId: 1002 })
    await test.step('open with ?player=1003', () => openSanma(page, '?player=1003'))
    await test.step('stats were requested for the ?player id, never the linked member', async () => {
      expect(statsIds).toContain(1003)
      expect(statsIds).not.toContain(1002)
    })
    await test.step('picker shows that player and the page offers a way back to my own stats', async () => {
      await expect(picker(page)).toContainText('TargetPlayer')
      await expect(page.getByRole('button', { name: /回我的主頁/ })).toBeVisible()
    })
    await test.step('achievements of the selected player render', async () => {
      await expect(page.getByText('2 項榮譽')).toBeVisible()
      await expect(page.getByRole('link', { name: 'Moss Cup III' })).toHaveAttribute('href', `/games/mahjongsoul/tournaments/${ACHIEVEMENTS[0]!.tournamentId}`)
    })
    expect(errors.filter(e => !/Failed to load resource/.test(e))).toEqual([])
  })

  // One test per input: re-loading "/" inside a single test would wait on the home page's own slow dummy-backend fetches.
  for (const [n, q, bad] of [['P2a', '?player=999999', 999999], ['P2b', '?player=abc', NaN]] as const) {
    test(`SANMA-${n} unknown or non-numeric ${q} falls back to the signed-in linked member`, async ({ page }) => {
      const statsIds = await stub(page, { linkedId: 1002 })
      await openSanma(page, q)
      await expect(picker(page)).toContainText('LinkedMember')
      expect(statsIds).toContain(1002)
      expect(statsIds).not.toContain(bad)
    })
  }

  test('SANMA-P3 unknown ?player signed out falls back to the first player', async ({ page }) => {
    const statsIds = await stub(page)
    await openSanma(page, '?player=999999')
    await expect(picker(page)).toContainText('FirstPlayer')
    expect(statsIds).toContain(1001)
    await expect(page.getByRole('button', { name: /回我的主頁/ })).toHaveCount(0)
  })

  test('SANMA-P4a no param, signed in and linked: the linked member', async ({ page }) => {
    const statsIds = await stub(page, { linkedId: 1002 })
    await openSanma(page, '')
    await expect(picker(page)).toContainText('LinkedMember')
    expect(statsIds).toContain(1002)
    await expect(page.getByRole('button', { name: /回我的主頁/ })).toHaveCount(0)
  })

  test('SANMA-P4b no param, signed out: the first player', async ({ page }) => {
    const statsIds = await stub(page)
    await openSanma(page, '')
    await expect(picker(page)).toContainText('FirstPlayer')
    expect(statsIds).toContain(1001)
  })
})
