// Sanma stats on the member profile's Mahjong tab (WL34, #440) and on the sanma page. Date: 2026-12-15.
// Dev URL: BASE_URL=http://127.0.0.1:3102 (a local dev server started with DUMMY Supabase env only; never prod).
// Scenarios: (a) profile Mahjong tab shows achievements then the stats (DOM order), filters visible, preset / month input /
//   checkbox refetch with the right query and the numbers change; (b) lazy: no sanma request and no echarts / SanmaStats script
//   before the tab is opened, both after; (c) sanma page keeps its seven sections, the picker and the achievements card after
//   Major Hands, and an opponent click switches player; opponent click on the profile goes to the sanma page; (d) axe
//   (wcag2a/2aa/21a/21aa, serious+critical fail, ALL violations written to e2e/a11y-violations.json) in light and dark on the
//   profile Mahjong tab and the sanma page; (e) no horizontal overflow and charts inside the viewport at 1280 and 375.
//   Screenshots only with SHOTS=1 (dir from SHOTS_DIR).
// Preconditions: none. /api/auth/me, /api/members/*/profile, /api/mahjong/players, /api/mahjong/me and
//   /api/mahjong/players/<id>/sanma are stubbed with page.route (the sanma stub answers differently per query so the filters
//   are verifiably wired). No database, Discord or Steam is touched.
// Navigation is CLIENT-SIDE (load "/", then router.push) because useFetch on a direct load runs inside the dev server,
//   where page.route cannot intercept it.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import AxeBuilder from '@axe-core/playwright'
import type { Page, Route } from '@playwright/test'
import { test, expect } from './fixtures'
import { hydrated, noHScroll, watchErrors } from './helpers'

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==', 'base64')
const MEMBER_ID = '1465040547584212995'
const ACCOUNT_ID = 1003
const PLAYERS = [
  { id: 1001, label: 'FirstPlayer' },
  { id: 1002, label: 'LinkedMember' },
  { id: 1003, label: 'TargetPlayer' },
  { id: 1004, label: 'Rival Four' }
]
const ACHIEVEMENTS = [
  { title: 'Champion', tournamentId: 'aaaaaaaa-0000-4000-8000-000000000003', tournamentTitle: 'Moss Cup III', date: '2026-03-01', iconUrl: null },
  { title: 'Finalist', tournamentId: 'aaaaaaaa-0000-4000-8000-000000000001', tournamentTitle: 'Pine Invitational', date: '2024-12-02', iconUrl: null }
]
const SECTIONS = [
  '基礎戰績矩陣 · Basic Performance', '累計順位戰績 · Rank Distribution', '四維選手畫像 · Performance Radar',
  '和銃分佈體系 · Win & Deal-in Patterns', '近期競技走勢 · Recent Form', '最常同桌宿敵 · Frequent Opponents', '極限戰局記錄 · Major Hands'
]

const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })

/** Different numbers per filter combination, so a filter that is not wired shows up as an unchanged page. */
function statsFor(accountId: number, q: URLSearchParams) {
  const inv = q.get('exclude_invitational') === 'true'
  const grp = q.get('exclude_group') === 'true'
  const ranged = q.has('start') || q.has('end')
  const matchesCount = 40 - (inv ? 12 : 0) - (grp ? 7 : 0) - (ranged ? 20 : 0) + (accountId === 1002 ? 1 : 0)
  const ranks = Array.from({ length: 30 }, (_, i) => ((i * 7 + matchesCount) % 3) + 1)
  return {
    careerBounds: { start: '2023-02', end: '2026-12' },
    basicStats: {
      matchesCount, totalRounds: matchesCount * 8, avgRank: (1.5 + matchesCount / 100).toFixed(3), bustingRate: 4.5, winRate: 24.8, dealInRate: 11.2,
      tsumoRate: 33.3, damaRate: 12.1, callRate: 28.4, riichiRate: 41.2, drawRate: 9.5, drawTenpaiRate: 52.3, avgWinScore: 7350, avgDealInScore: 5200,
      avgWinTurn: 9.5, mrRating: 'M3 (1200/2000)', mrLabel: '2026 賽季'
    },
    placements: { rank1: 15, rank2: 14, rank3: matchesCount - 29, total: matchesCount - 0 },
    recentRanks: ranks,
    radarStats: { atk: 8400, spd: 9.5, def: 11.2, luk: 18 },
    winStyles: { riichi: 20, dama: 8, fulo: 12 },
    dealInStyles: { riichi: 6, fulo: 9, menzen: 14 },
    dealInTargetStyles: { riichi: 10, fulo: 4, dama: 5 },
    frequentOpponents: [
      { accountId: 1002, nickname: 'LinkedMember', count: 18, rate: 45 },
      { accountId: 1004, nickname: 'Rival Four With A Rather Long Nickname Indeed', count: 12, rate: 30 },
      { accountId: 1001, nickname: 'FirstPlayer', count: 9, rate: 22.5 }
    ],
    majorHands: {
      biggestWin: { paipuId: 'p1', date: '2026-05-04', score: 48000, totalHan: 13, title: '役滿', yakus: [{ name: '四暗刻', han: 13, isYakuman: true, label: '役滿' }, { name: '立直', han: 1, isYakuman: false, label: '1 番' }] },
      biggestDealIn: { paipuId: 'p2', date: '2026-06-09', score: 24000, totalHan: 8, title: '倍滿', yakus: [{ name: '清一色', han: 6, isYakuman: false, label: '6 番' }] }
    },
    achievements: ACHIEVEMENTS
  }
}

const profile = (over: Record<string, unknown> = {}) => ({
  discord_id: MEMBER_ID, username: 'tanuki', global_name: 'Tanuki', server_nick: 'Tanuki San',
  avatar_url: 'https://cdn.discordapp.com/avatars/1/a.png', banner_url: null,
  account_created_at: '2020-03-15T00:00:00Z', joined_at: '2021-07-04T12:00:00Z', in_guild: true,
  boost: { is_boosting: false, since: null, historical_months: 0 }, wallet: { server_coins: 1200 },
  level: { level: 11, xp: 215, into_level: 15, per_level: 20 },
  mahjong: { account_id: ACCOUNT_ID, nickname: 'TargetPlayer', achievements: ACHIEVEMENTS },
  ...over
})

/** Stubs every API the two pages call. Returns the sanma requests seen (account id + query). */
async function stub(page: Page, opts: { mahjong?: unknown } = {}) {
  const sanma: { id: number, q: URLSearchParams }[] = []
  await page.route(/^https:\/\/([^/]+\.)?discordapp\.(com|net)\//, route =>
    route.fulfill({ status: 200, contentType: 'image/png', body: PNG, headers: { 'access-control-allow-origin': '*' } }))
  await page.route('**/api/auth/me', route => json(route, { authenticated: false, user: null }))
  await page.route('**/api/members/*/profile', route => json(route, profile('mahjong' in opts ? { mahjong: opts.mahjong } : {})))
  await page.route('**/api/mahjong/players', route => json(route, PLAYERS))
  await page.route('**/api/mahjong/me', route => json(route, { loggedIn: false, linked: false, player: null }))
  await page.route(/\/api\/mahjong\/players\/\d+\/sanma(\?.*)?$/, (route) => {
    const u = new URL(route.request().url())
    const id = Number(u.pathname.split('/')[4])
    sanma.push({ id, q: u.searchParams })
    return json(route, statsFor(id, u.searchParams))
  })
  return sanma
}

const push = (page: Page, path: string) =>
  page.evaluate(p => (window as unknown as { useNuxtApp: () => { $router: { push: (p: string) => Promise<void> } } }).useNuxtApp().$router.push(p), path)

