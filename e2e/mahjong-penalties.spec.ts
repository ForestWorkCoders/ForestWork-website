// Mahjong tournament Result tab: penalty notice rows between the leaderboard and the matches list (WL23a #362).
// Read-only. The notices are not live in production yet, so the posts API and the markdown file are MOCKED with page.route.
//
// SSR vs mocking: page.route cannot intercept requests the Nuxt server makes while rendering. The tournament page fetches
// its phases (page level) and the row component fetches the posts (useFetch) during SSR when the page is loaded directly,
// so a direct load would bake the real API answer into the HTML (and a local server without the service-role key answers 500
// for phases). Robust approach used here: load the Mahjong list page, then navigate CLIENT-SIDE with the Nuxt router to the
// tournament and click the Result tab (UTabs unmounts hidden tabs). Every fetch then runs in the browser, so the phases,
// posts and markdown mocks all apply, and the suite needs no database for these cases.
// Cases 1-3 (feature present) skip on production until the build with the feature is deployed; the PB2 case runs everywhere.
import type { Page } from '@playwright/test'
import { test, expect } from './fixtures'
import { firstTournament, get, isPreview, watchErrors, watchWrites } from './helpers'

const MONTHLY = '/games/mahjongsoul/tournaments/ce54da96-2df6-433c-a0c8-1c684041ef3e' // 2024 5月 monthly cup (issue #362)
const MD_URL = 'https://mock.test/posts/penalties/2024-05-22.md'
const TITLE = '賽事違規懲處公告: jkyoyoop'
const POST = { id: '00000000-0000-4000-8000-000000000001', kind: 'penalty', published_on: '2024-05-22', title: TITLE, content_url: MD_URL }
const MARKDOWN = [
  '## 裁決結果',
  '',
  '選手 jkyoyoop 於比賽中違規，依賽規處以扣分。',
  '',
  '- [對局一](https://game.maj-soul.com/1/?paipu=240520-aaaa-bbbb-cccc-111111111111)',
  '- [對局二](https://game.maj-soul.com/1/?paipu=240521-aaaa-bbbb-cccc-222222222222)',
  '',
  '![x](https://mock.test/evidence.png)'
].join('\n')

const onProd = () => !isPreview() // true on forestwork.vercel.app
const PROD_SKIP = 'feature not deployed to production yet (WL23a)'

/** Mock the posts API (and the markdown file) before any navigation. Returns the list of posts requests seen. */
async function mockPosts(page: Page, posts: unknown[]) {
  const seen: string[] = []
  await page.route('**/api/mahjong/tournaments/*/posts*', (route) => {
    seen.push(new URL(route.request().url()).pathname + new URL(route.request().url()).search)
    return route.fulfill({ json: posts })
  })
  await page.route(MD_URL, route => route.fulfill({ contentType: 'text/markdown; charset=utf-8', body: MARKDOWN }))
  return seen
}

/** Mock the phases API with one MAIN phase: a two-row leaderboard and one round of matches. */
async function mockPhases(page: Page) {
  const entrant = (name: string) => ({ name })
  const phase = {
    id: 'MAIN', title: '個人積分賽', stage: 'league', sides: 4, entrant: 'player', final: true,
    columns: [{ key: 'total', label: '總分', main: true }],
    groups: [{
      id: 'g1',
      standings: [{ rank: 1, entrant: entrant('玩家甲'), stats: { total: 30 } }, { rank: 2, entrant: entrant('玩家乙'), stats: { total: 10 } }],
      rounds: [{ id: 'r1', title: 'Round 1', matches: [{
        id: 'm1', url: 'https://game.maj-soul.com/1/?paipu=240501-aaaa-bbbb-cccc-000000000000',
        sides: [{ entrant: entrant('玩家甲'), score: 30000 }, { entrant: entrant('玩家乙'), score: 20000 }]
      }] }]
    }]
  }
  await page.route('**/api/mahjong/tournaments/*/phases*', route => route.fulfill({ json: [phase] }))
}

type NuxtWindow = { useNuxtApp?: () => { isHydrating: boolean, $router: { push: (to: string) => unknown } } }

/** List page (server-rendered), router push to the tournament, then the Result tab: all fetches run in the browser. */
async function openResultClientSide(page: Page, path: string) {
  await mockPhases(page)
  await page.goto('/games/mahjongsoul')
  await expect(page.getByRole('heading', { name: '雀魂麻將 · Mahjong Soul' })).toBeVisible()
  await page.waitForFunction(() => {
    const n = (window as NuxtWindow).useNuxtApp
    return !!n && !n().isHydrating
  })
  // A push issued while hydration settles can be dropped: retry until the URL changes
  await expect(async () => {
    await page.evaluate(to => (window as NuxtWindow).useNuxtApp!().$router.push(to), path)
    await expect(page).toHaveURL(new RegExp(`${path}`), { timeout: 3_000 })
  }).toPass({ timeout: 20_000 })
  await page.getByRole('tab', { name: '賽事結果 · Result' }).click()
  await expect(page.getByRole('heading', { name: /對局紀錄/ })).toBeVisible()
}

