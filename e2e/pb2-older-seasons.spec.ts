// PB2 pages for older seasons: league qualification marks, match page without games, stats tab without/with partial player stats.
// Date: 2026-12-16. Dev URL: http://localhost:3104 (BASE_URL=http://localhost:3104; started with dummy SUPABASE_* env).
// Scenarios:
//   PB2OLD-A league with 6 teams, 4 reach the bracket -> 4 rank badges are "promoted" (green), 2 are not
//   PB2OLD-B1 walkover match keeps its "Match Terminated" notice; PB2OLD-B2 match with zero games shows the series result + pb2-match-no-games
//   PB2OLD-C no player stats -> pb2-stats-empty; PB2OLD-D partial stats -> table stays + pb2-stats-partial-note with the count
//   PB2OLD-AXE matrix: each view x light/dark x desktop(1280x800)/phone(375x812): content assertions, axe (serious/critical = 0), screenshot.
// Preconditions: no login, no seed data. EVERYTHING is mocked: /api/plazmaburst/... with page.route AND the browser's Supabase REST calls
// (any origin, path /rest/v1/...). page.route cannot see requests the Nuxt server makes during SSR, so each
// test loads the game page and then navigates client-side through the Nuxt router (as mahjong-gauntlet.spec.ts does).
// NOTE: the phases mock returns what phases.get.ts would produce for the data (promotedRanks = ranks of teams in the bracket);
// the server-side rule itself is pinned by tests/pb2Qualified.test.ts.
// Run (dev server, dummy env): BASE_URL=http://localhost:3104 npx playwright test e2e/pb2-older-seasons.spec.ts --project=desktop
// Run (local stack): pnpm e2e:local e2e/pb2-older-seasons.spec.ts
// Screenshots go to PB2_SHOTS (default D:/Owner/Documents/GitHub/ForestWorkWebsite-FixedCommitTimeline/5. Screenshots).
// axe results (all violations, any impact) are written to e2e/a11y-pb2-older/<case>.json.
import AxeBuilder from '@axe-core/playwright'
import { mkdirSync, writeFileSync } from 'node:fs'
import type { Page, Route } from '@playwright/test'
import { test, expect } from './fixtures'
import { hydrated, noHScroll } from './helpers'

const SHOTS = process.env.PB2_SHOTS || 'D:/Owner/Documents/GitHub/ForestWorkWebsite-FixedCommitTimeline/5. Screenshots'
const AXE_DIR = 'e2e/a11y-pb2-older'
const T = '11111111-1111-4111-8111-111111111111'
const M = '22222222-2222-4222-8222-222222222222'
const TOURNAMENT = `/games/plazmaburst/tournaments/${T}`

const TEAMS = ['Alpha', 'Bravo', 'Charlie', 'Delta', 'Echo', 'Foxtrot']
const phase = {
  id: 'league', title: 'Regular Season', stage: 'league', sides: 2, entrant: 'team', final: false,
  columns: [{ key: 'pld', label: 'P' }, { key: 'w', label: 'W' }, { key: 'd', label: 'D' }, { key: 'l', label: 'L' }, { key: 'diff', label: '+/-', signed: true }, { key: 'pts', label: 'Pts', main: true }],
  promotedRanks: [1, 2, 3, 4], // 4 of the 6 teams reach the bracket
  groups: [{
    id: 'group', rounds: [],
    standings: TEAMS.map((name, i) => ({
      rank: i + 1, entrant: { id: String(i + 1), name, short: name.slice(0, 3).toUpperCase(), colour: null, avatar: null },
      stats: { pld: 5, w: 5 - i, d: 0, l: i, diff: 10 - i * 4, pts: (5 - i) * 3 }
    }))
  }]
}