async function openProfile(page: Page) {
  await page.goto('/')
  await hydrated(page)
  await push(page, `/profiles/${MEMBER_ID}`)
  await expect(page.getByRole('heading', { level: 1, name: 'Tanuki San' })).toBeVisible()
}
const mahjongTab = (page: Page) => page.getByRole('tab', { name: /雀魂 · Mahjong/ })
async function openMahjongTab(page: Page) {
  await mahjongTab(page).click()
  await expect(page.getByRole('heading', { name: SECTIONS[0] })).toBeVisible()
}
async function openSanma(page: Page, query = `?player=${ACCOUNT_ID}`) {
  await page.goto('/')
  await hydrated(page)
  await push(page, `/games/mahjongsoul/players/sanma${query}`)
  await expect(page.getByRole('heading', { name: SECTIONS[6] })).toBeVisible()
}
/** All six ECharts canvases are drawn (3 + 2 pies/radar + 1 line). */
const chartsDrawn = (page: Page) => expect.poll(() => page.locator('canvas').count()).toBe(6)

/** True when heading `a` comes before heading `b` in the DOM. */
const before = (page: Page, a: RegExp, b: RegExp) => page.evaluate(([x, y]) => {
  const hs = [...document.querySelectorAll('h2')]
  const ha = hs.find(h => new RegExp(x!).test(h.textContent ?? '')), hb = hs.find(h => new RegExp(y!).test(h.textContent ?? ''))
  return !!ha && !!hb && !!(ha.compareDocumentPosition(hb) & Node.DOCUMENT_POSITION_FOLLOWING)
}, [a.source, b.source])

const matches = (page: Page) => page.getByText(/記錄場數/).first()
const avgRank = (page: Page) => page.getByText('平均順位', { exact: true }).locator('xpath=following-sibling::div').first()
const last = <T>(a: T[]) => a[a.length - 1]!

test.describe('profile Mahjong tab: sanma stats', () => {
  test('PSS-01 achievements come first, then the filters and the seven sections; filters refetch with the right query', async ({ page }) => {
    const errors = watchErrors(page)
    const sanma = await stub(page)
    await test.step('open the profile and its Mahjong tab', async () => {
      await openProfile(page)
      await openMahjongTab(page)
    })
    await test.step('achievements card comes before the stats in the DOM', async () => {
      const panel = page.getByRole('tabpanel', { name: '雀魂 · Mahjong' })
      await expect(panel.getByRole('heading', { name: /榮譽與成就 · Achievements/ })).toBeVisible()
      await expect(panel.getByRole('link', { name: /三麻數據 · Sanma stats/ })).toHaveAttribute('href', `/games/mahjongsoul/players/sanma?player=${ACCOUNT_ID}`)
      expect(await before(page, /榮譽與成就/, /基礎戰績矩陣/)).toBe(true)
      expect(await before(page, /基礎戰績矩陣/, /極限戰局記錄/)).toBe(true)
    })
    await test.step('filters are visible and all seven sections render', async () => {
      for (const b of ['生涯全部', '近12個月', '2026全年', '2025全年', '2024全年', '2023全年']) await expect(page.getByRole('button', { name: b })).toBeVisible()
      await expect(page.getByLabel('起始月份')).toBeVisible()
      await expect(page.getByLabel('結束月份')).toBeVisible()
      await expect(page.getByRole('checkbox', { name: /排除邀請賽/ })).toBeVisible()
      await expect(page.getByRole('checkbox', { name: /排除分組/ })).toBeVisible()
      for (const h of SECTIONS) await expect(page.getByRole('heading', { name: h })).toBeVisible()
      await chartsDrawn(page)
    })
    await test.step('the first request is for the member account, with no filter', async () => {
      expect(sanma[0]!.id).toBe(ACCOUNT_ID)
      expect([...sanma[0]!.q.keys()]).toEqual([])
      await expect(matches(page)).toContainText('40')
      await expect(avgRank(page)).toHaveText('1.900')
    })
    await test.step('排除邀請賽 refetches with exclude_invitational=true and the numbers change', async () => {
      await page.getByRole('checkbox', { name: /排除邀請賽/ }).check()
      await expect(matches(page)).toContainText('28')
      expect(last(sanma).q.get('exclude_invitational')).toBe('true')
      expect(last(sanma).q.has('exclude_group')).toBe(false)
    })
    await test.step('排除分組 adds exclude_group=true', async () => {
      await page.getByRole('checkbox', { name: /排除分組/ }).check()
      await expect(matches(page)).toContainText('21')
      expect(last(sanma).q.get('exclude_group')).toBe('true')
      expect(last(sanma).q.get('exclude_invitational')).toBe('true')
    })
    await test.step('un-ticking both goes back to the unfiltered numbers', async () => {
      await page.getByRole('checkbox', { name: /排除邀請賽/ }).uncheck()
      await page.getByRole('checkbox', { name: /排除分組/ }).uncheck()
      await expect(matches(page)).toContainText('40')
    })
    await test.step('a year preset sends start and end', async () => {
      await page.getByRole('button', { name: '2025全年' }).click()
      await expect(matches(page)).toContainText('20')
      expect(last(sanma).q.get('start')).toBe('2025-01')
      expect(last(sanma).q.get('end')).toBe('2025-12')
    })
    await test.step('a custom start month is sent and 生涯全部 clears the range', async () => {
      await page.getByLabel('起始月份').fill('2024-03')
      await expect.poll(() => last(sanma).q.get('start')).toBe('2024-03')
      await page.getByRole('button', { name: '生涯全部' }).click()
      await expect(matches(page)).toContainText('40')
      expect([...last(sanma).q.keys()]).toEqual([])
    })
    expect(errors.filter(e => !/Failed to load resource/.test(e))).toEqual([])
  })

  test('PSS-02 clicking an opponent on the profile opens that player on the sanma page', async ({ page }) => {
    const sanma = await stub(page)
    await openProfile(page)
    await openMahjongTab(page)
    await page.getByRole('button', { name: /LinkedMember.*切換至該選手數據/ }).click()
    await expect(page).toHaveURL(/\/games\/mahjongsoul\/players\/sanma\?player=1002$/)
    await expect(page.getByRole('heading', { level: 1, name: 'LinkedMember' })).toBeVisible()
    await expect.poll(() => sanma.some(s => s.id === 1002)).toBe(true)
  })

  test('PSS-03 member without a Mahjong account never requests sanma stats', async ({ page }) => {
    const sanma = await stub(page, { mahjong: null })
    await openProfile(page)
    await expect(mahjongTab(page)).toHaveCount(0)
    expect(sanma).toEqual([])
  })
})

