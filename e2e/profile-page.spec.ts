// Member profile page /profiles/[id] (WL14d, #357; Mahjong tab WL14e, #358). Date: 2026-12-11.
// Dev URL: BASE_URL=http://127.0.0.1:3100 (a local dev server started with DUMMY env only; never prod).
// Scenarios: public view of another member, own view (keys tab, copy, redeem link, empty, error + retry, lazy fetch),
//   signed out, left member badge, 404 / 400 not-found, phone no-horizontal-scroll, robots noindex, direct-load does not crash.
//   WL14e Mahjong tab: visitor sees Overview + Mahjong (achievements in API order, tournament links, no 三麻數據 button (WL35),
//   trophy fallback for a broken icon), zero achievements empty state, member without Mahjong = no tab / no tab bar,
//   owner tab order Overview, Mahjong, My keys (and without Mahjong Overview, My keys), phone no-horizontal-scroll, light + dark.
//   Level card (XP awards): 1234 XP -> Lv. 62 at 70%, 0 XP, boundary 20 XP, dark mode, phone no-overflow, axe light + dark, screenshots.
//   Bond status + intro (#426/#427): view (both / neither / only one), owner edit + clear + limits (code points) + server error,
//   non-owner / signed-out has no edit button, header profile link (desktop dropdown + account block, phone menu, signed out),
//   phone no-overflow for a long bond, axe (bubble, edit modal, header menu) light + dark. Screenshots only with SHOTS=1 (see SHOTS_DIR).
// Preconditions: none. Every API call (/api/members/*/profile, /api/members/me/keys, /api/auth/me) and every image host
//   is stubbed with page.route, so the run touches no database, Discord or Steam.
// Navigation is CLIENT-SIDE (load "/", then router.push) because useFetch on a direct load runs inside the dev server,
//   where page.route cannot intercept it.
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import AxeBuilder from '@axe-core/playwright'
import type { Page, Route } from '@playwright/test'
import { test, expect, runFile } from './fixtures'
import { hydrated, noHScroll, watchErrors } from './helpers'

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==', 'base64')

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
  wallet: { forest_coins: 12345, nitro_crystals: 7 },
  level: { level: 11, xp: 215, into_level: 15, per_level: 20 },
  mahjong: null,
  // Private fields the real API never returns; if the page ever rendered them these values would show up.
  twitch: 'secret_twitch_name', forest: 424242,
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
  if (!process.env.SHOTS) return
  const dir = process.env.SHOTS_DIR ?? runFile('profile-page-shots')
  mkdirSync(dir, { recursive: true })
  await page.screenshot({ path: join(dir, `${name}-${test.info().project.name}.png`), fullPage: true })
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
  test('PROF-01 public view of another member shows banner, names, dates and the wallet only', async ({ page }) => {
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
      await expect(page.getByText('林間幣')).toBeVisible()
      await expect(page.getByText('12,345')).toBeVisible()
      await expect(page.getByText('Nitro crystals')).toBeVisible()
    })
    await test.step('no private wallet or progress values appear', async () => {
      const text = await page.locator('main').innerText()
      for (const secret of ['secret_twitch_name', '424242', '424,242']) {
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

  test('PROF-05b own view: a key without a Steam app id, or whose picture fails, shows the default capsule', async ({ page }) => {
    await stub(page, { me: signedInAs(OWNER_ID), profiles: { [OWNER_ID]: { body: profile() } }, keys: () => ({ body: [...KEYS, { ...KEYS[0], game_name: 'Fern Vale', steam_app_id: 654321 }] }) })
    await page.route('**/steam/apps/654321/**', route => route.abort())
    await openProfile(page, OWNER_ID)
    await keysTab(page).click()
    const capsules = page.locator('img[width="116"]')
    const src = [/apps\/123456\//, /default-steam-capsule\.svg$/, /default-steam-capsule\.svg$/]
    await expect(capsules).toHaveCount(src.length)
    for (const [i, url] of src.entries()) {
      await capsules.nth(i).scrollIntoViewIfNeeded()
      await expect(capsules.nth(i)).toHaveAttribute('src', url)
      await expect.poll(() => capsules.nth(i).evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true)
    }
    await shot(page, 'keys-default-capsule')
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
    await expect(page.getByText('林間幣')).toBeVisible()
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

  test('PROF-11 direct load does not crash (profile UI or an error / not-found UI, never a blank page)', { tag: '@smoke' }, async ({ page }) => {
    // The server-side fetch is outside page.route's reach, so the outcome depends on the backend: assert only that something sensible renders.
    await stub(page)
    await page.goto(`/profiles/${OWNER_ID}`)
    await expect(
      page.getByRole('heading', { level: 1 }).or(page.getByText('無法載入檔案 · Could not load the profile'))
    ).toBeVisible()
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/)
  })

  test('PROF-12 visitor: Mahjong tab lists achievements in order with tournament links, no sanma button and trophy fallback', async ({ page }) => {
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
    await test.step('the retired 三麻數據 · Sanma stats button is gone (WL35, #447)', async () => {
      await expect(panel.getByRole('link', { name: /三麻數據/ })).toHaveCount(0)
      await expect(panel.getByRole('button', { name: /三麻數據/ })).toHaveCount(0)
      await expect(panel.locator('a[href*="players/sanma"]')).toHaveCount(0)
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

  test('PROF-13 Mahjong tab with zero achievements shows the empty state and has no Sanma stats button', async ({ page }) => {
    await stub(page, { profiles: { [OTHER_ID]: { body: profile({ discord_id: OTHER_ID, mahjong: mahjong([]) }) } } })
    await openProfile(page, OTHER_ID)
    await mahjongTab(page).click()
    const panel = page.getByRole('tabpanel', { name: '雀魂 · Mahjong' })
    await expect(panel.getByText('尚無榮譽 · No achievements yet')).toBeVisible()
    await expect(panel.getByText(/項榮譽/)).toHaveCount(0)
    await expect(panel.getByRole('link', { name: /三麻數據/ })).toHaveCount(0)
    await expect(panel.getByRole('button', { name: /三麻數據/ })).toHaveCount(0)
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

  test('PROF-15 owner with Mahjong: tabs are Overview, Mahjong, Linked accounts, My keys in that order and the keys tab still works', async ({ page }) => {
    const keyRequests = await stub(page, { me: signedInAs(OWNER_ID), profiles: { [OWNER_ID]: { body: profile({ mahjong: mahjong() }) } }, keys: () => ({ body: KEYS }) })
    await openProfile(page, OWNER_ID)
    await expect(page.getByRole('tab')).toHaveText([/總覽 · Overview/, /雀魂 · Mahjong/, /連結 · Links/, /我的金鑰 · My keys/])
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

  test('PROF-16 owner without Mahjong: Overview, Linked accounts and My keys only', async ({ page }) => {
    await stub(page, { me: signedInAs(OWNER_ID), profiles: { [OWNER_ID]: { body: profile({ mahjong: null }) } } })
    await openProfile(page, OWNER_ID)
    await expect(page.getByRole('tab')).toHaveText([/總覽 · Overview/, /連結 · Links/, /我的金鑰 · My keys/])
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

  // ---- Member bond status + intro (#426), header profile link (#427) ----
  const DEFAULT_INTRO = '這個人好懶，什麽東西都沒留下……'
  const bond = (page: Page) => page.getByTestId('profile-bond')
  const intro = (page: Page) => page.getByTestId('profile-intro')
  const editOpen = (page: Page) => page.getByTestId('profile-edit-open')
  const withTexts = (b: string | null, i: string | null, over: Record<string, unknown> = {}) =>
    profile({ bond_status: b, intro: i, ...over })

  type PatchReply = { status?: number, body?: unknown }
  /** Registered after stub(): Playwright runs the latest matching route first, so this wins over the '*' profile route. */
  async function stubPatch(page: Page, reply: PatchReply | ((body: Record<string, unknown>) => PatchReply) = {}) {
    const bodies: Record<string, unknown>[] = []
    await page.route('**/api/members/me/profile', (route) => {
      if (route.request().method() !== 'PATCH') return route.fallback()
      const body = route.request().postDataJSON() as Record<string, unknown>
      bodies.push(body)
      const r = typeof reply === 'function' ? reply(body) : reply
      return json(route, r.status ?? 200, r.body ?? { bond_status: body.bond_status || null, intro: body.intro || null })
    })
    return bodies
  }
  const openOwn = async (page: Page, b: string | null, i: string | null, reply?: PatchReply | ((body: Record<string, unknown>) => PatchReply)) => {
    await stub(page, { me: signedInAs(OWNER_ID), profiles: { [OWNER_ID]: { body: withTexts(b, i) } } })
    const bodies = await stubPatch(page, reply)
    await openProfile(page, OWNER_ID)
    await expect(page.getByRole('heading', { level: 1, name: 'Tree Keeper' })).toBeVisible()
    return bodies
  }
  const openEdit = async (page: Page) => {
    await editOpen(page).click()
    await expect(page.getByRole('dialog')).toBeVisible()
  }
  const axeScan = async (page: Page, menuOpen = false, include?: string) => {
    let b = new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      // Nuxt DevTools overlay exists only on the dev server and is absent from production builds.
      .exclude('nuxt-devtools-frame')
    if (include) b = b.include(include)
    const res = await b.analyze()
    return res.violations
      // aria-hidden-focus on #__nuxt while a menu is open: Nuxt UI / Reka UI aria-hides the page behind an open dropdown or
      // slideover but leaves the header controls focusable. Shared kit behaviour, not this feature; reported, not asserted.
      .filter(v => !(menuOpen && v.id === 'aria-hidden-focus'))
      // html-has-lang is a known site-wide finding (A11Y-F1 in a11y-axe.spec.ts), not part of this page.
      .filter(v => (v.impact === 'serious' || v.impact === 'critical') && v.id !== 'html-has-lang')
      .map(v => `${v.id} (${v.impact}) x${v.nodes.length}: ${v.nodes[0]!.target.join(' ')}`)
  }
  const setScheme = async (page: Page, scheme: 'light' | 'dark') => {
    await page.emulateMedia({ colorScheme: scheme })
    await expect(page.locator('html')).toHaveClass(scheme === 'dark' ? /dark/ : /^((?!dark).)*$/)
  }
  const isPhone = () => test.info().project.name === 'phone'

  test('PROF-30 view with both bond status and intro', async ({ page }) => {
    await stub(page, { profiles: { [OTHER_ID]: { body: withTexts('與森林同行', '大家好，我是樹人。', { discord_id: OTHER_ID }) } } })
    await openProfile(page, OTHER_ID)
    await expect(bond(page)).toBeVisible()
    await expect(bond(page)).toContainText('與森林同行')
    await expect(intro(page)).toHaveText('大家好，我是樹人。')
    await expect(intro(page)).not.toHaveText(DEFAULT_INTRO)
  })

  test('PROF-31 view with neither: default muted intro and no bubble', async ({ page }) => {
    await stub(page, { profiles: { [OTHER_ID]: { body: withTexts(null, null, { discord_id: OTHER_ID }) } } })
    await openProfile(page, OTHER_ID)
    await expect(intro(page)).toHaveText(DEFAULT_INTRO)
    await expect(intro(page)).toHaveClass(/text-muted/)
    await expect(bond(page)).toHaveCount(0)
  })

  test('PROF-32 only bond: bubble shown with the default intro', async ({ page }) => {
    await stub(page, { profiles: { [OTHER_ID]: { body: withTexts('只有羈絆', null, { discord_id: OTHER_ID }) } } })
    await openProfile(page, OTHER_ID)
    await expect(bond(page)).toContainText('只有羈絆')
    await expect(intro(page)).toHaveText(DEFAULT_INTRO)
  })

  test('PROF-33 only intro: no bubble, intro shown', async ({ page }) => {
    await stub(page, { profiles: { [OTHER_ID]: { body: withTexts(null, '只有簡介', { discord_id: OTHER_ID }) } } })
    await openProfile(page, OTHER_ID)
    await expect(intro(page)).toHaveText('只有簡介')
    await expect(bond(page)).toHaveCount(0)
  })

  test('PROF-34 owner edits both fields: PATCH body is sent and the page updates', async ({ page }) => {
    const bodies = await openOwn(page, null, null)
    await expect(editOpen(page)).toBeVisible()
    await test.step('open the dialog with empty fields and 0 counters', async () => {
      await openEdit(page)
      await expect(page.getByTestId('profile-edit-bond')).toHaveValue('')
      await expect(page.getByTestId('profile-edit-intro')).toHaveValue('')
      await expect(page.getByText('0 / 128')).toBeVisible()
      await expect(page.getByText('0 / 190')).toBeVisible()
    })
    await test.step('type values; counters follow', async () => {
      await page.getByTestId('profile-edit-bond').fill('新的羈絆')
      await page.getByTestId('profile-edit-intro').fill('新的簡介')
      await expect(page.getByText('4 / 128')).toBeVisible()
      await expect(page.getByText('4 / 190')).toBeVisible()
    })
    await test.step('save: request body, dialog closes, page shows the new texts', async () => {
      await page.getByTestId('profile-edit-save').click()
      await expect(page.getByRole('dialog')).toBeHidden()
      expect(bodies).toEqual([{ bond_status: '新的羈絆', intro: '新的簡介' }])
      await expect(bond(page)).toContainText('新的羈絆')
      await expect(intro(page)).toHaveText('新的簡介')
    })
    await test.step('reopening starts from the saved values', async () => {
      await openEdit(page)
      await expect(page.getByTestId('profile-edit-bond')).toHaveValue('新的羈絆')
    })
  })

  test('PROF-35 owner clears both fields: empty values are sent, default text returns and the bubble goes', async ({ page }) => {
    const bodies = await openOwn(page, '舊羈絆', '舊簡介')
    await expect(bond(page)).toBeVisible()
    await openEdit(page)
    await expect(page.getByTestId('profile-edit-bond')).toHaveValue('舊羈絆')
    await expect(page.getByTestId('profile-edit-intro')).toHaveValue('舊簡介')
    await page.getByTestId('profile-edit-bond').clear()
    await page.getByTestId('profile-edit-intro').clear()
    await page.getByTestId('profile-edit-save').click()
    await expect(page.getByRole('dialog')).toBeHidden()
    expect(bodies).toHaveLength(1)
    // The modal sends '' for a cleared field; the server turns it into null (the stub mirrors that).
    expect(bodies[0]!.bond_status === '' || bodies[0]!.bond_status === null).toBe(true)
    expect(bodies[0]!.intro === '' || bodies[0]!.intro === null).toBe(true)
    await expect(intro(page)).toHaveText(DEFAULT_INTRO)
    await expect(bond(page)).toHaveCount(0)
  })

  test('PROF-36 over-long input is refused client-side, but an emoji string within 128 code points is accepted', async ({ page }) => {
    const bodies = await openOwn(page, null, null)
    await openEdit(page)
    const save = page.getByTestId('profile-edit-save')
    const bondInput = page.getByTestId('profile-edit-bond')
    const introInput = page.getByTestId('profile-edit-intro')

    await test.step('129 characters of bond disable Save and show the error', async () => {
      await bondInput.fill('a'.repeat(129))
      await expect(page.getByText('129 / 128')).toBeVisible()
      await expect(page.getByText(/超過 128 字上限/)).toBeVisible()
      await expect(save).toBeDisabled()
    })
    await test.step('128 characters are fine again', async () => {
      await bondInput.fill('a'.repeat(128))
      await expect(page.getByText('128 / 128')).toBeVisible()
      await expect(save).toBeEnabled()
    })
    await test.step('191 characters of intro disable Save', async () => {
      await introInput.fill('b'.repeat(191))
      await expect(page.getByText('191 / 190')).toBeVisible()
      await expect(page.getByText(/超過 190 字上限/)).toBeVisible()
      await expect(save).toBeDisabled()
      await introInput.fill('b'.repeat(190))
      await expect(save).toBeEnabled()
    })
    await test.step('128 emoji (256 UTF-16 units) count as 128 and are accepted', async () => {
      const emoji = '😀'.repeat(128)
      expect(emoji.length).toBe(256)
      await bondInput.fill(emoji)
      await introInput.fill('')
      await expect(page.getByText('128 / 128')).toBeVisible()
      await expect(save).toBeEnabled()
      await save.click()
      await expect(page.getByRole('dialog')).toBeHidden()
      expect(bodies).toHaveLength(1)
      expect(bodies[0]!.bond_status).toBe(emoji)
      await expect(bond(page)).toContainText(emoji)
    })
    await test.step('129 emoji are refused', async () => {
      await openEdit(page)
      await bondInput.fill('😀'.repeat(129))
      await expect(page.getByText('129 / 128')).toBeVisible()
      await expect(save).toBeDisabled()
      expect(bodies).toHaveLength(1) // nothing more was sent
    })
  })

  for (const [status, body, text] of [
    [400, { statusCode: 400, statusMessage: '羈絆太長了' }, '羈絆太長了'],
    [500, { statusCode: 500 }, '儲存失敗，請稍後再試 · Could not save, try again']
  ] as const) {
    test(`PROF-37 server error ${status} is shown in an alert and the page keeps its old text`, async ({ page }) => {
      await openOwn(page, '原本的羈絆', '原本的簡介', { status, body })
      await openEdit(page)
      await page.getByTestId('profile-edit-intro').fill('不會被存下')
      await page.getByTestId('profile-edit-save').click()
      const err = page.getByRole('alert').filter({ hasText: text })
      await expect(err).toBeVisible()
      await expect(page.getByTestId('profile-edit-error')).toBeVisible()
      await expect(page.getByRole('dialog')).toBeVisible()
      await page.getByTestId('profile-edit-cancel').click()
      await expect(page.getByRole('dialog')).toBeHidden()
      await expect(intro(page)).toHaveText('原本的簡介')
      await expect(bond(page)).toContainText('原本的羈絆')
    })
  }

  test('PROF-38 cancel discards edits; reopening shows the saved values and no stale error', async ({ page }) => {
    const bodies = await openOwn(page, '羈絆', '簡介')
    await openEdit(page)
    await page.getByTestId('profile-edit-bond').fill('改到一半')
    await page.getByTestId('profile-edit-cancel').click()
    await expect(page.getByRole('dialog')).toBeHidden()
    await expect(editOpen(page)).toBeFocused()
    await openEdit(page)
    await expect(page.getByTestId('profile-edit-bond')).toHaveValue('羈絆')
    expect(bodies).toEqual([])
  })

  test('PROF-39 non-owner (another signed-in member) and signed out see no edit button', async ({ page }) => {
    await stub(page, { me: signedInAs(OTHER_ID), profiles: { [OWNER_ID]: { body: withTexts('羈絆', '簡介') } } })
    await openProfile(page, OWNER_ID)
    await expect(intro(page)).toHaveText('簡介')
    await expect(editOpen(page)).toHaveCount(0)
    await expect(page.getByRole('dialog')).toHaveCount(0)
  })

  test('PROF-39b signed out sees no edit button', async ({ page }) => {
    await stub(page, { me: signedOut, profiles: { [OWNER_ID]: { body: withTexts('羈絆', '簡介') } } })
    await openProfile(page, OWNER_ID)
    await expect(intro(page)).toHaveText('簡介')
    await expect(editOpen(page)).toHaveCount(0)
  })

  // One test per text: loading "/" repeatedly in one test waits on the home page's slow dummy-backend fetches.
  for (const [n, text] of [['CJK', '羈'.repeat(128)], ['unbroken Latin', 'W'.repeat(128)], ['words', '長長的羈絆文字 '.repeat(18).slice(0, 128)]] as const) {
    test(`PROF-40 a long bond status (${n}) causes no horizontal scroll and the bubble stays on screen`, async ({ page }) => {
      await stub(page, { me: signedInAs(OTHER_ID), profiles: { [OWNER_ID]: { body: withTexts(text, '簡介'.repeat(60)) } } })
      await openProfile(page, OWNER_ID)
      await expect(bond(page)).toBeVisible()
      await noHScroll(page)
      const box = await bond(page).boundingBox()
      expect(box!.x).toBeGreaterThanOrEqual(0)
      expect(box!.x + box!.width).toBeLessThanOrEqual(page.viewportSize()!.width)
    })
  }

  test('PROF-41 owner edit dialog: no horizontal scroll with long text', async ({ page }) => {
    await openOwn(page, '羈'.repeat(128), '簡'.repeat(190))
    await openEdit(page)
    await noHScroll(page)
    const box = await page.getByRole('dialog').boundingBox()
    expect(box!.x).toBeGreaterThanOrEqual(0)
    expect(box!.x + box!.width).toBeLessThanOrEqual(page.viewportSize()!.width)
    await expect(page.getByTestId('profile-edit-save')).toBeInViewport()
  })

  // ---- Header profile link (#427) ----
  const avatarMenu = (page: Page) => page.locator('header').getByRole('button', { name: /someone/ }).first()
  const hamburger = (page: Page) => page.getByRole('button', { name: '開啟選單' })

  test('PROF-42 desktop header: avatar dropdown lists 我的個人檔案 as its first menu item; the account block is a plain label', async ({ page }) => {
    test.skip(isPhone(), 'dropdown is lg+ only; phone menu is PROF-43')
    await stub(page, { me: signedInAs(OWNER_ID), profiles: { [OWNER_ID]: { body: withTexts('羈絆', '簡介') } } })
    await page.goto('/')
    await hydrated(page)
    await avatarMenu(page).click()
    const items = page.getByRole('menuitem')
    await expect(items.first()).toBeVisible()
    const mine = page.getByRole('menuitem', { name: '我的個人檔案' })
    await expect(mine).toHaveAttribute('href', `/profiles/${OWNER_ID}`)
    await test.step('the account block is a label: not a menu item, not a link', async () => {
      const account = page.getByTestId('header-profile-account')
      await expect(account).toBeVisible()
      await expect(account).toContainText('目前登入身份')
      await expect(page.getByRole('menuitem').filter({ has: account })).toHaveCount(0)
      await expect(page.locator('a').filter({ has: account })).toHaveCount(0)
    })
    await test.step('the profile item is the first (and only) profile menu item', async () => {
      await expect(items.first()).toHaveText('我的個人檔案')
      await expect(page.getByRole('menu').locator(`a[href="/profiles/${OWNER_ID}"]`)).toHaveCount(1)
    })
    await test.step('clicking it opens the own profile', async () => {
      const prof = page.waitForResponse('**/api/members/*/profile')
      await mine.click()
      await prof
      await expect(page).toHaveURL(new RegExp(`/profiles/${OWNER_ID}$`))
      await expect(page.getByRole('heading', { level: 1, name: 'Tree Keeper' })).toBeVisible()
      await expect(editOpen(page)).toBeVisible()
    })
  })

  test('PROF-42b desktop header: the account block is not focusable and the keyboard has exactly one stop to the profile', async ({ page }) => {
    test.skip(isPhone(), 'dropdown is lg+ only')
    await stub(page, { me: signedInAs(OWNER_ID), profiles: { [OWNER_ID]: { body: withTexts(null, null) } } })
    await page.goto('/')
    await hydrated(page)
    await avatarMenu(page).click()
    const account = page.getByTestId('header-profile-account')
    await expect(account).toBeVisible()
    await test.step('nothing in or around the account block can take focus', async () => {
      const focusable = await account.evaluate(el => ({
        inside: el.querySelectorAll('a, button, [tabindex]').length,
        around: !!el.closest('a, button, [role="menuitem"]'),
        tabindex: el.closest('[tabindex]')?.getAttribute('tabindex') ?? null
      }))
      expect(focusable.inside).toBe(0)
      expect(focusable.around).toBe(false)
      expect(focusable.tabindex === null || Number(focusable.tabindex) < 0, `tabindex ${focusable.tabindex}`).toBe(true)
    })
    await test.step('the first arrow-key stop is 我的個人檔案, and no other stop leads to the profile', async () => {
      await page.keyboard.press('ArrowDown')
      await expect(page.getByRole('menuitem', { name: '我的個人檔案' })).toBeFocused()
      const stops = await page.getByRole('menu').locator(`[href="/profiles/${OWNER_ID}"]`).count()
      expect(stops).toBe(1)
    })
    await test.step('Enter on it opens the own profile', async () => {
      await page.keyboard.press('Enter')
      await expect(page).toHaveURL(new RegExp(`/profiles/${OWNER_ID}$`))
      await expect(page.getByRole('heading', { level: 1, name: 'Tree Keeper' })).toBeVisible()
    })
  })

  test('PROF-42c desktop header signed out: Discord login button and no avatar menu or profile link', async ({ page }) => {
    test.skip(isPhone(), 'desktop-only header')
    await stub(page, { me: signedOut })
    await page.goto('/')
    await hydrated(page)
    await expect(page.locator('header').getByRole('button', { name: /Discord 登入/ })).toBeVisible()
    await expect(page.getByTestId('header-profile-account')).toHaveCount(0)
    await expect(page.getByRole('link', { name: '我的個人檔案' })).toHaveCount(0)
  })

  test('PROF-43 phone menu signed in: 我的個人檔案 button goes to the own profile; signed out has Discord login and no profile button', async ({ page }) => {
    test.skip(!isPhone(), 'hamburger menu is a phone-width control')
    const me = signedInAs(OWNER_ID)
    me.user!.avatar = 'https://cdn.discordapp.com/avatars/1/a.png' // an image avatar, so its alt text is in the page
    await stub(page, { me, profiles: { [OWNER_ID]: { body: withTexts('羈絆', '簡介') } } })
    await page.goto('/')
    await hydrated(page)
    await hamburger(page).click()
    const mobile = page.getByTestId('header-profile-mobile')
    await expect(mobile).toBeVisible()
    await expect(mobile).toContainText('我的個人檔案')
    await expect(mobile).toHaveAttribute('href', `/profiles/${OWNER_ID}`)
    await expect(mobile.getByRole('img', { name: 'Someone 的頭像' })).toHaveCount(1) // avatar alt is the display name + 的頭像 (WL35)
    await expect(page.getByRole('button', { name: 'Discord 登入' })).toHaveCount(0)
    await mobile.click()
    await expect(page).toHaveURL(new RegExp(`/profiles/${OWNER_ID}$`))
    await expect(page.getByRole('heading', { level: 1, name: 'Tree Keeper' })).toBeVisible()
    await expect(page.getByTestId('header-profile-mobile')).toBeHidden() // the menu closed itself
  })

  test('PROF-43b phone menu signed out: Discord login, no profile button', async ({ page }) => {
    test.skip(!isPhone(), 'hamburger menu is a phone-width control')
    await stub(page, { me: signedOut })
    await page.goto('/')
    await hydrated(page)
    await hamburger(page).click()
    await expect(page.getByRole('button', { name: 'Discord 登入' })).toBeVisible()
    await expect(page.getByTestId('header-profile-mobile')).toHaveCount(0)
  })

  for (const scheme of ['light', 'dark'] as const) {
    test(`PROF-44 axe: profile with bubble, edit dialog and header menu (${scheme})`, async ({ page }) => {
      await openOwn(page, '與森林同行', '大家好，我是樹人。')
      await setScheme(page, scheme)
      await expect(bond(page)).toBeVisible()
      await test.step('profile page with the bond bubble', async () => {
        expect(await axeScan(page)).toEqual([])
      })
      await test.step('edit dialog open (with the over-limit error state)', async () => {
        await openEdit(page)
        await page.getByTestId('profile-edit-bond').fill('x'.repeat(129))
        await expect(page.getByText(/超過 128 字上限/)).toBeVisible()
        expect(await axeScan(page)).toEqual([])
        await page.getByTestId('profile-edit-cancel').click()
        await expect(page.getByRole('dialog')).toBeHidden()
      })
      await test.step('header menu open', async () => {
        if (isPhone()) {
          await hamburger(page).click()
          await expect(page.getByTestId('header-profile-mobile')).toBeVisible()
        } else {
          await avatarMenu(page).click()
          await expect(page.getByRole('menuitem', { name: '我的個人檔案' })).toBeVisible()
        }
        expect(await axeScan(page, true)).toEqual([])
      })
    })
  }

  // ---- Screenshots: SHOTS=1 only. Written outside the repo, so a normal run never touches the disk. ----
  const SHOTS_DIR = process.env.SHOTS_DIR || 'D:/Owner/Documents/GitHub/ForestWorkWebsite-FixedCommitTimeline/5. Screenshots'
  test.describe('screenshots (SHOTS=1)', () => {
    test.skip(!process.env.SHOTS, 'set SHOTS=1 to write screenshots')
    const out = async (page: Page, name: string, full = true) => {
      mkdirSync(SHOTS_DIR, { recursive: true })
      await page.screenshot({ path: join(SHOTS_DIR, `${name}.png`), fullPage: full })
    }
    const dev = () => (isPhone() ? 'phone' : 'desktop')

    test('PROF-50 profile, default and edit shots', async ({ page }) => {
      if (isPhone()) await page.setViewportSize({ width: 390, height: 844 })
      await openOwn(page, '與森林同行，一起走過每個季節的羈絆', '大家好，我是樹人。喜歡雀魂和麥塊，歡迎找我一起玩。')
      for (const scheme of ['light', 'dark'] as const) {
        await setScheme(page, scheme)
        await expect(bond(page)).toBeVisible()
        await out(page, `profile-bond-${dev()}-${scheme}`)
        await openEdit(page)
        await expect(page.getByRole('dialog')).toHaveCSS('opacity', '1') // let the open animation finish before the shot
        await page.waitForTimeout(400) // screenshot-only settle for the overlay fade; not part of the assertions
        await out(page, `profile-bond-edit-${dev()}-${scheme}`, false)
        await page.getByTestId('profile-edit-cancel').click()
        await expect(page.getByRole('dialog')).toBeHidden()
      }
      // default (neither) state
      await page.unroute('**/api/members/*/profile')
      await page.route('**/api/members/*/profile', route => route.request().method() === 'GET' ? json(route, 200, withTexts(null, null)) : route.fallback())
      await page.evaluate(() => (window as unknown as { useNuxtApp: () => { $router: { push: (p: string) => Promise<void> } } }).useNuxtApp().$router.push('/profiles/1465040547584212995'))
      await expect(intro(page)).toHaveText(DEFAULT_INTRO)
      for (const scheme of ['light', 'dark'] as const) {
        await setScheme(page, scheme)
        await out(page, `profile-bond-default-${dev()}-${scheme}`)
      }
    })

    test('PROF-51 long bond shots', async ({ page }) => {
      if (isPhone()) await page.setViewportSize({ width: 390, height: 844 })
      await stub(page, { me: signedInAs(OTHER_ID), profiles: { [OWNER_ID]: { body: withTexts('羈絆很長很長很長很長很長很長很長很長很長很長很長很長很長很長很長很長很長很長很長很長很長很長很長很長很長很長很長很長很長很長很長很長很長很長很長很長很長很長很長很長很長很長很長很長很長很長很長很長很長很長很長很長很長很長很長很長很長很長很長很長很長很長很長很長很長很長很長很長很長很長很長很長很長很長很長', '簡介') } } })
      await openProfile(page, OWNER_ID)
      await expect(bond(page)).toBeVisible()
      await setScheme(page, 'dark')
      await out(page, `profile-bond-long-${dev()}-dark`)
    })

    for (const signed of ['in', 'out'] as const) {
      for (const scheme of ['light', 'dark'] as const) {
        test(`PROF-52 header menu shot (signed ${signed}, ${scheme})`, async ({ page }) => {
          test.skip(signed === 'out' && !isPhone(), 'desktop signed-out has no menu, only a button')
          if (isPhone()) await page.setViewportSize({ width: 390, height: 844 })
          await stub(page, { me: signed === 'in' ? signedInAs(OWNER_ID) : signedOut })
          await page.goto('/')
          await hydrated(page)
          await setScheme(page, scheme)
          if (isPhone()) {
            await hamburger(page).click()
            await expect(page.getByRole('button', { name: 'Discord 登入' }).or(page.getByTestId('header-profile-mobile'))).toBeVisible()
            await out(page, `profile-link-phone-menu${signed === 'out' ? '-signedout' : ''}-${scheme}`, false)
          } else {
            await avatarMenu(page).click()
            await expect(page.getByRole('menuitem', { name: '我的個人檔案' })).toBeVisible()
            await out(page, `profile-link-desktop-menu-${scheme}`, false)
          }
        })
      }
    }
  })
})
