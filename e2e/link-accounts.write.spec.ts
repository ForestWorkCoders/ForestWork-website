// Link Twitch / YouTube accounts (WL39b, #498, PR A + B). Date: 2026-12-25.
// WRITES member_linked_accounts (and discord_users for the callback runs). Runs only via `pnpm e2e:local`, against the local stack.
// Scenarios: LNK-01 own list only, safe fields only; LNK-02 show/hide toggle and unlink; LNK-03 no session 401, bad provider 400,
//   bad body 400, cross-site 403; LNK-04 the link-mode callback through the Discord stub (scripts/e2e-discord-stub.mjs): a verified
//   hidden Twitch is linked and private, an unverified YouTube and a Steam entry are ignored, a plain login stays `identify`;
//   LNK-05 an account another member linked is not taken over; LNK-06 a failing connections call still signs the member in.
// PR B: LNK-07 the owner sees the Linked accounts tab and panel, others and guests do not; LNK-08 an opted-in link shows on the
//   public profile (hidden ones never reach the page or the API); LNK-09 the callback flags show once, are cleared from the URL and pass axe in each alert state (light + dark);
//   LNK-10 axe on the panel (light + dark, desktop + phone); LNK-11 screenshots (SHOTS=1 only; waits until every icon has loaded);
//   LNK-12 a callback member with no member_profiles row gets link=noprofile and nothing is written;
//   LNK-13 on a 375px phone neither the public chips (long Latin and CJK names) nor the owner's panel make the page scroll sideways.
// Each test owns its members, so the file passes in any order. Rows are inserted and removed through the local REST API with the
// local secret key (the table has no grants for anyone else). Members 9000000000000000{51,52,53,54} are not in the seed.
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import type { APIRequestContext, Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { test, expect } from './write-fixtures'
import { MEMBERS, signInAs } from './session'

const [URL_, KEY] = [process.env.E2E_SUPABASE_URL, process.env.E2E_SUPABASE_SECRET_KEY]
const TABLE = `${URL_}/rest/v1/member_linked_accounts`
const HEADERS = { 'apikey': KEY!, 'authorization': `Bearer ${KEY}`, 'content-type': 'application/json' }
const API = '/api/members/linked-accounts'
const PROFILES = `${URL_}/rest/v1/member_profiles`

const USERS = `${URL_}/rest/v1/discord_users`
const post = (url: string, rows: object[]) => fetch(url, { method: 'POST', headers: { ...HEADERS, prefer: 'resolution=ignore-duplicates' }, body: JSON.stringify(rows) })

/** The link table has an FK to member_profiles (which has one to discord_users): a callback member that is not in the seed needs both rows first. */
async function addProfile(id: string) {
  expect((await post(USERS, [{ discord_id: id, username: `e2e_${id.slice(-2)}` }])).ok).toBe(true)
  expect((await post(PROFILES, [{ discord_id: id }])).ok).toBe(true)
}
/** Seeded members that have a discord_users row but no member_profiles row (pine); nothing to clean up afterwards. */
const ensureProfile = async (id: string) => expect((await post(PROFILES, [{ discord_id: id }])).ok).toBe(true)
const dropProfile = async (id: string) => {
  await fetch(`${PROFILES}?discord_id=eq.${id}`, { method: 'DELETE', headers: HEADERS })
  await fetch(`${USERS}?discord_id=eq.${id}`, { method: 'DELETE', headers: HEADERS })
}

type Row = { discord_id: string, provider: string, provider_account_id: string, name: string, show_on_profile?: boolean }
const insert = async (rows: Row[]) => expect((await fetch(TABLE, { method: 'POST', headers: HEADERS, body: JSON.stringify(rows) })).ok).toBe(true)
const remove = (ids: string[]) => fetch(`${TABLE}?discord_id=in.(${ids.join(',')})`, { method: 'DELETE', headers: HEADERS })
const rowsOf = async (id: string): Promise<(Row & { verified: boolean, source: string })[]> =>
  (await fetch(`${TABLE}?discord_id=eq.${id}&order=provider`, { headers: HEADERS })).json()

/** login (link mode) then callback, by hand: the state cookie is Secure on this build, so it is passed as a header. */
async function linkLogin(request: APIRequestContext, member: string, scenario: string) {
  const login = await request.get('/api/auth/discord/login?link=1&redirect=/profiles/x', { maxRedirects: 0 })
  expect(login.status()).toBe(302)
  const authorize = new URL(login.headers().location!)
  const cookie = login.headers()['set-cookie']!.split(';')[0]!
  const callback = await request.get(`/api/auth/discord/callback?code=${member}-${scenario}&state=${authorize.searchParams.get('state')}`, { maxRedirects: 0, headers: { cookie } })
  return { authorize, callback, location: new URL(callback.headers().location!, 'http://x') }
}

const serious = async (page: Page) => {
  const res = await new AxeBuilder({ page }).include('[data-testid="linked-accounts"]').analyze()
  return res.violations.filter(v => v.impact === 'serious' || v.impact === 'critical').map(v => `${v.id}: ${v.nodes[0]!.target.join(' ')}`)
}
/** Nuxt Icon fetches icons the build scan missed (names in scripts, v-for data) on demand after hydration, as a CSS mask (<span>) or inline <svg>: a shot taken early shows empty boxes. */
async function iconsLoaded(page: Page) {
  await page.waitForLoadState('networkidle')
  await expect.poll(() => page.evaluate(() => [...document.querySelectorAll('.iconify')].every((el) => {
    if (el instanceof SVGElement) return el.childElementCount > 0
    const mask = getComputedStyle(el).maskImage
    return mask !== 'none' && mask !== ''
  }))).toBe(true)
}

test.describe('linked accounts (writes)', () => {
  test.beforeAll(() => {
    test.skip(!URL_ || !KEY, 'E2E_SUPABASE_URL / E2E_SUPABASE_SECRET_KEY are set by pnpm e2e:local')
  })

  test('LNK-01 a member lists only their own links, with the safe fields only', async ({ context, baseURL }) => {
    const [ember, fern] = [MEMBERS.ember.id, MEMBERS.fern.id]
    await remove([ember, fern])
    await insert([
      { discord_id: ember, provider: 'twitch', provider_account_id: '111111111', name: 'ember_stream' },
      { discord_id: fern, provider: 'youtube', provider_account_id: `UC${'f'.repeat(22)}`, name: 'Fern Channel' }
    ])
    try {
      await signInAs(context, baseURL, MEMBERS.ember)
      const res = await context.request.get(API)
      expect(res.status()).toBe(200)
      expect(res.headers()['cache-control']).toContain('no-store')
      const list = await res.json()
      expect(list).toHaveLength(1)
      expect(Object.keys(list[0]).sort()).toEqual(['linked_at', 'name', 'provider', 'show_on_profile'])
      expect(list[0]).toMatchObject({ provider: 'twitch', name: 'ember_stream', show_on_profile: false })
    } finally {
      await remove([ember, fern])
    }
  })

  test('LNK-02 the owner shows and hides a link, then unlinks it; nothing else changes', async ({ context, baseURL }) => {
    const [moss, pine] = [MEMBERS.moss.id, MEMBERS.pine.id]
    await remove([moss, pine])
    await ensureProfile(pine)
    await insert([
      { discord_id: moss, provider: 'twitch', provider_account_id: '222222222', name: 'moss_stream' },
      { discord_id: pine, provider: 'twitch', provider_account_id: '333333333', name: 'pine_stream' }
    ])
    try {
      await signInAs(context, baseURL, MEMBERS.moss)
      const same = { origin: baseURL! }
      expect((await context.request.patch(`${API}/twitch`, { data: { show_on_profile: true }, headers: same })).status()).toBe(200)
      expect((await rowsOf(moss))[0]!.show_on_profile).toBe(true)
      expect((await context.request.patch(`${API}/twitch`, { data: { show_on_profile: false }, headers: same })).status()).toBe(200)
      expect((await rowsOf(moss))[0]!.show_on_profile).toBe(false)
      expect((await context.request.patch(`${API}/youtube`, { data: { show_on_profile: true }, headers: same })).status(), 'not linked').toBe(404)

      expect(await (await context.request.delete(`${API}/twitch`, { headers: same })).json()).toEqual({ removed: true })
      expect(await rowsOf(moss)).toHaveLength(0)
      expect(await (await context.request.delete(`${API}/twitch`, { headers: same })).json()).toEqual({ removed: false })
      expect(await rowsOf(pine), 'another member untouched').toHaveLength(1)
    } finally {
      await remove([moss, pine])
    }
  })

  test('LNK-03 refusals: no session 401, unknown provider 400, bad body 400, cross-site 403', async ({ context, baseURL, playwright }) => {
    const guest = await playwright.request.newContext({ baseURL: baseURL! })
    const same = { origin: baseURL! }
    expect((await guest.get(API)).status()).toBe(401)
    expect((await guest.delete(`${API}/twitch`, { headers: same })).status()).toBe(401)
    expect((await guest.patch(`${API}/twitch`, { data: { show_on_profile: true }, headers: same })).status()).toBe(401)
    await guest.dispose()

    await signInAs(context, baseURL, MEMBERS.stranger)
    expect((await context.request.delete(`${API}/steam`, { headers: same })).status()).toBe(400)
    expect((await context.request.patch(`${API}/steam`, { data: { show_on_profile: true }, headers: same })).status()).toBe(400)
    for (const data of [{}, { show_on_profile: 'true' }, { show_on_profile: 1 }, null]) {
      expect((await context.request.patch(`${API}/twitch`, { data, headers: same })).status(), JSON.stringify(data)).toBe(400)
    }
    expect((await context.request.patch(`${API}/twitch`, { data: { show_on_profile: true } })).status(), 'no Origin').toBe(403)
    expect((await context.request.delete(`${API}/twitch`, { headers: { origin: 'https://evil.example' } })).status(), 'foreign Origin').toBe(403)
  })

  test('LNK-04 link-mode callback: hidden verified Twitch linked and private; unverified YouTube and Steam ignored', async ({ playwright, baseURL }) => {
    const id = '900000000000000051'
    await remove([id])
    await addProfile(id)
    const request = await playwright.request.newContext({ baseURL: baseURL! })
    try {
      const plain = await request.get('/api/auth/discord/login', { maxRedirects: 0 })
      expect(new URL(plain.headers().location!).searchParams.get('scope')).toBe('identify')

      const { authorize, callback, location } = await linkLogin(request, id, 'ok')
      expect(authorize.searchParams.get('scope')).toBe('identify connections')
      expect(authorize.searchParams.get('prompt')).toBeNull()
      expect(callback.status()).toBe(302)
      expect(location.pathname).toBe('/profiles/x')
      expect(location.searchParams.get('linked')).toBe('twitch')
      expect(callback.headers()['set-cookie']).toContain('fw_session=')

      const rows = await rowsOf(id)
      expect(rows).toHaveLength(1)
      expect(rows[0]).toMatchObject({ provider: 'twitch', provider_account_id: '100000051', name: 'e2e_streamer', verified: true, source: 'discord', show_on_profile: false })

      const refresh = await request.get('/api/auth/discord/login?link=1&refresh=1', { maxRedirects: 0 })
      expect(new URL(refresh.headers().location!).searchParams.get('prompt')).toBe('none')
    } finally {
      await request.dispose()
      await remove([id])
      await dropProfile(id)
    }
  })

  test('LNK-05 an account another member already linked is not taken over', async ({ playwright, baseURL }) => {
    const [id, owner] = ['900000000000000053', '900000000000000054']
    await remove([id, owner])
    await addProfile(owner)
    await insert([{ discord_id: owner, provider: 'twitch', provider_account_id: '123456789', name: 'original_owner' }])
    await addProfile(id)
    const request = await playwright.request.newContext({ baseURL: baseURL! })
    try {
      const { location } = await linkLogin(request, id, 'taken')
      expect(location.searchParams.get('link')).toBe('taken')
      expect(location.searchParams.get('linked')).toBe('none')
      expect(await rowsOf(id)).toHaveLength(0)
      expect((await rowsOf(owner))[0]).toMatchObject({ provider_account_id: '123456789', name: 'original_owner' })
    } finally {
      await request.dispose()
      await remove([id, owner])
      await dropProfile(id)
      await dropProfile(owner)
    }
  })

  test('LNK-06 when Discord fails on the connections call the member is still signed in and nothing is linked', async ({ playwright, baseURL }) => {
    const id = '900000000000000052'
    await remove([id])
    const request = await playwright.request.newContext({ baseURL: baseURL! })
    try {
      const { callback, location } = await linkLogin(request, id, 'fail')
      expect(location.searchParams.get('link')).toBe('error')
      expect(callback.headers()['set-cookie']).toContain('fw_session=')
      expect(await rowsOf(id)).toHaveLength(0)
    } finally {
      await request.dispose()
      await remove([id])
    }
  })
  // Each of these tests owns a member of its own (the tests of one file run in parallel); none is in the seed
  const member = (n: number) => ({ id: `9000000000000000${n}`, username: `e2e_link_${n}`, global_name: `E2E Link ${n}`, avatar: null })
  // A provider account belongs to one member, so each member gets accounts of its own
  const twitchOf = (id: string) => `55${id.slice(-2)}0000`
  const youtubeOf = (id: string) => `UC${id.slice(-2)}${'h'.repeat(20)}`
  const seedLinks = async (ember: string) => {
    await addProfile(ember)
    await insert([
      { discord_id: ember, provider: 'twitch', provider_account_id: twitchOf(ember), name: 'ember_stream', show_on_profile: true },
      { discord_id: ember, provider: 'youtube', provider_account_id: youtubeOf(ember), name: 'Ember Hidden Channel', show_on_profile: false }
    ])
  }
  const cleanup = async (id: string) => {
    await remove([id])
    await dropProfile(id)
  }

  test('LNK-07 only the owner sees the Linked accounts tab and panel; others and guests do not', async ({ page, context, baseURL, playwright }) => {
    const [owner, other] = [member(61), member(62)]
    const ember = owner.id
    await seedLinks(ember)
    try {
      const guest = await playwright.request.newContext({ baseURL: baseURL! })
      await page.goto(`/profiles/${ember}`)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await expect(page.getByRole('tab', { name: /連結 · Links/ })).toHaveCount(0)
      await expect(page.getByTestId('linked-accounts')).toHaveCount(0)
      await guest.dispose()

      await signInAs(context, baseURL, other)
      await page.goto(`/profiles/${ember}`)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await expect(page.getByRole('tab', { name: /連結 · Links/ })).toHaveCount(0)
      await expect(page.getByTestId('linked-accounts')).toHaveCount(0)

      await signInAs(context, baseURL, owner)
      await page.goto(`/profiles/${ember}`)
      await page.getByRole('tab', { name: /連結 · Links/ }).click()
      await expect(page.getByTestId('linked-accounts')).toBeVisible()
      await expect(page.getByTestId('linked-twitch')).toContainText('ember_stream')
      await expect(page.getByTestId('linked-youtube')).toContainText('Ember Hidden Channel')
      await expect(page).toHaveURL(/tab=links/)
    } finally {
      await cleanup(ember)
    }
  })

  test('LNK-08 an opted-in link shows on the public profile; a hidden one never reaches the page or the API', async ({ page, request }) => {
    const ember = member(63).id
    await seedLinks(ember)
    try {
      await page.goto(`/profiles/${ember}`)
      const chip = page.getByTestId('profile-link-twitch')
      await expect(chip).toContainText('ember_stream')
      await expect(chip).toHaveAttribute('href', 'https://twitch.tv/ember_stream')
      await expect(chip).toHaveAttribute('rel', /noopener/)
      await expect(page.getByTestId('profile-link-youtube')).toHaveCount(0)
      const html = await page.content()
      for (const leak of [youtubeOf(ember), 'Ember Hidden Channel', twitchOf(ember)]) expect(html, leak).not.toContain(leak)

      const res = await request.get(`/api/members/${ember}/profile`)
      expect(res.headers()['cache-control']).toContain('public')
      const body = await res.text()
      for (const leak of [youtubeOf(ember), 'Ember Hidden Channel', twitchOf(ember)]) expect(body, leak).not.toContain(leak)
      expect((JSON.parse(body) as { links: unknown[] }).links).toEqual([{ provider: 'twitch', name: 'ember_stream', url: 'https://twitch.tv/ember_stream' }])

      // The owner opts the second one in: the YouTube chip points at the channel
      await remove([ember])
      await insert([{ discord_id: ember, provider: 'youtube', provider_account_id: youtubeOf(ember), name: 'Ember Channel', show_on_profile: true }])
      await page.goto(`/profiles/${ember}`)
      await expect(page.getByTestId('profile-link-youtube')).toHaveAttribute('href', `https://www.youtube.com/channel/${youtubeOf(ember)}`)
    } finally {
      await cleanup(ember)
    }
  })

  test('LNK-09 the callback flags show their message once and are cleared from the URL', async ({ page, context, baseURL }) => {
    const owner = member(64)
    const ember = owner.id
    await addProfile(ember)
    await signInAs(context, baseURL, owner)
    for (const [flags, text] of [['linked=twitch', /已連結 · Linked: twitch/], ['linked=none&link=taken', /已連結到其他成員/], ['link=error', /無法讀取/]] as const) {
      await page.goto(`/profiles/${ember}?tab=links&${flags}`)
      await expect(page.getByRole('status').filter({ hasText: text })).toBeVisible()
      for (const scheme of ['light', 'dark'] as const) {
        await page.emulateMedia({ colorScheme: scheme })
        expect(await serious(page), `${flags} ${scheme}`).toEqual([])
      }
      await page.emulateMedia({ colorScheme: null })
      await expect(page).not.toHaveURL(/[?&](linked|link)=/)
      await expect(page).toHaveURL(/tab=links/)
      await page.reload()
      await expect(page.getByTestId('linked-accounts')).toBeVisible()
      await expect(page.getByText(text)).toHaveCount(0)
    }
    await cleanup(ember)
  })

  let n = 0
  for (const scheme of ['light', 'dark'] as const) {
    for (const [device, size] of [['desktop', { width: 1280, height: 800 }], ['phone', { width: 375, height: 812 }]] as const) {
      const idx = ++n
      test(`LNK-10 axe on the Linked accounts panel (${scheme}, ${device})`, async ({ page, context, baseURL }) => {
        await page.emulateMedia({ colorScheme: scheme })
        await page.setViewportSize(size)
        const owner = member(65 + idx)
        const ember = owner.id
        await seedLinks(ember)
        try {
          await signInAs(context, baseURL, owner)
          await page.goto(`/profiles/${ember}?tab=links`)
          await expect(page.getByTestId('linked-twitch')).toBeVisible()
          expect(await serious(page)).toEqual([])
        } finally {
          await cleanup(ember)
        }
      })
    }
  }

  test('LNK-12 a member without a member_profiles row is told so and nothing is linked', async ({ playwright, baseURL }) => {
    const id = member(72).id // no addProfile: the callback creates the discord_users row, the FK has no profile to point at
    await remove([id])
    const request = await playwright.request.newContext({ baseURL: baseURL! })
    try {
      const { location } = await linkLogin(request, id, 'ok')
      expect(location.searchParams.get('link')).toBe('noprofile')
      expect(await rowsOf(id)).toHaveLength(0)
    } finally {
      await request.dispose()
      await cleanup(id)
    }
  })

  test('LNK-13 on a 375px phone long chip names and the panel never scroll the page sideways', async ({ page, context, baseURL }) => {
    const [owner, pub] = [member(90), member(91)]
    await seedLinks(owner.id)
    await seedLinks(pub.id)
    await remove([pub.id])
    await insert([
      { discord_id: pub.id, provider: 'twitch', provider_account_id: twitchOf(pub.id), name: 'a_very_long_streamer_display_name_of_forty', show_on_profile: true },
      { discord_id: pub.id, provider: 'youtube', provider_account_id: youtubeOf(pub.id), name: '森林工作室的長長長長長長長長長頻道名稱', show_on_profile: true }
    ])
    const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)
    try {
      await page.setViewportSize({ width: 375, height: 812 })
      await page.goto(`/profiles/${pub.id}`)
      await expect(page.getByTestId('profile-link-twitch')).toBeVisible()
      await expect(page.getByTestId('profile-link-youtube')).toBeVisible()
      await expect.poll(fits).toBe(true)

      await signInAs(context, baseURL, owner)
      await page.goto(`/profiles/${owner.id}?tab=links`)
      await expect(page.getByTestId('linked-twitch')).toBeVisible()
      await expect.poll(fits).toBe(true)
    } finally {
      await cleanup(owner.id)
      await cleanup(pub.id)
    }
  })

  // Screenshots: SHOTS=1 only. Written outside the repo, so a normal run never touches the disk. Seeded fake names only.
  test('LNK-11 screenshots: owner panel and public chips, light and dark (SHOTS=1)', async ({ page, context, baseURL }) => {
    test.skip(!process.env.SHOTS, 'set SHOTS=1 to write screenshots')
    const dir = process.env.SHOTS_DIR || 'D:/Owner/Documents/GitHub/ForestWorkWebsite-FixedCommitTimeline/5. Screenshots'
    mkdirSync(dir, { recursive: true })
    await page.setViewportSize({ width: 1280, height: 800 })
    const [owner, pub] = [member(70), member(71)]
    await seedLinks(owner.id)
    await seedLinks(pub.id)
    await remove([pub.id]) // both chips public on the second member
    await insert([
      { discord_id: pub.id, provider: 'twitch', provider_account_id: twitchOf(pub.id), name: 'ember_stream', show_on_profile: true },
      { discord_id: pub.id, provider: 'youtube', provider_account_id: youtubeOf(pub.id), name: 'Ember Channel', show_on_profile: true }
    ])
    try {
      await signInAs(context, baseURL, owner)
      for (const scheme of ['light', 'dark'] as const) {
        await page.emulateMedia({ colorScheme: scheme })
        await page.goto(`/profiles/${owner.id}?tab=links`)
        await expect(page.getByTestId('linked-twitch')).toBeVisible()
        await iconsLoaded(page)
        await page.screenshot({ path: join(dir, `link-accounts-owner-${scheme}.png`), fullPage: true })
      }
      await context.clearCookies()
      for (const scheme of ['light', 'dark'] as const) {
        await page.emulateMedia({ colorScheme: scheme })
        await page.goto(`/profiles/${pub.id}`)
        await expect(page.getByTestId('profile-link-twitch')).toBeVisible()
        await expect(page.getByTestId('profile-link-youtube')).toBeVisible()
        await iconsLoaded(page)
        await page.screenshot({ path: join(dir, `link-accounts-public-${scheme}.png`), fullPage: true })
      }
    } finally {
      await cleanup(owner.id)
      await cleanup(pub.id)
    }
  })
})