test.describe('lazy loading', () => {
  test('PSS-04 no sanma request and no echarts / SanmaStats script before the Mahjong tab is opened; both after', async ({ page }) => {
    const sanma = await stub(page)
    const scripts: string[] = []
    page.on('request', (r) => { if (r.resourceType() === 'script') scripts.push(r.url()) })
    const heavy = /echarts|zrender|vue-echarts|SanmaStats/i
    await test.step('open the profile (Overview tab)', async () => {
      await openProfile(page)
      await expect(page.getByRole('heading', { name: /基本資料/ })).toBeVisible()
    })
    await test.step('nothing heavy has been requested', async () => {
      expect(sanma).toEqual([])
      expect(scripts.filter(u => heavy.test(u))).toEqual([])
    })
    await test.step('open the Mahjong tab', () => openMahjongTab(page))
    await test.step('the sanma request and the chart scripts now exist', async () => {
      await expect.poll(() => sanma.length).toBeGreaterThanOrEqual(1)
      await expect.poll(() => scripts.filter(u => /SanmaStats/i.test(u)).length).toBeGreaterThanOrEqual(1)
      await expect.poll(() => scripts.filter(u => /echarts/i.test(u)).length).toBeGreaterThanOrEqual(1)
    })
    await test.step('switching tabs back and forth does not refetch', async () => {
      const n = sanma.length
      await page.getByRole('tab', { name: /總覽 · Overview/ }).click()
      await mahjongTab(page).click()
      await expect(page.getByRole('heading', { name: SECTIONS[0] })).toBeVisible()
      expect(sanma.length).toBe(n)
    })
  })
})

