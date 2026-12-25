// Claim the old StreamElements coins (WL39c, #499). Date: 2026-12-25.
// WRITES streamelements_points, member_linked_accounts, forest_coin_ledger, member_profiles (+ discord_users). Runs only via `pnpm e2e:local`, local stack.
// Scenarios: SEC-01 claim: the tile shows the amount, the click credits it, the Details card shows the new balance, a reload says
//   "already claimed", the database holds one credit and one ledger row; SEC-02 two parallel claims credit once, a later POST is
//   200 already_claimed; SEC-03 no matching row: no tile, POST 404, nothing written; SEC-04 no linked Twitch: no tile, POST 403;
//   SEC-05 guests 401, cross-site POST 403, every answer private + no-store, nobody else's page shows the tile and the answer
//   never carries the Twitch name or id; SEC-06 axe on the tile (light + dark, desktop + phone) and on the claimed state;
//   SEC-07 no sideways scroll on a 375px phone; SEC-09 keyboard Tab+Enter, double-click on a slow POST; SEC-10 failed POST then retry; SEC-11 conflict (Twitch id held by another row); SEC-08 screenshots (SHOTS=1 only).
// Each test owns its member (900000000000000{81..89}) and its row (e2e_se_N), so the file passes in any order. Invented data only.
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import type { Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { test, expect } from './write-fixtures'
import { signInAs } from './session'

const [URL_, KEY] = [process.env.E2E_SUPABASE_URL, process.env.E2E_SUPABASE_SECRET_KEY]
const HEADERS = { 'apikey': KEY!, 'authorization': `Bearer ${KEY}`, 'content-type': 'application/json' }
const rest = (path: string, init: RequestInit = {}) => fetch(`${URL_}/rest/v1/${path}`, { ...init, headers: { ...HEADERS, prefer: 'resolution=ignore-duplicates', ...(init.headers as object) } })
const put = async (table: string, rows: object[]) => expect((await rest(table, { method: 'POST', body: JSON.stringify(rows) })).ok, table).toBe(true)
const get = async (path: string) => (await rest(path)).json() as Promise<Record<string, unknown>[]>

const API = '/api/members/me/streamelements-claim'
const member = (n: number) => ({ id: `9000000000000000${n}`, username: `e2e_se_${n}`, global_name: `E2E Claim ${n}`, avatar: null })
const rowName = (n: number) => `e2e_se_${n}`
const twitchOf = (n: number) => `66${n}0000`

interface Setup { n: number, link?: string | null, coins?: number | null }
/** A member with 10 coins; a Twitch link named like their row but upper-case (matching is case-insensitive); a row worth `coins`. */
async function setup({ n, link = rowName(n).toUpperCase(), coins = 150 }: Setup) {
  const m = member(n)
  await put('discord_users', [{ discord_id: m.id, username: m.username, global_name: m.global_name, in_guild: true }])
  await put('member_profiles', [{ discord_id: m.id, forest_coins: 10 }])
  if (link) await put('member_linked_accounts', [{ discord_id: m.id, provider: 'twitch', provider_account_id: twitchOf(n), name: link }])
  if (coins !== null) await put('streamelements_points', [{ twitch_username: rowName(n), raw_points: coins * 10, standardized_coins: coins }])
  return m
}
async function teardown(n: number) {
  const id = member(n).id
  await rest(`forest_coin_ledger?discord_id=eq.${id}`, { method: 'DELETE' })
  await rest(`streamelements_points?twitch_username=eq.${rowName(n)}`, { method: 'DELETE' })
  await rest(`member_linked_accounts?discord_id=eq.${id}`, { method: 'DELETE' })
  await rest(`member_profiles?discord_id=eq.${id}`, { method: 'DELETE' })
  await rest(`discord_users?discord_id=eq.${id}`, { method: 'DELETE' })
}
const coinsOf = async (n: number) => (await get(`member_profiles?discord_id=eq.${member(n).id}&select=forest_coins`))[0]!.forest_coins
const ledgerOf = (n: number) => get(`forest_coin_ledger?discord_id=eq.${member(n).id}`)

const serious = async (page: Page) => {
  const res = await new AxeBuilder({ page }).include('[data-testid="se-claim"]').analyze()
  return res.violations.filter(v => v.impact === 'serious' || v.impact === 'critical').map(v => `${v.id}: ${v.nodes[0]!.target.join(' ')}`)
}
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)
const same = (baseURL: string | undefined) => ({ origin: baseURL! })

