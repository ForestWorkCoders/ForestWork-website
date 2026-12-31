// Shared helpers. The suite is READ-ONLY: nothing here may POST, log in or submit anything. The one exception is the
// `*.write.spec.ts` files, which run only through `pnpm e2e:local` (see e2e/writeGuard.ts) and use e2e/write-fixtures.ts and e2e/session.ts.
import { expect, test, type APIRequestContext, type Page } from '@playwright/test'

export const DISCORD_SERVER = 'discord.com/servers/510192195509157909'
// Vercel analytics scripts only load on Vercel; local/preview builds 404 them. Unrelated to the page under test.
const analytics = /_vercel\/(insights|speed-insights)/

// What the tests read off `window` inside page.evaluate.
declare global {
  interface Window {
    __copied: string[]
    useNuxtApp: () => { isHydrating: boolean, $router: { push: (to: string) => Promise<unknown> } }
  }
}

/** Replace clipboard.writeText before the page runs, so no copy button can touch the real clipboard. */
export async function stubClipboard(page: Page) {
  await page.addInitScript(() => {
    ;window.__copied = []
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async (t: string) => { window.__copied.push(t) } }
    })
  })
}

/** Waits until Nuxt has hydrated the page. SSR HTML is visible and fillable before then, but its event handlers are not attached yet, so a keypress or click made earlier is silently lost. */
export async function hydrated(page: Page) {
  await page.waitForFunction(() => window.useNuxtApp?.().isHydrating === false)
}

/** Collects uncaught errors and console errors (analytics noise skipped, and the one resource a spec breaks on purpose). */
export function watchErrors(page: Page, brokenUrl?: string) {
  const errors: string[] = []
  page.on('pageerror', e => errors.push(`pageerror: ${e.message}`))
  page.on('console', (m) => {
    if (m.type() !== 'error' || analytics.test(m.text()) || analytics.test(m.location().url) || m.location().url === brokenUrl) return
    errors.push(`console: ${m.text()}`)
  })
  return errors
}

/** Non-GET/HEAD requests the page sends to the site under test. Third-party hosts are not ours to judge (Vercel's preview toolbar POSTs to vercel.live). */
export function watchWrites(page: Page) {
  const own = new URL(test.info().project.use.baseURL!).origin
  const writes: string[] = []
  page.on('request', (r) => {
    const u = new URL(r.url())
    if (u.origin === own && r.method() !== 'GET' && r.method() !== 'HEAD') writes.push(`${r.method()} ${u.pathname}`)
  })
  return writes
}

/** True on Vercel preview/staging deployments, which are noindex and so serve an empty sitemap. Production is forestwork.vercel.app (site.url in nuxt.config.ts). */
export function isPreview() {
  return new URL(test.info().project.use.baseURL!).host !== 'forestwork.vercel.app'
}

/** True when the suite runs against this machine (pnpm e2e:local): no Vercel edge, so no /_vercel/* scripts. */
export function isLocal() {
  return ['localhost', '127.0.0.1', '[::1]'].includes(new URL(test.info().project.use.baseURL!).hostname)
}

export async function noHScroll(page: Page, soft = false) {
  // clientWidth, not innerWidth: a phone (isMobile) widens innerWidth to fit the overflow
  const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }))
  ;(soft ? expect.soft : expect)(m.sw, `scrollWidth ${m.sw} vs clientWidth ${m.cw}`).toBeLessThanOrEqual(m.cw)
}

type GetOpts = Parameters<APIRequestContext['get']>[1]
/** GET that retries only on socket-level errors (connect timeouts, a request that hangs past 12 s); HTTP statuses are never retried. */
export async function get(request: APIRequestContext, path: string, opts?: GetOpts) {
  for (let i = 0; ; i++) {
    try {
      return await request.get(path, { timeout: 12_000, ...opts })
    } catch (e) {
      if (i >= 2) throw e
    }
  }
}

/** Server-rendered HTML of a path (plain GET). */
export async function html(request: APIRequestContext, path: string) {
  const res = await get(request, path)
  expect(res.status(), path).toBe(200)
  return res.text()
}

/** Tournament paths listed on a game page (newest first, unique), read from the SSR HTML so no IDs are hard-coded. */
export async function tournamentPaths(request: APIRequestContext, game: 'mahjongsoul' | 'plazmaburst') {
  const all = (await html(request, `/games/${game}`)).match(new RegExp(`/games/${game}/tournaments/[0-9a-f-]{36}`, 'g')) ?? []
  expect(all.length, `no tournament link on /games/${game}`).toBeGreaterThan(0)
  return [...new Set(all)]
}

/** First tournament (newest) listed on a game page. */
export async function firstTournament(request: APIRequestContext, game: 'mahjongsoul' | 'plazmaburst') {
  return (await tournamentPaths(request, game))[0]!
}

/** Match links on the page that point at a match with recorded games (the match page hides the player tables when it has none). */
async function pb2MatchWithGames(page: Page) {
  const links = page.locator('a[href*="/matches/"]')
  await expect(links.first()).toBeVisible()
  for (const href of new Set(await links.evaluateAll(as => as.map(a => a.getAttribute('href')!)))) {
    const res = await page.request.get(`/api${href.replace('/games', '')}`)
    if (res.ok() && (await res.json()).games?.length) return href
  }
  return null
}

/** First PB2 match on the tournament's Result tab that has games. The tab opens on the Playoffs bracket; the group-stage matches sit behind the Group Stage button. */
export async function firstPb2Match(page: Page) {
  const t = await firstTournament(page.request, 'plazmaburst')
  await page.goto(`${t}?tab=result`)
  const found = await pb2MatchWithGames(page)
  if (found) return found
  await page.getByRole('button', { name: '小組賽 · Group Stage' }).click()
  const grouped = await pb2MatchWithGames(page)
  expect(grouped, `no PB2 match with games on ${t}?tab=result`).not.toBeNull()
  return grouped!
}

/** All <loc> paths in the sitemap. */
export async function sitemapPaths(request: APIRequestContext) {
  const xml = await (await get(request, '/sitemap.xml')).text()
  return [...xml.matchAll(/<loc>https?:\/\/[^/]+([^<]*)<\/loc>/g)].map(m => m[1] || '/')
}

/** Pages every sweep visits. Paths only; never an ID. */
export const PUBLIC_PAGES = [
  '/', '/brand', '/tools/giveaway', '/games/ctf', '/games/garticphone', '/games/minecraftsmp',
  '/games/mahjongsoul', '/games/mahjongsoul/rules', '/games/mahjongsoul/how-to',
  '/games/plazmaburst', '/games/plazmaburst/rules', '/activities/skill-test',
  '/games/minecraftuhc/rules'
]

/** The UHC tournaments of supabase/seed/90_uhc.sql: code -> uuid */
export const UHC_SEED: Record<string, string> = Object.fromEntries(Object.entries({
  'test-muhc-1': 1, 'test-muhc-2': 2, 'test-muhc-3': 3, 'test-muhc-4': 4, 'test-muhc-5': 5, 'test-muhc-6': 6,
  'test-linjian-1': 11, 'test-linjian-2': 12, 'test-xingta-1': 21
}).map(([code, n]) => [code, `00000000-0000-4000-9000-${String(n).padStart(12, '0')}`]))

/** "test-muhc-1?tab=vods" -> the same address by uuid; anything else unchanged */
export const uhcSeedPath = (path: string) => path.replace(/^[a-z0-9-]+/, code => UHC_SEED[code] ?? code)