test.describe('sanma page', () => {
  test('PSS-05 still renders header, picker, seven sections and achievements after Major Hands; an opponent click switches player', async ({ page }) => {
    const errors = watchErrors(page)
    const sanma = await stub(page)
    await test.step('open the sanma page for TargetPlayer', () => openSanma(page))
    await test.step('header, picker and filters are on the page', async () => {
      await expect(page.getByRole('heading', { level: 1, name: 'TargetPlayer' })).toBeVisible()
      await expect(page.getByRole('button', { name: '選手 · Player' })).toContainText('TargetPlayer')
      await expect(page.getByRole('checkbox', { name: /排除邀請賽/ })).toBeVisible()
      await expect(page.getByRole('button', { name: '2025全年' })).toBeVisible()
    })
    await test.step('all seven sections and six charts render', async () => {
      for (const h of SECTIONS) await expect(page.getByRole('heading', { name: h })).toBeVisible()
      await chartsDrawn(page)
    })
    await test.step('achievements card is the last card, after Major Hands', async () => {
      await expect(page.getByRole('heading', { name: /榮譽與成就 · Achievements/ })).toBeVisible()
      await expect(page.getByText('2 項榮譽')).toBeVisible()
      expect(await before(page, /極限戰局記錄/, /榮譽與成就/)).toBe(true)
      await expect(page.getByRole('heading', { level: 2 }).last()).toHaveText(/榮譽與成就/)
    })
    await test.step('the dealt-in / win toggle changes the major hand', async () => {
      await expect(page.getByText('四暗刻')).toBeVisible()
      await page.getByRole('button', { name: /最近最大痛銃/ }).click()
      await expect(page.getByText('清一色')).toBeVisible()
    })
    await test.step('clicking an opponent switches the player and refetches for that id', async () => {
      await page.getByRole('button', { name: /LinkedMember.*切換至該選手數據/ }).click()
      await expect(page.getByRole('heading', { level: 1, name: 'LinkedMember' })).toBeVisible()
      await expect(page.getByRole('button', { name: '選手 · Player' })).toContainText('LinkedMember')
      expect(last(sanma).id).toBe(1002)
      await expect(matches(page)).toContainText('41')
    })
    await test.step('filters on the sanma page still refetch', async () => {
      await page.getByRole('checkbox', { name: /排除邀請賽/ }).check()
      await expect(matches(page)).toContainText('29')
      expect(last(sanma).q.get('exclude_invitational')).toBe('true')
    })
    expect(errors.filter(e => !/Failed to load resource/.test(e))).toEqual([])
  })

  test('PSS-06 no achievements data: the sanma page has no achievements card and ends with Major Hands', async ({ page }) => {
    await stub(page)
    await page.route(/\/api\/mahjong\/players\/\d+\/sanma(\?.*)?$/, route => json(route, { ...statsFor(ACCOUNT_ID, new URLSearchParams()), achievements: [] }))
    await openSanma(page)
    await expect(page.getByRole('heading', { name: /榮譽與成就/ })).toHaveCount(0)
    await expect(page.getByRole('heading', { level: 2 }).last()).toHaveText('極限戰局記錄 · Major Hands')
  })
})

// ---- layout: no sideways scroll, charts inside the viewport ----
async function chartsInside(page: Page) {
  const bad = await page.evaluate(() => [...document.querySelectorAll('canvas')]
    .map(c => c.getBoundingClientRect())
    .filter(r => r.width < 100 || r.right > window.innerWidth + 1 || r.left < -1).length)
  expect(bad, 'canvases clipped or collapsed').toBe(0)
}
async function openView(page: Page, view: 'profile' | 'sanma') {
  if (view === 'profile') { await openProfile(page); await openMahjongTab(page) } else await openSanma(page)
  await chartsDrawn(page)
}