const team = (name: string, short: string, colour: string) => ({ id: short, name, short_sign: short, colour, logo: null })
const match = (over: object) => ({
  id: M, tournamentTitle: '模擬舊賽季 · Old Season', phase: 'Week 1', format: 'BO3', status: 'Completed', scheduledAt: null,
  score: { red: 2, blue: 1 }, redTeam: team('Alpha', 'ALP', '#b91c1c'), blueTeam: team('Bravo', 'BRV', '#1d4ed8'), games: [], ...over
})

const PLAYERS = ['Ann', 'Ben', 'Cat'].map((nickname, i) => ({
  nickname, avatar: null,
  scores: { overall: 90 - i * 10, arena: 80, rails: 70, snipers: 60, rockets: 50, rays: 40 },
  details: { overall: { kills: 100 - i * 10, deaths: 50, aces: 3, headshots: 2 } }
}))
const gameRow = (id: string, n: number) => ({ id, match_game_stats: [{ count: n }] })

interface Mocks { stats?: object[], games?: object[], phases?: object[], match?: object }

const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }
const json = (route: Route, body: unknown) => route.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify(body) })

async function mockAll(page: Page, m: Mocks) {
  await page.route(/\/api\/plazmaburst\/tournaments\/[^/?]+(\?.*)?$/, r => json(r, {
    id: T, title: '模擬舊賽季 · Old Season', tier: 'open', region: 'TW', imageUrl: null, duration: '2020-01-01 ~ 2020-03-01',
    status: '已結束 · Ended', organizer: 'ForestWork', format: 'league', created_at: '2020-01-01T00:00:00Z', content_url: null
  }))
  await page.route('**/api/plazmaburst/tournaments/*/phases*', r => json(r, m.phases ?? [phase]))
  await page.route('**/api/plazmaburst/tournaments/*/teams*', r => json(r, []))
  await page.route('**/api/plazmaburst/tournaments/*/matches/*', r => json(r, m.match ?? match({})))
  // Browser-side Supabase (PostgREST): the stats RPC and the games-without-stats query. Matched by path, not origin:
  // the origin is the dummy URL of a dev server or the real local stack under `pnpm e2e:local`.
  await page.route('**/rest/v1/**', (r) => {
    const req = r.request()
    if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors })
    const url = req.url()
    if (url.includes('/rest/v1/rpc/get_tournament_player_stats')) return json(r, m.stats ?? [])
    if (url.includes('/rest/v1/matches')) return json(r, m.games ?? [])
    return json(r, [])
  })
}

/** Load a cheap page (SSR), wait for hydration, then go to `to` through the Nuxt router so the page's own fetches run in the browser. */
async function open(page: Page, to: string) {
  await page.goto('/games/plazmaburst')
  await expect(page.getByRole('heading', { name: '超時空戰士 2 · Plazma Burst 2' })).toBeVisible()
  await hydrated(page)
  await expect(async () => {
    await page.evaluate(t => (window as any).useNuxtApp().$router.push(t), to)
    await expect(page).toHaveURL(new RegExp(to.replace('?', '\\?')), { timeout: 3_000 })
  }).toPass({ timeout: 20_000 })
}

const VIEWS = {
  'league': { to: `${TOURNAMENT}?tab=result`, mocks: {} as Mocks },
  'match-nogames': { to: `${TOURNAMENT}/matches/${M}`, mocks: {} as Mocks },
  'match-walkover': { to: `${TOURNAMENT}/matches/${M}`, mocks: { match: match({ status: 'Walkover_Red', score: { red: 0, blue: 0 } }) } as Mocks },
  'stats-empty': { to: `${TOURNAMENT}?tab=stats`, mocks: { stats: [], games: [] } as Mocks },
  'stats-partial': { to: `${TOURNAMENT}?tab=stats`, mocks: { stats: PLAYERS, games: [{ match_games: [gameRow('g1', 10), gameRow('g2', 0), gameRow('g3', 0)] }] } as Mocks }
}
type View = keyof typeof VIEWS

const PARTIAL = '2 場對局沒有選手數據 · 2 games have no player stats'