test.describe('claim old StreamElements coins (writes)', () => {
  test.beforeAll(() => {
    test.skip(!URL_ || !KEY, 'E2E_SUPABASE_URL / E2E_SUPABASE_SECRET_KEY are set by pnpm e2e:local')
  })

  test('SEC-01 claim: amount, click, new balance, reload says already claimed, one credit and one ledger row', async ({ page, context, baseURL }) => {
    const m = await setup({ n: 81 })
    try {
      await signInAs(context, baseURL, m)
      await page.goto(`/profiles/${m.id}`)
      await expect(page.getByTestId('se-claim-amount')).toHaveText('150 林間幣')
      await expect(page.getByTestId('wallet-forest-coins')).toHaveText('10')

      await page.getByTestId('se-claim-button').click()
      await expect(page.getByTestId('se-claim-result')).toContainText('+150')
      await expect(page.getByTestId('wallet-forest-coins')).toHaveText('160')
      await expect(page.getByTestId('se-claim-button')).toHaveCount(0)

      expect(await coinsOf(81)).toBe(160)
      const book = await ledgerOf(81)
      expect(book).toHaveLength(1)
      expect([book[0]!.delta, book[0]!.reason]).toEqual([150, 'streamelements_claim'])
      const [row] = await get(`streamelements_points?twitch_username=eq.${rowName(81)}`)
      expect([row!.claimed_by, row!.twitch_user_id]).toEqual([Number(m.id), twitchOf(81)])

      await page.reload()
      await expect(page.getByTestId('se-claim-result')).toContainText('150')
      await expect(page.getByTestId('se-claim-result')).not.toContainText('+150')
      await expect(page.getByTestId('se-claim-button')).toHaveCount(0)
      await expect(page.getByTestId('wallet-forest-coins')).toHaveText('160')
    } finally {
      await teardown(81)
    }
  })

  test('SEC-02 double claim: two parallel POSTs credit once; a later POST is 200 already_claimed', async ({ context, baseURL }) => {
    const m = await setup({ n: 82 })
    try {
      await signInAs(context, baseURL, m)
      const post = () => context.request.post(API, { headers: same(baseURL) })
      const [a, b] = await Promise.all([post(), post()])
      expect([a.status(), b.status()]).toEqual([200, 200])
      const states = [(await a.json()).status, (await b.json()).status].sort()
      expect(states).toEqual(['already_claimed', 'claimed'])
      const third = await post()
      expect(third.status()).toBe(200)
      expect(await third.json()).toEqual({ status: 'already_claimed', coins: 150, balance: 160 })
      expect(await coinsOf(82)).toBe(160)
      expect(await ledgerOf(82)).toHaveLength(1)
    } finally {
      await teardown(82)
    }
  })

  test('SEC-03 no matching row: no tile, GET says no_match, POST is 404, nothing is written', async ({ page, context, baseURL }) => {
    const m = await setup({ n: 83, link: 'somebody_else_entirely', coins: null })
    try {
      await signInAs(context, baseURL, m)
      const status = await context.request.get(API)
      expect(await status.json()).toEqual({ status: 'no_match', coins: null, balance: 10 })
      expect((await context.request.post(API, { headers: same(baseURL) })).status()).toBe(404)
      await page.goto(`/profiles/${m.id}`)
      await expect(page.getByTestId('wallet-forest-coins')).toHaveText('10')
      await page.waitForLoadState('networkidle')
      await expect(page.getByTestId('se-claim')).toHaveCount(0)
      expect(await coinsOf(83)).toBe(10)
      expect(await ledgerOf(83)).toHaveLength(0)
    } finally {
      await teardown(83)
    }
  })

  test('SEC-04 no linked Twitch account: no tile, GET says no_link, POST is 403 even though a row exists', async ({ page, context, baseURL }) => {
    const m = await setup({ n: 84, link: null })
    try {
      await signInAs(context, baseURL, m)
      expect(await (await context.request.get(API)).json()).toEqual({ status: 'no_link', coins: null, balance: 10 })
      expect((await context.request.post(API, { headers: same(baseURL) })).status()).toBe(403)
      await page.goto(`/profiles/${m.id}`)
      await expect(page.getByTestId('wallet-forest-coins')).toHaveText('10')
      await page.waitForLoadState('networkidle')
      await expect(page.getByTestId('se-claim')).toHaveCount(0)
      expect(await coinsOf(84)).toBe(10)
      expect(await ledgerOf(84)).toHaveLength(0)
    } finally {
      await teardown(84)
    }
  })

  test('SEC-05 guests 401, cross-site POST 403, answers are private no-store, others never see the tile, no Twitch name or id leaks', async ({ page, context, baseURL, playwright }) => {
    const [owner, other] = [await setup({ n: 85 }), await setup({ n: 86, link: null, coins: null })]
    const guest = await playwright.request.newContext({ baseURL: baseURL! })
    try {
      expect((await guest.get(API)).status()).toBe(401)
      expect((await guest.post(API, { headers: same(baseURL) })).status()).toBe(401)
      await guest.dispose()

      await signInAs(context, baseURL, owner)
      expect((await context.request.post(API, { headers: { origin: 'https://evil.example' } })).status()).toBe(403)
      expect(await coinsOf(85)).toBe(10)
      const get_ = await context.request.get(API)
      expect(get_.headers()['cache-control']).toContain('no-store')
      expect(get_.headers()['cache-control']).toContain('private')
      const claimed = await context.request.post(API, { headers: same(baseURL) })
      expect(claimed.headers()['cache-control']).toContain('no-store')
      const body = JSON.stringify(await claimed.json())
      for (const leak of [twitchOf(85), rowName(85), 'row_id']) expect(body.toLowerCase()).not.toContain(leak)

      // The owner looking at someone else's profile gets no tile
      await page.goto(`/profiles/${other.id}`)
      await expect(page.getByTestId('wallet-forest-coins')).toBeVisible()
      await page.waitForLoadState('networkidle')
      await expect(page.getByTestId('se-claim')).toHaveCount(0)
    } finally {
      await teardown(85)
      await teardown(86)
    }
  })

  let n = 86
  for (const scheme of ['light', 'dark'] as const) {
    for (const [device, size] of [['desktop', { width: 1280, height: 800 }], ['phone', { width: 375, height: 812 }]] as const) {
      const mine = ++n
      test(`SEC-06 axe on the claim tile (${scheme}, ${device})`, async ({ page, context, baseURL }) => {
        await page.emulateMedia({ colorScheme: scheme })
        await page.setViewportSize(size)
        const m = await setup({ n: mine })
        try {
          await signInAs(context, baseURL, m)
          await page.goto(`/profiles/${m.id}`)
          await expect(page.getByTestId('se-claim-button')).toBeVisible()
          expect(await serious(page), 'claimable').toEqual([])
          await page.getByTestId('se-claim-button').click()
          await expect(page.getByTestId('se-claim-result')).toContainText('+150')
          expect(await serious(page), 'claimed').toEqual([])
        } finally {
          await teardown(mine)
        }
      })
    }
  }

  test('SEC-07 on a 375px phone the tile, before and after the claim, never scrolls the page sideways', async ({ page, context, baseURL }) => {
    const m = await setup({ n: 91, coins: 1234567 })
    try {
      await page.setViewportSize({ width: 375, height: 812 })
      await signInAs(context, baseURL, m)
      await page.goto(`/profiles/${m.id}`)
      await expect(page.getByTestId('se-claim-button')).toBeVisible()
      await expect.poll(() => fits(page)).toBe(true)
      const box = await page.getByTestId('se-claim-button').boundingBox()
      expect(box!.height).toBeGreaterThanOrEqual(44)
      await page.getByTestId('se-claim-button').click()
      await expect(page.getByTestId('se-claim-result')).toContainText('+1,234,567')
      await expect.poll(() => fits(page)).toBe(true)
    } finally {
      await teardown(91)
    }
  })

  test('SEC-09 keyboard-only Tab + Enter claims once; a double-click on a slow POST sends one request and credits once', async ({ page, context, baseURL }) => {
    const [kb, dbl] = [await setup({ n: 93 }), await setup({ n: 94 })]
    try {
      await signInAs(context, baseURL, kb)
      await page.goto(`/profiles/${kb.id}`)
      const button = page.getByTestId('se-claim-button')
      await expect(button).toBeVisible()
      for (let i = 0; i < 60 && !(await button.evaluate(e => e === document.activeElement)); i++) await page.keyboard.press('Tab')
      await expect(button).toBeFocused()
      await page.keyboard.press('Enter')
      await expect(page.getByTestId('se-claim-result')).toContainText('+150')
      await expect(page.getByTestId('se-claim-result')).toBeFocused() // focus moves to the result, not to BODY
      expect(await page.evaluate(() => document.activeElement?.getAttribute('data-testid'))).toBe('se-claim-result')
      expect(await coinsOf(93)).toBe(160)

      await signInAs(context, baseURL, dbl)
      let posts = 0
      await page.route(`**${API}`, async (route) => {
        if (route.request().method() === 'POST') {
          posts++
          await new Promise(done => setTimeout(done, 1200))
        }
        await route.continue()
      })
      await page.goto(`/profiles/${dbl.id}`)
      await expect(button).toBeVisible()
      await button.dblclick()
      await expect(page.getByTestId('se-claim-result')).toContainText('+150')
      expect(posts).toBe(1)
      expect(await coinsOf(94)).toBe(160)
      expect(await ledgerOf(94)).toHaveLength(1)
    } finally {
      await teardown(93)
      await teardown(94)
    }
  })

  test('SEC-10 a failed claim shows an alert, keeps the button, and the retry then claims', async ({ page, context, baseURL }) => {
    const m = await setup({ n: 95 })
    try {
      await signInAs(context, baseURL, m)
      let fail = true
      await page.route(`**${API}`, async (route) => {
        if (route.request().method() === 'POST' && fail) {
          fail = false
          return route.fulfill({ status: 500, contentType: 'application/json', body: '{}' })
        }
        await route.continue()
      })
      await page.goto(`/profiles/${m.id}`)
      await page.getByTestId('se-claim-button').click()
      await expect(page.getByRole('alert')).toContainText('領取失敗')
      expect(await coinsOf(95)).toBe(10)
      await page.getByTestId('se-claim-button').click()
      await expect(page.getByTestId('se-claim-result')).toContainText('+150')
      await expect(page.getByRole('alert')).toHaveCount(0)
      expect(await coinsOf(95)).toBe(160)
    } finally {
      await teardown(95)
    }
  })

  test('SEC-11 Twitch id held by another row: tile says to ask EaglePB2, GET 200 conflict, POST 409, nothing written', async ({ page, context, baseURL }) => {
    const [victim, holder] = [await setup({ n: 96 }), await setup({ n: 97, link: null, coins: null })]
    try {
      // The holder's row already carries the victim's Twitch id, so the victim's name-matched row cannot take it
      await put('streamelements_points', [{ twitch_username: rowName(97), raw_points: 400, standardized_coins: 40, twitch_user_id: twitchOf(96), claimed_by: holder.id, claimed_at: new Date().toISOString() }])
      await signInAs(context, baseURL, victim)
      expect(await (await context.request.get(API)).json()).toEqual({ status: 'conflict', coins: null, balance: 10 })
      expect((await context.request.post(API, { headers: same(baseURL) })).status()).toBe(409)
      await page.goto(`/profiles/${victim.id}`)
      await expect(page.getByTestId('se-claim-result')).toContainText('請聯絡 EaglePB2')
      await expect(page.getByTestId('se-claim-result')).toContainText('please ask EaglePB2')
      await expect(page.getByTestId('se-claim-button')).toHaveCount(0)
      expect(await serious(page)).toEqual([])
      expect(await coinsOf(96)).toBe(10)
      expect(await ledgerOf(96)).toHaveLength(0)
    } finally {
      await teardown(96)
      await teardown(97)
    }
  })

  // Screenshots: SHOTS=1 only. Written outside the repo. Invented members only.
  test('SEC-08 screenshots: claimable and claimed, light and dark (SHOTS=1)', async ({ page, context, baseURL }) => {
    test.skip(!process.env.SHOTS, 'set SHOTS=1 to write screenshots')
    const dir = process.env.SHOTS_DIR || 'D:/Owner/Documents/GitHub/ForestWorkWebsite-FixedCommitTimeline/5. Screenshots'
    mkdirSync(dir, { recursive: true })
    await page.setViewportSize({ width: 1280, height: 800 })
    const m = await setup({ n: 92 })
    try {
      await signInAs(context, baseURL, m)
      for (const scheme of ['light', 'dark'] as const) {
        await page.emulateMedia({ colorScheme: scheme })
        await page.goto(`/profiles/${m.id}`)
        await expect(page.getByTestId('se-claim-button')).toBeVisible()
        await page.waitForLoadState('networkidle')
        await page.screenshot({ path: join(dir, `se-claim-claimable-${scheme}.png`), fullPage: true })
      }
      await page.getByTestId('se-claim-button').click()
      await expect(page.getByTestId('se-claim-result')).toContainText('+150')
      for (const scheme of ['dark', 'light'] as const) {
        await page.emulateMedia({ colorScheme: scheme })
        await page.screenshot({ path: join(dir, `se-claim-claimed-${scheme}.png`), fullPage: true })
      }
    } finally {
      await teardown(92)
    }
  })
})