test.describe('layout', () => {
  for (const view of ['profile', 'sanma'] as const) {
    test(`PSS-07 ${view}: no horizontal scroll and charts inside the viewport at the project's own viewport`, async ({ page }) => {
      await stub(page)
      await openView(page, view)
      await noHScroll(page)
      await chartsInside(page)
    })

    test(`PSS-08 ${view}: no horizontal scroll at 1280 and at 375, light and dark`, async ({ page, isMobile }) => {
      test.skip(isMobile, 'explicit widths; the phone project runs PSS-07 at its own width')
      await stub(page)
      await openView(page, view)
      for (const scheme of ['light', 'dark'] as const) {
        await page.emulateMedia({ colorScheme: scheme })
        for (const width of [1280, 375]) {
          await test.step(`${scheme} ${width}px`, async () => {
            await page.setViewportSize({ width, height: 800 })
            await chartsDrawn(page)
            // charts resize through a ResizeObserver, so the width may take a frame or two to settle after setViewportSize
            await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth), { message: 'page width settles to the viewport' }).toBeLessThanOrEqual(width)
            await noHScroll(page)
            await expect.poll(() => page.evaluate(() => [...document.querySelectorAll('canvas')].every(c => c.getBoundingClientRect().right <= window.innerWidth + 1))).toBe(true)
            await chartsInside(page)
          })
        }
      }
    })
  }
})

// ---- accessibility ----
const AXE_FILE = join(import.meta.dirname, 'a11y-violations.json')
function record(label: string, violations: { id: string, impact?: string | null, nodes: { target: unknown[] }[] }[]) {
  let all: Record<string, unknown> = {}
  try { all = JSON.parse(readFileSync(AXE_FILE, 'utf8')) } catch {}
  all[label] = violations.map(v => ({ id: v.id, impact: v.impact, count: v.nodes.length, example: v.nodes[0]?.target.join(' ') }))
  writeFileSync(AXE_FILE, JSON.stringify(all, null, 2))
}

test.describe('axe', () => {
  test.describe.configure({ mode: 'serial' }) // one worker, so the a11y-violations.json read-merge-write cannot race
  for (const scheme of ['light', 'dark'] as const) {
    test.describe(scheme, () => {
      test.use({ colorScheme: scheme })
      for (const view of ['profile', 'sanma'] as const) {
        test(`PSS-09 axe: ${view} stats, ${scheme}`, async ({ page, isMobile }) => {
          test.skip(isMobile, 'axe sweeps do not depend on the viewport and run once (desktop)')
          await stub(page)
          await openView(page, view)
          await expect(page.locator('html')).toHaveClass(scheme === 'dark' ? /dark/ : /^((?!dark).)*$/)
          const res = await new AxeBuilder({ page })
            .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
            // Nuxt DevTools floating button exists only on the dev server (not part of the site, absent in production builds)
            .exclude('nuxt-devtools-frame')
            .analyze()
          record(`${view}-${scheme}`, res.violations)
          const serious = res.violations.filter(v => v.impact === 'serious' || v.impact === 'critical')
            .map(v => `${v.id} (${v.impact}) x${v.nodes.length}: ${v.nodes[0]!.target.join(' ')}`)
          expect(serious).toEqual([])
        })
      }
    })
  }
})

// ---- screenshots (only with SHOTS=1; SHOTS_DIR picks the folder) ----
test.describe('screenshots', () => {
  test.skip(!process.env.SHOTS, 'set SHOTS=1')
  for (const view of ['profile', 'sanma'] as const) {
    test(`PSS-10 screenshots of the ${view} view`, async ({ page, isMobile }) => {
      test.skip(isMobile, 'explicit widths on the desktop project')
      const dir = process.env.SHOTS_DIR ?? 'test-results/profile-sanma-shots'
      mkdirSync(dir, { recursive: true })
      await stub(page)
      await openView(page, view)
      for (const scheme of ['light', 'dark'] as const) {
        await page.emulateMedia({ colorScheme: scheme })
        for (const [name, width] of [['desktop', 1280], ['phone', 375]] as const) {
          await page.setViewportSize({ width, height: 800 })
          await chartsDrawn(page)
          await page.waitForTimeout(600) // chart resize animation; screenshots only, never in assertions
          await page.screenshot({ path: join(dir, `profile-sanma-${view}-${scheme}-${name}.png`), fullPage: true })
        }
      }
    })
  }
})