const row = (page: Page) => page.locator('main details')

test.describe('mahjong penalty notices (mocked)', () => {
  test.beforeEach(() => {
    test.skip(onProd(), PROD_SKIP)
  })

  test('MJP-01 result tab order: rule alert, leaderboard, collapsed penalty row, Matches heading', async ({ page }) => {
    const writes = watchWrites(page)
    const posts = await mockPosts(page, [POST])
    await openResultClientSide(page, MONTHLY)
    await expect(row(page)).toHaveCount(1)
    const details = row(page).first()
    await expect(details).toBeVisible()
    await expect(details).not.toHaveAttribute('open', /.*/)
    await expect(details.locator('summary')).toContainText(`2024-05-22 · ${TITLE}`)
    expect(posts.some(p => p.includes('/posts?kind=penalty'))).toBe(true)

    const order = await page.evaluate(() => {
      const q = (s: string) => document.querySelector(s)!
      const alert = [...document.querySelectorAll('main *')].find(e => e.children.length === 0 && e.textContent?.trim() === '排名規則說明')!
      const table = q('main table')
      const det = q('main details')
      const matches = [...document.querySelectorAll('main h1,main h2,main h3,main h4')].find(e => /對局紀錄/.test(e.textContent ?? ''))!
      const before = (a: Element, b: Element) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)
      return { alertBeforeTable: before(alert, table), tableBeforeRow: before(table, det), rowBeforeMatches: before(det, matches), rowInTable: table.contains(det) }
    })
    expect(order).toEqual({ alertBeforeTable: true, tableBeforeRow: true, rowBeforeMatches: true, rowInTable: false })
    expect(writes).toEqual([])
  })

  test('MJP-02 expanding a row shows the ruling and its replay links, and renders no image', async ({ page }) => {
    const errors = watchErrors(page)
    await mockPosts(page, [POST])
    await openResultClientSide(page, MONTHLY)
    const details = row(page).first()
    await details.locator('summary').click()
    await expect(details).toHaveAttribute('open', '')
    await expect(details.getByRole('heading', { name: '裁決結果' })).toBeVisible()
    await expect(details.getByText('選手 jkyoyoop 於比賽中違規')).toBeVisible()
    const links = details.locator('a[href*="game.maj-soul.com"][href*="paipu="]')
    await expect(links).toHaveCount(2)
    await expect(page.locator('main details img, main details [src*="evidence.png"]')).toHaveCount(0)
    expect(errors.filter(e => !/mock\.test/.test(e))).toEqual([])
  })

  test('MJP-03 no posts: no row and no empty wrapper; the leaderboard is followed directly by the Matches section', async ({ page }) => {
    await mockPosts(page, [])
    await openResultClientSide(page, MONTHLY)
    await expect(page.getByRole('table').first()).toBeVisible()
    await expect(row(page)).toHaveCount(0)
    const gap = await page.evaluate(() => {
      const table = document.querySelector('main table')!
      const matches = [...document.querySelectorAll('main h1,main h2,main h3,main h4')].find(e => /對局紀錄/.test(e.textContent ?? ''))!
      // Climb both to children of the same group container; they must be adjacent siblings (no empty block between).
      const group = [...document.querySelectorAll('main div')].filter(d => d.contains(table) && d.contains(matches) && [...d.children].some(c => c.contains(table)) && [...d.children].some(c => c.contains(matches)) && ![...d.children].some(c => c.contains(table) && c.contains(matches))).at(-1)!
      const kids = [...group.children]
      const ti = kids.findIndex(c => c.contains(table))
      const mi = kids.findIndex(c => c.contains(matches))
      return { between: mi - ti - 1, empties: kids.filter(c => c.children.length === 0 && !c.textContent?.trim()).length }
    })
    expect(gap).toEqual({ between: 0, empties: 0 })
  })
})

test('MJP-04 PB2 result tab has no penalty row and never requests the posts API', async ({ page }) => {
  const requests: string[] = []
  page.on('request', (r) => {
    if (r.url().includes('/posts')) requests.push(r.url())
  })
  const t = await firstTournament(page.request, 'plazmaburst')
  await page.goto(`${t}?tab=result`)
  await expect(page.locator('a[href*="/matches/"]').first()).toBeVisible()
  await expect(page.locator('main details')).toHaveCount(0)
  expect(requests).toEqual([])
})

test.describe('posts endpoint contract', () => {
  test.beforeEach(() => {
    test.skip(onProd(), 'endpoint not deployed yet (WL23a)')
  })

  test('MJP-05 invalid kind is 400 and a non-UUID tournament id is 200 with an empty list', async ({ request }) => {
    expect((await get(request, `${MONTHLY.replace('/games/mahjongsoul/tournaments/', '/api/mahjong/tournaments/')}/posts?kind=bogus`)).status()).toBe(400)
    const res = await get(request, '/api/mahjong/tournaments/not-a-uuid/posts')
    expect(res.status()).toBe(200)
    expect(await res.json()).toEqual([])
  })
})