/** The assertions that prove the view is in the expected state. */
async function expectView(page: Page, view: View) {
  switch (view) {
    case 'league': {
      await expect(page.getByRole('heading', { level: 2, name: 'Regular Season' })).toBeVisible()
      const badge = (n: number) => page.getByText(`#${n}`, { exact: true })
      for (const n of [1, 2, 3, 4]) await expect(badge(n)).toHaveClass(/text-green-700/)
      for (const n of [5, 6]) await expect(badge(n)).not.toHaveClass(/text-green-700/)
      await expect(page.locator('[class*="text-green-700"]').filter({ hasText: /^\s*#\d\s*$/ })).toHaveCount(4)
      break
    }
    case 'match-nogames': {
      await expect(page.getByTestId('pb2-match-no-games')).toHaveText('沒有對局紀錄 · No game records')
      await expect(page.getByText('Alpha', { exact: true }).first()).toBeVisible()
      await expect(page.getByText('Bravo', { exact: true }).first()).toBeVisible()
      await expect(page.getByText('2', { exact: true }).first()).toBeVisible() // series score 2 : 1
      await expect(page.getByText('1', { exact: true }).first()).toBeVisible()
      await expect(page.getByRole('table')).toHaveCount(0)
      await expect(page.getByRole('heading', { level: 4 })).toHaveCount(0)
      break
    }
    case 'match-walkover':
      await expect(page.getByRole('heading', { name: 'Match Terminated' })).toBeVisible()
      await expect(page.getByText('Bravo abstain the match, therefore Alpha wins by Walkover.')).toBeVisible()
      await expect(page.getByTestId('pb2-match-no-games')).toHaveCount(0)
      break
    case 'stats-empty':
      await expect(page.getByTestId('pb2-stats-empty')).toHaveText('本季沒有選手數據 · No player stats for this season')
      await expect(page.getByRole('table')).toHaveCount(0)
      await expect(page.getByTestId('pb2-stats-partial-note')).toHaveCount(0)
      break
    case 'stats-partial':
      await expect(page.getByTestId('pb2-stats-partial-note')).toHaveText(PARTIAL)
      await expect(page.getByRole('columnheader', { name: 'Player', exact: true })).toBeVisible()
      await expect(page.getByTestId('pb2-stats-empty')).toHaveCount(0)
      break
  }
}

test.describe('PB2OLD-A..D scenarios', () => {
  test('PB2OLD-A 6-team league, 4 in the bracket: only 4 teams are marked promoted', async ({ page }) => {
    await mockAll(page, {})
    await test.step('open the Result tab', () => open(page, VIEWS.league.to))
    await test.step('ranks 1-4 are promoted, 5-6 are not (4 vs 2)', () => expectView(page, 'league'))
    await test.step('all six teams are listed', async () => {
      for (const t of TEAMS) await expect(page.getByText(t, { exact: true })).toBeVisible()
    })
  })

  test('PB2OLD-B1 walkover match keeps its Match Terminated notice', async ({ page }) => {
    await mockAll(page, VIEWS['match-walkover'].mocks)
    await test.step('open the match', () => open(page, VIEWS['match-walkover'].to))
    await test.step('walkover notice shown, no-games note absent', () => expectView(page, 'match-walkover'))
  })

  test('PB2OLD-B2 match with zero games shows the series result and the no-games note', async ({ page }) => {
    await mockAll(page, {})
    await test.step('open the match', () => open(page, VIEWS['match-nogames'].to))
    await test.step('series result + note, no player tables', () => expectView(page, 'match-nogames'))
  })

  test('PB2OLD-C season without player stats shows the empty state', async ({ page }) => {
    await mockAll(page, VIEWS['stats-empty'].mocks)
    await test.step('open the Player Stats tab', () => open(page, VIEWS['stats-empty'].to))
    await test.step('empty state, no table', () => expectView(page, 'stats-empty'))
  })

  test('PB2OLD-D partial stats keep the table and show how many games have none', async ({ page }) => {
    await mockAll(page, VIEWS['stats-partial'].mocks)
    await test.step('open the Player Stats tab', () => open(page, VIEWS['stats-partial'].to))
    await test.step('table + note "2 games"', () => expectView(page, 'stats-partial'))
    await test.step('players are listed', async () => {
      for (const p of ['Ann', 'Ben', 'Cat']) await expect(page.getByText(p, { exact: true }).first()).toBeVisible()
    })
  })

  test('PB2OLD-D2 every game has stats: no partial note', async ({ page }) => {
    await mockAll(page, { stats: PLAYERS, games: [{ match_games: [gameRow('g1', 10), gameRow('g2', 8)] }] })
    await open(page, VIEWS['stats-partial'].to)
    await expect(page.getByRole('columnheader', { name: 'Player', exact: true })).toBeVisible()
    await expect(page.getByTestId('pb2-stats-partial-note')).toHaveCount(0)
  })
})

const SIZES = { desktop: { width: 1280, height: 800 }, phone: { width: 375, height: 812 } }

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`PB2OLD-AXE ${scheme}`, () => {
    test.use({ colorScheme: scheme })
    for (const size of ['desktop', 'phone'] as const) {
      for (const view of Object.keys(VIEWS) as View[]) {
        test(`${view} ${scheme} ${size}: content, axe, screenshot`, async ({ page }) => {
          // Existing walkover notice (not part of this change): <p class="text-gray-300"> on the light card fails colour contrast
          // ([matchId].vue, "Match Terminated" block). Expected to fail until that class is fixed; then remove this line.
          test.fail(view === 'match-walkover' && scheme === 'light', 'walkover notice text-gray-300 contrast on light background')
          // Existing stats tabs (components/pb2/PlayerStats.vue, UTabs): the label span is `hidden sm:inline`, so on a phone the
          // six category buttons are icon-only with no accessible name (axe button-name, critical). Expected to fail until fixed.
          test.fail(view === 'stats-partial' && size === 'phone', 'stats category tabs have no accessible name on phones')
          await page.setViewportSize(SIZES[size])
          await mockAll(page, VIEWS[view].mocks)
          await open(page, VIEWS[view].to)
          await expectView(page, view)
          await expect(page.locator('html')).toHaveClass(scheme === 'dark' ? /dark/ : /^((?!dark).)*$/)
          await noHScroll(page)

          await test.step('text is at least 12px', async () => {
            const small = await page.evaluate(() => [...document.querySelectorAll('main *')]
              .filter(e => [...e.childNodes].some(n => n.nodeType === 3 && n.textContent!.trim()) && (e as HTMLElement).offsetParent !== null)
              .map(e => ({ t: e.textContent!.trim().slice(0, 40), px: parseFloat(getComputedStyle(e).fontSize) }))
              .filter(x => x.px < 12))
            expect(small, 'text smaller than 12px').toEqual([])
          })

          mkdirSync(SHOTS, { recursive: true })
          await page.screenshot({ path: `${SHOTS}/pb2-older-${view}-${scheme}-${size}.png`, fullPage: true })

          await test.step('axe: no serious or critical violations', async () => {
            const { violations } = await new AxeBuilder({ page })
              // Nuxt devtools overlay: only exists on the dev server, not part of the site
              .exclude('nuxt-devtools-frame')
              .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
            mkdirSync(AXE_DIR, { recursive: true })
            writeFileSync(`${AXE_DIR}/${view}-${scheme}-${size}.json`, JSON.stringify(violations.map(v => ({
              id: v.id, impact: v.impact, count: v.nodes.length, example: v.nodes[0]?.target
            })), null, 2))
            expect(violations.filter(v => v.impact === 'serious' || v.impact === 'critical').map(v => `${v.id}: ${v.nodes[0]?.target}`)).toEqual([])
          })
        })
      }
    }
  })
}
