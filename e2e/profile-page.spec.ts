// Member profile page /profiles/[id] (WL14d, #357; Mahjong tab WL14e, #358). Date: 2026-12-11.
// Dev URL: BASE_URL=http://127.0.0.1:3100 (a local dev server started with DUMMY env only; never prod).
// Scenarios: public view of another member, own view (keys tab, copy, redeem link, empty, error + retry, lazy fetch),
//   signed out, left member badge, 404 / 400 not-found, phone no-horizontal-scroll, robots noindex, direct-load does not crash.
//   WL14e Mahjong tab: visitor sees Overview + Mahjong (achievements in API order, tournament links, sanma ?player= link,
//   trophy fallback for a broken icon), zero achievements empty state, member without Mahjong = no tab / no tab bar,
//   owner tab order Overview, Mahjong, My keys (and without Mahjong Overview, My keys), phone no-horizontal-scroll, light + dark.
//   Level card (XP awards): 1234 XP -> Lv. 62 at 70%, 0 XP, boundary 20 XP, dark mode, phone no-overflow, axe light + dark, screenshots.
// Preconditions: none. Every API call (/api/members/*/profile, /api/members/me/keys, /api/auth/me) and every image host
//   is stubbed with page.route, so the run touches no database, Discord or Steam.
// Navigation is CLIENT-SIDE (load "/", then router.push) because useFetch on a direct load runs inside the dev server,
//   where page.route cannot intercept it.
import { mkdirSync } from 'node:fs'
import AxeBuilder from '@axe-core/playwright'
import type { Page, Route } from '@playwright/test'
import { test, expect } from './fixtures'
import { hydrated, noHScroll, watchErrors } from './helpers'

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==', 'base64')
const SHOTS = 'docs/qa/screenshots'

const OWNER_ID = '1465040547584212994'
const OTHER_ID = '1465040547584212995'
const LEFT_ID = '1465040547584212996'

const profile = (over: Record<string, unknown> = {}) => ({
  discord_id: OWNER_ID,
  username: 'forest_fan',
  global_name: 'Forest Fan',
  server_nick: 'Tree Keeper',
  avatar_url: 'https://cdn.discordapp.com/avatars/1/a.png',
  banner_url: 'https://cdn.discordapp.com/banners/1/b.png',
  account_created_at: '2020-03-15T00:00:00Z',
  joined_at: '2021-07-04T12:00:00Z',
  in_guild: true,
  boost: { is_boosting: true, since: '2022-01-02T00:00:00Z', historical_months: 3 },
  wallet: { server_coins: 12345 },
  level: { level: 11, xp: 215, into_level: 15, per_level: 20 },
  mahjong: null,
  // Private fields the real API never returns; if the page ever rendered them these values would show up.
  reputation: 987654, twitch: 'secret_twitch_name', forest: 424242,
  ...over
})

const KEYS = [
  { game_name: 'Hollow Grove', steam_app_id: 123456, steam_key: 'AAAAA-BBBBB-CCCCC', sent_at: '2024-05-06T00:00:00Z', redeemed_at: null },
  { game_name: 'Moss & Stone', steam_app_id: null, steam_key: 'ZZZZZ-YYYYY&XXXXX', sent_at: null, redeemed_at: '2024-06-07T00:00:00Z' }
]

type Me = { authenticated: boolean, user: { id: string, username: string, global_name: string | null, avatar: string | null } | null }
const signedInAs = (id: string): Me => ({ authenticated: true, user: { id, username: 'someone', global_name: 'Someone', avatar: null } })
const signedOut: Me = { authenticated: false, user: null }

interface Stubs {
  me?: Me
  profiles?: Record<string, { status?: number, body?: unknown }>
  keys?: (n: number) => { status?: number, body?: unknown }
}

const json = (route: Route, status: number, body: unknown) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })

/** Stubs the three APIs and the external image hosts. Returns the list of keys requests made. */
async function stub(page: Page, s: Stubs = {}) {
  const keyRequests: string[] = []
  await page.route(/^https:\/\/([^/]+\.)?(discordapp\.com|discordapp\.net|steamstatic\.com|steampowered\.com)\//, route =>
    route.fulfill({ status: 200, contentType: 'image/png', body: PNG, headers: { 'access-control-allow-origin': '*' } }))
  // A host that fails like an unreachable icon CDN, to exercise the trophy fallback.
  await page.route(/^https:\/\/broken\.example\.invalid\//, route => route.abort())
  await page.route('**/api/auth/me', route => json(route, 200, s.me ?? signedOut))
  await page.route('**/api/members/*/profile', (route) => {
    const id = decodeURIComponent(new URL(route.request().url()).pathname.split('/')[3])
    const hit = s.profiles?.[id]
    if (hit) return json(route, hit.status ?? 200, hit.body ?? {})
    return json(route, 404, { statusCode: 404, statusMessage: 'Not found' })
  })
  await page.route('**/api/members/me/keys', (route) => {
    keyRequests.push(route.request().url())
    const r = s.keys?.(keyRequests.length) ?? { body: [] }
    return json(route, r.status ?? 200, r.body)
  })
  return keyRequests
}

/** Loads "/" then moves to the profile with the Nuxt router, so the profile fetch runs in the browser (mockable). */
async function openProfile(page: Page, id: string) {
  const auth = page.waitForResponse('**/api/auth/me')
  await page.goto('/')
  await hydrated(page)
  await auth
  await page.evaluate(path => (window as unknown as { useNuxtApp: () => { $router: { push: (p: string) => Promise<void> } } }).useNuxtApp().$router.push(path), `/profiles/${id}`)
  await expect(page).toHaveURL(new RegExp(`/profiles/${id}$`))
}

const shot = async (page: Page, name: string) => {
  mkdirSync(SHOTS, { recursive: true })
  await page.screenshot({ path: `${SHOTS}/${name}-${test.info().project.name}.png`, fullPage: true })
}
const mahjongTab = (page: Page) => page.getByRole('tab', { name: /雀魂 · Mahjong/ })

const ACCOUNT_ID = 11112222
const ACHIEVEMENTS = [
  { title: 'Champion', tournamentId: 'aaaaaaaa-0000-4000-8000-000000000003', tournamentTitle: 'Moss Cup III', date: '2026-03-01', iconUrl: 'https://cdn.discordapp.com/icons/ok.png' },
  { title: 'Runner-up', tournamentId: 'aaaaaaaa-0000-4000-8000-000000000002', tournamentTitle: 'Fern Open', date: '2025-09-14', iconUrl: 'https://broken.example.invalid/missing.png' },
  { title: 'Finalist', tournamentId: 'aaaaaaaa-0000-4000-8000-000000000001', tournamentTitle: 'Pine Invitational', date: '2024-12-02', iconUrl: null }
]
const mahjong = (achievements: unknown[] = ACHIEVEMENTS) => ({ account_id: ACCOUNT_ID, nickname: 'TanukiSan', achievements })
const keysTab = (page: Page) => page.getByRole('tab', { name: /My keys/ })

test.describe('profile page', () => {
  test('PROF-01 public view of another member shows banner, names, dates and server coins only', async ({ page }) => {
    const errors = watchErrors(page)
    await stub(page, { me: signedInAs(OTHER_ID), profiles: { [OWNER_ID]: { body: profile() } } })

    await test.step('open the profile by client-side navigation', () => openProfile(page, OWNER_ID))

    await test.step('header shows nick, display name and @username', async () => {
      await expect(page.getByRole('heading', { level: 1, name: 'Tree Keeper' })).toBeVisible()
      await expect(page.getByText('Forest Fan', { exact: true })).toBeVisible()
      await expect(page.getByText('@forest_fan')).toBeVisible()
    })
    await test.step('banner image is the member banner', async () => {
      await expect(page.locator('main img[src="https://cdn.discordapp.com/banners/1/b.png"]')).toBeVisible()
    })
    await test.step('overview cards show dates and the coin balance', async () => {
      await expect(page.getByRole('heading', { name: /基本資料/ })).toBeVisible()
      await expect(page.getByText('2020年3月15日').first()).toBeVisible()
      await expect(page.getByText('2021年7月4日').first()).toBeVisible()
      await expect(page.getByText('加成中 · 2022年1月2日')).toBeVisible()
      await expect(page.getByText('鷹國幣')).toBeVisible()
      await expect(page.getByText('12,345')).toBeVisible()
    })
    await test.step('no private wallet or progress values appear', async () => {
      const text = await page.locator('main').innerText()
      for (const secret of ['987654', '987,654', 'secret_twitch_name', '424242', '424,242']) {
        expect(text, secret).not.toContain(secret)
      }
    })
    await test.step('no tab row at all for a different signed-in user (one tab = no tab bar)', async () => {
      await expect(page.getByRole('tablist')).toHaveCount(0)
      await expect(page.getByRole('heading', { name: /Details/ })).toBeVisible()
      await expect(keysTab(page)).toHaveCount(0)
    })
    await test.step('screenshot light', async () => {
      await page.emulateMedia({ colorScheme: 'light' })
      await shot(page, 'public-light')
    })
    await test.step('screenshot dark', async () => {
      await page.emulateMedia({ colorScheme: 'dark' })
      await expect(page.locator('html')).toHaveClass(/dark/)
      await shot(page, 'public-dark')
    })
    expect(errors).toEqual([])
  })

  test('PROF-02 falls back to the gradient banner when there is no banner and shows username only when nameless', async ({ page }) => {
    await stub(page, { profiles: { [OWNER_ID]: { body: profile({ banner_url: null, server_nick: null, global_name: null }) } } })
    await openProfile(page, OWNER_ID)
    await expect(page.getByRole('heading', { level: 1, name: 'forest_fan' })).toBeVisible()
    await expect(page.locator('main img[src="/brand/svg/logo-white.svg"]')).toBeAttached()
    await expect(page.locator('main img[src*="/banners/"]')).toHaveCount(0)
  })

  test('PROF-03 own view: keys are not requested until the tab is opened, then rows render with copy and redeem', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    const keyRequests = await stub(page, { me: signedInAs(OWNER_ID), profiles: { [OWNER_ID]: { body: profile() } }, keys: () => ({ body: KEYS }) })

    await test.step('open own profile; the My keys tab appears', async () => {
      await openProfile(page, OWNER_ID)
      await expect(page.getByRole('heading', { level: 1, name: 'Tree Keeper' })).toBeVisible()
      await expect(page.getByRole('tablist')).toBeVisible()
      await expect(keysTab(page)).toBeVisible()
    })
    await test.step('keys endpoint has not been requested yet', async () => {
      expect(keyRequests).toEqual([])
    })
    await test.step('open the tab: rows with full key text', async () => {
      const keysResponse = page.waitForResponse('**/api/members/me/keys')
      await keysTab(page).click()
      await keysResponse
      await expect(page.getByRole('heading', { level: 3, name: 'Hollow Grove' })).toBeVisible()
      await expect(page.getByText('AAAAA-BBBBB-CCCCC', { exact: true })).toBeVisible()
      await expect(page.getByRole('heading', { level: 3, name: 'Moss & Stone' })).toBeVisible()
      await expect(page.getByText('ZZZZZ-YYYYY&XXXXX', { exact: true })).toBeVisible()
      await expect(page.getByText('尚未兌換')).toBeVisible()
      expect(keyRequests).toHaveLength(1)
    })
    await test.step('Redeem links point at Steam, encoded, in a new tab with noopener', async () => {
      const links = page.getByRole('link', { name: /Redeem on Steam/ })
      await expect(links).toHaveCount(2)
      await expect(links.nth(0)).toHaveAttribute('href', 'https://store.steampowered.com/account/registerkey?key=AAAAA-BBBBB-CCCCC')
      await expect(links.nth(1)).toHaveAttribute('href', `https://store.steampowered.com/account/registerkey?key=${encodeURIComponent('ZZZZZ-YYYYY&XXXXX')}`)
      for (const i of [0, 1]) {
        await expect(links.nth(i)).toHaveAttribute('target', '_blank')
        await expect(links.nth(i)).toHaveAttribute('rel', /noopener/)
      }
    })
    await test.step('Copy puts the key on the clipboard and shows feedback', async () => {
      const copy = page.getByRole('button', { name: /複製 · Copy/ }).first()
      await copy.click()
      await expect(page.getByRole('button', { name: /已複製 · Copied/ })).toBeVisible()
      expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('AAAAA-BBBBB-CCCCC')
    })
    await test.step('screenshots', async () => {
      await page.emulateMedia({ colorScheme: 'light' })
      await shot(page, 'keys-light')
      await page.emulateMedia({ colorScheme: 'dark' })
      await shot(page, 'keys-dark')
    })
  })

  test('PROF-04 own view: empty keys list shows the empty state', async ({ page }) => {
    await stub(page, { me: signedInAs(OWNER_ID), profiles: { [OWNER_ID]: { body: profile() } }, keys: () => ({ body: [] }) })
    await openProfile(page, OWNER_ID)
    await keysTab(page).click()
    await expect(page.getByText('還沒有金鑰 · No keys yet')).toBeVisible()
  })

  test('PROF-05 own view: a keys error shows an alert and Retry loads the list', async ({ page }) => {
    const keyRequests = await stub(page, {
      me: signedInAs(OWNER_ID),
      profiles: { [OWNER_ID]: { body: profile() } },
      keys: n => (n <= 2 ? { status: 503, body: { statusCode: 500 } } : { body: KEYS })
    })
    await openProfile(page, OWNER_ID)
    await keysTab(page).click()
    await expect(page.getByText('無法載入金鑰 · Could not load your keys')).toBeVisible()
    await page.getByRole('button', { name: /重試 · Retry/ }).click()
    await expect(page.getByText('AAAAA-BBBBB-CCCCC', { exact: true })).toBeVisible()
    expect(keyRequests).toHaveLength(3) // ofetch retries a failed GET once, then the Retry click
  })

  test('PROF-06 signed out on a profile id: no keys tab and no keys request', async ({ page }) => {
    const keyRequests = await stub(page, { me: signedOut, profiles: { [OWNER_ID]: { body: profile() } } })
    await openProfile(page, OWNER_ID)
    await expect(page.getByRole('heading', { level: 1, name: 'Tree Keeper' })).toBeVisible()
    await expect(page.getByRole('tablist')).toHaveCount(0)
    await expect(page.getByRole('heading', { name: /Details/ })).toBeVisible()
    await expect(keysTab(page)).toHaveCount(0)
    expect(keyRequests).toEqual([])
  })

  test('PROF-07 a member who left shows the badge and the page', async ({ page }) => {
    await stub(page, { profiles: { [LEFT_ID]: { body: profile({ discord_id: LEFT_ID, in_guild: false, boost: { is_boosting: false, since: null, historical_months: 0 } }) } } })
    await openProfile(page, LEFT_ID)
    await expect(page.getByText('已離開伺服器 · Left the server')).toBeVisible()
    await expect(page.getByRole('heading', { level: 1, name: 'Tree Keeper' })).toBeVisible()
    await expect(page.getByText('鷹國幣')).toBeVisible()
  })

  test('PROF-08 unknown member (404) and invalid id (400) show the not-found page with a way home', async ({ page }) => {
    test.setTimeout(90_000)
    await stub(page, { profiles: { '1465040547584219999': { status: 404, body: { statusCode: 404 } }, 'not-an-id': { status: 400, body: { statusCode: 400 } } } })
    for (const id of ['1465040547584219999', 'not-an-id']) {
      await test.step(`id ${id}`, async () => {
        await openProfile(page, id)
        await expect(page.getByRole('heading', { level: 1, name: /找不到這位成員 · Member not found/ })).toBeVisible()
        await expect(page.getByRole('link', { name: /回首頁 · Back home/ })).toHaveAttribute('href', '/')
      })
    }
    await page.getByRole('link', { name: /回首頁 · Back home/ }).click()
    // The home page's own data fetches go to the dummy backend and retry before failing, so give the client navigation time.
    await expect(page).toHaveURL(/\/$/, { timeout: 30_000 })
  })

  test('PROF-09 no horizontal scroll on the public and own views (long names, long keys)', async ({ page }) => {
    await stub(page, {
      me: signedInAs(OWNER_ID),
      profiles: {
        [OWNER_ID]: { body: profile({ server_nick: 'A very long server nickname that keeps going and going', username: 'u'.repeat(32) }) },
        [OTHER_ID]: { body: profile({ discord_id: OTHER_ID }) }
      },
      keys: () => ({ body: [{ ...KEYS[0], game_name: 'An extremely long game title for a very small phone screen indeed', steam_key: 'K'.repeat(60) }] })
    })
    await test.step('public view', async () => {
      await openProfile(page, OTHER_ID)
      await expect(page.getByRole('heading', { level: 1, name: 'Tree Keeper' })).toBeVisible()
      await noHScroll(page)
    })
    await test.step('own view, overview and keys tab', async () => {
      await page.evaluate(() => (window as unknown as { useNuxtApp: () => { $router: { push: (p: string) => Promise<void> } } }).useNuxtApp().$router.push(`/profiles/${'1465040547584212994'}`))
      await expect(page.getByRole('heading', { level: 1, name: /A very long server nickname/ })).toBeVisible()
      await noHScroll(page)
      await keysTab(page).click()
      await expect(page.getByRole('heading', { level: 3, name: /extremely long game title/ })).toBeVisible()
      await noHScroll(page)
    })
  })

  test('PROF-10 robots meta is noindex, nofollow', async ({ page }) => {
    await stub(page, { profiles: { [OWNER_ID]: { body: profile() } } })
    await openProfile(page, OWNER_ID)
    await expect(page.getByRole('heading', { level: 1, name: 'Tree Keeper' })).toBeVisible()
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/)
  })

  test('PROF-11 direct load does not crash (profile UI or an error / not-found UI, never a blank page)', async ({ page }) => {
    // The server-side fetch is outside page.route's reach, so the outcome depends on the backend: assert only that something sensible renders.
    await stub(page)
    await page.goto(`/profiles/${OWNER_ID}`)
    await expect(
      page.getByRole('heading', { level: 1 }).or(page.getByText('無法載入檔案 · Could not load the profile'))
    ).toBeVisible()
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/)
  })

  test('PROF-12 visitor: Mahjong tab lists achievements in order with tournament links, sanma link and trophy fallback', async ({ page }) => {
    const errors = watchErrors(page)
    await stub(page, { me: signedOut, profiles: { [OTHER_ID]: { body: profile({ discord_id: OTHER_ID, mahjong: mahjong() }) } } })
    await openProfile(page, OTHER_ID)

    await test.step('tab bar shows Overview and Mahjong, no My keys', async () => {
      await expect(page.getByRole('tablist')).toBeVisible()
      await expect(page.getByRole('tab')).toHaveText([/總覽 · Overview/, /雀魂 · Mahjong/])
      await expect(keysTab(page)).toHaveCount(0)
    })
    await test.step('open the Mahjong tab', async () => {
      await mahjongTab(page).click()
      await expect(page.getByRole('heading', { name: /榮譽與成就 · Achievements/ })).toBeVisible()
      await expect(page.getByText('3 項榮譽')).toBeVisible()
      await expect(page.getByText('TanukiSan')).toBeVisible()
    })
    const panel = page.getByRole('tabpanel', { name: '雀魂 · Mahjong' })
    await test.step('achievements are in the given order with title, tournament link and date', async () => {
      const links = panel.getByRole('link', { name: /Moss Cup III|Fern Open|Pine Invitational/ })
      await expect(links).toHaveText(['Moss Cup III', 'Fern Open', 'Pine Invitational'])
      await expect(links.nth(0)).toHaveAttribute('href', `/games/mahjongsoul/tournaments/${ACHIEVEMENTS[0]!.tournamentId}`)
      await expect(links.nth(1)).toHaveAttribute('href', `/games/mahjongsoul/tournaments/${ACHIEVEMENTS[1]!.tournamentId}`)
      await expect(links.nth(2)).toHaveAttribute('href', `/games/mahjongsoul/tournaments/${ACHIEVEMENTS[2]!.tournamentId}`)
      for (const a of ACHIEVEMENTS) {
        await expect(panel.getByText(a.title, { exact: true })).toBeVisible()
        await expect(panel.getByText(a.date, { exact: true })).toBeVisible()
      }
    })
    await test.step('Sanma stats link carries ?player=<account_id>', async () => {
      await expect(panel.getByRole('link', { name: /三麻數據 · Sanma stats/ })).toHaveAttribute('href', `/games/mahjongsoul/players/sanma?player=${ACCOUNT_ID}`)
    })
    await test.step('working icon renders as an image, broken or missing icon falls back to the trophy', async () => {
      await expect(panel.locator('img[src="https://cdn.discordapp.com/icons/ok.png"]')).toBeVisible()
      await expect(panel.locator('img[src*="broken.example.invalid"]')).toHaveCount(0) // removed after the error event
      await expect(panel.locator('.i-lucide\\:trophy, [class*="i-lucide-trophy"]')).toHaveCount(2)
    })
    await test.step('Overview is hidden while the Mahjong tab is open, and comes back', async () => {
      await expect(page.getByRole('heading', { name: /Details/ })).toBeHidden()
      await page.getByRole('tab', { name: /總覽 · Overview/ }).click()
      await expect(page.getByRole('heading', { name: /Details/ })).toBeVisible()
    })
    expect(errors.filter(e => !/broken\.example\.invalid|ERR_FAILED|Failed to load resource/.test(e))).toEqual([])
  })

  test('PROF-13 Mahjong tab with zero achievements shows the empty state and still links to Sanma stats', async ({ page }) => {
    await stub(page, { profiles: { [OTHER_ID]: { body: profile({ discord_id: OTHER_ID, mahjong: mahjong([]) }) } } })
    await openProfile(page, OTHER_ID)
    await mahjongTab(page).click()
    const panel = page.getByRole('tabpanel', { name: '雀魂 · Mahjong' })
    await expect(panel.getByText('尚無榮譽 · No achievements yet')).toBeVisible()
    await expect(panel.getByText(/項榮譽/)).toHaveCount(0)
    await expect(panel.getByRole('link', { name: /三麻數據 · Sanma stats/ })).toHaveAttribute('href', `/games/mahjongsoul/players/sanma?player=${ACCOUNT_ID}`)
    await page.emulateMedia({ colorScheme: 'light' })
    await expect(panel.getByText('尚無榮譽 · No achievements yet')).toBeVisible()
  })

  // One test per case: loading "/" twice in one test would wait on the home page's own slow dummy-backend fetches.
  for (const [n, label, id] of [['14a', 'mahjong: null', OTHER_ID], ['14b', 'mahjong field missing (older API)', LEFT_ID]] as const) {
    test(`PROF-${n} member without a Mahjong account (${label}): no Mahjong tab and a visitor gets no tab bar`, async ({ page }) => {
      const body = profile({ discord_id: id, mahjong: null })
      if (n === '14b') delete (body as Record<string, unknown>).mahjong
      await stub(page, { profiles: { [id]: { body } } })
      await openProfile(page, id)
      await expect(page.getByRole('heading', { level: 1, name: 'Tree Keeper' })).toBeVisible()
      await expect(page.getByRole('tablist')).toHaveCount(0)
      await expect(mahjongTab(page)).toHaveCount(0)
      await expect(page.getByRole('heading', { name: /Details/ })).toBeVisible()
      await expect(page.getByRole('heading', { name: /榮譽與成就/ })).toHaveCount(0)
    })
  }

  test('PROF-15 owner with Mahjong: tabs are Overview, Mahjong, My keys in that order and the keys tab still works', async ({ page }) => {
    const keyRequests = await stub(page, { me: signedInAs(OWNER_ID), profiles: { [OWNER_ID]: { body: profile({ mahjong: mahjong() }) } }, keys: () => ({ body: KEYS }) })
    await openProfile(page, OWNER_ID)
    await expect(page.getByRole('tab')).toHaveText([/總覽 · Overview/, /雀魂 · Mahjong/, /我的金鑰 · My keys/])
    expect(keyRequests).toEqual([])
    await mahjongTab(page).click()
    await expect(page.getByText('Moss Cup III')).toBeVisible()
    expect(keyRequests).toEqual([]) // Mahjong tab does not trigger the keys fetch
    const keysResponse = page.waitForResponse('**/api/members/me/keys')
    await keysTab(page).click()
    await keysResponse
    await expect(page.getByText('AAAAA-BBBBB-CCCCC', { exact: true })).toBeVisible()
    await expect(page.getByText('Moss Cup III')).toBeHidden()
  })

  test('PROF-16 owner without Mahjong: Overview and My keys only', async ({ page }) => {
    await stub(page, { me: signedInAs(OWNER_ID), profiles: { [OWNER_ID]: { body: profile({ mahjong: null }) } } })
    await openProfile(page, OWNER_ID)
    await expect(page.getByRole('tab')).toHaveText([/總覽 · Overview/, /我的金鑰 · My keys/])
    await expect(mahjongTab(page)).toHaveCount(0)
  })

  test('PROF-17 Mahjong tab has no horizontal scroll and renders in light and dark', async ({ page }) => {
    const long = [{ ...ACHIEVEMENTS[0]!, title: 'An extremely long achievement title that must truncate on a phone', tournamentTitle: 'T'.repeat(80) }, ...ACHIEVEMENTS.slice(1)]
    await stub(page, { profiles: { [OTHER_ID]: { body: profile({ discord_id: OTHER_ID, mahjong: { ...mahjong(long), nickname: 'N'.repeat(40) } }) } } })
    await openProfile(page, OTHER_ID)
    await mahjongTab(page).click()
    await expect(page.getByRole('heading', { name: /榮譽與成就 · Achievements/ })).toBeVisible()
    await noHScroll(page)
    for (const scheme of ['light', 'dark'] as const) {
      await test.step(`${scheme} mode`, async () => {
        await page.emulateMedia({ colorScheme: scheme })
        await expect(page.locator('html')).toHaveClass(scheme === 'dark' ? /dark/ : /^((?!dark).)*$/)
        await expect(page.getByText('Fern Open')).toBeVisible()
        await noHScroll(page)
        await shot(page, `mahjong-${scheme}`)
      })
    }
  })

  // ---- Level card (XP awards) ----
  const level = (xp: number) => ({ level: Math.floor(xp / 20) + 1, xp, into_level: xp % 20, per_level: 20 })
  const fillOf = (page: Page) => page.getByTestId('level-progress').locator('> div')
  const openWithXp = async (page: Page, xp: number) => {
    await stub(page, { profiles: { [OTHER_ID]: { body: profile({ discord_id: OTHER_ID, level: level(xp) }) } } })
    await openProfile(page, OTHER_ID)
    await expect(page.getByTestId('level-card')).toBeVisible()
  }
  const fillRatio = (page: Page) => page.evaluate(() => {
    const bar = document.querySelector('[data-testid="level-progress"]') as HTMLElement
    const fill = bar.firstElementChild as HTMLElement
    return { bar: bar.getBoundingClientRect().width, fill: fill.getBoundingClientRect().width }
  })

  test('PROF-18 level card: 1234 XP shows Lv. 62, 1,234 XP and a 14/20 bar filled to 70%', async ({ page }) => {
    await openWithXp(page, 1234)
    await expect(page.getByTestId('level-value')).toHaveText('Lv. 62')
    await expect(page.getByTestId('level-xp')).toHaveText('1,234 XP')
    const bar = page.getByRole('progressbar', { name: /Progress to next level/ })
    await expect(bar).toHaveAttribute('aria-valuenow', '14')
    await expect(bar).toHaveAttribute('aria-valuemax', '20')
    await expect(bar).toHaveAttribute('aria-valuemin', '0')
    await expect(fillOf(page)).toHaveCSS('width', /.+/)
    await expect(fillOf(page)).toHaveAttribute('style', /width:\s*70%/)
    await expect(page.getByTestId('level-card').getByText('14 / 20')).toBeVisible()
  })

  test('PROF-19 level card: 0 XP is Lv. 1 with an empty fill and a visible track', async ({ page }) => {
    await openWithXp(page, 0)
    await expect(page.getByTestId('level-value')).toHaveText('Lv. 1')
    await expect(page.getByTestId('level-xp')).toHaveText('0 XP')
    await expect(page.getByTestId('level-progress')).toHaveAttribute('aria-valuenow', '0')
    await expect(page.getByTestId('level-progress')).toBeVisible()
    await expect(fillOf(page)).toHaveAttribute('style', /width:\s*0%/)
    const r = await fillRatio(page)
    expect(r.bar).toBeGreaterThan(50)
    expect(r.fill).toBe(0)
  })

  test('PROF-20 level card: exactly 20 XP is Lv. 2 with zero progress', async ({ page }) => {
    await openWithXp(page, 20)
    await expect(page.getByTestId('level-value')).toHaveText('Lv. 2')
    await expect(page.getByTestId('level-xp')).toHaveText('20 XP')
    await expect(page.getByTestId('level-progress')).toHaveAttribute('aria-valuenow', '0')
    await expect(fillOf(page)).toHaveAttribute('style', /width:\s*0%/)
  })

  test('PROF-21 level card renders in dark mode with the same values', async ({ page }) => {
    await openWithXp(page, 1234)
    await page.emulateMedia({ colorScheme: 'dark' })
    await expect(page.locator('html')).toHaveClass(/dark/)
    await expect(page.getByTestId('level-value')).toHaveText('Lv. 62')
    await expect(page.getByTestId('level-xp')).toBeVisible()
    await expect(page.getByTestId('level-progress')).toHaveAttribute('aria-valuenow', '14')
    const r = await fillRatio(page)
    expect(r.fill / r.bar).toBeCloseTo(0.7, 1)
  })

  test('PROF-22 level card causes no horizontal scroll (large XP, both schemes)', async ({ page }) => {
    await openWithXp(page, 987654321)
    await expect(page.getByTestId('level-xp')).toHaveText('987,654,321 XP')
    await noHScroll(page)
    await page.emulateMedia({ colorScheme: 'dark' })
    await expect(page.locator('html')).toHaveClass(/dark/)
    await noHScroll(page)
  })

  for (const scheme of ['light', 'dark'] as const) {
    test(`PROF-23 axe: profile Overview with the level card has no serious/critical violations (${scheme})`, async ({ page }) => {
      await openWithXp(page, 1234)
      await page.emulateMedia({ colorScheme: scheme })
      await expect(page.locator('html')).toHaveClass(scheme === 'dark' ? /dark/ : /^((?!dark).)*$/)
      await expect(page.getByRole('heading', { level: 1, name: 'Tree Keeper' })).toBeVisible()
      const res = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        // Nuxt DevTools overlay exists only on the dev server, is not part of the page and is absent from production builds.
        .exclude('nuxt-devtools-frame')
        .analyze()
      const bad = res.violations
        // html-has-lang is a known site-wide finding (A11Y-F1 in a11y-axe.spec.ts), not part of this page.
        .filter(v => (v.impact === 'serious' || v.impact === 'critical') && v.id !== 'html-has-lang')
        .map(v => `${v.id} (${v.impact}) x${v.nodes.length}: ${v.nodes[0]!.target.join(' ')}`)
      expect(bad).toEqual([])
    })
  }

  test('PROF-24 screenshots of the level card in light and dark', async ({ page }) => {
    await openWithXp(page, 1234)
    for (const scheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: scheme })
      await expect(page.locator('html')).toHaveClass(scheme === 'dark' ? /dark/ : /^((?!dark).)*$/)
      await shot(page, `level-${scheme}`)
    }
  })
})
