// Link Twitch / YouTube accounts (WL39b, #498, PR A). Date: 2026-12-24.
// WRITES member_linked_accounts (and discord_users for the callback runs). Runs only via `pnpm e2e:local`, against the local stack.
// Scenarios: LNK-01 own list only, safe fields only; LNK-02 show/hide toggle and unlink; LNK-03 no session 401, bad provider 400,
//   bad body 400, cross-site 403; LNK-04 the link-mode callback through the Discord stub (scripts/e2e-discord-stub.mjs): a verified
//   hidden Twitch is linked and private, an unverified YouTube and a Steam entry are ignored, a plain login stays `identify`;
//   LNK-05 an account another member linked is not taken over; LNK-06 a failing connections call still signs the member in.
// Each test owns its members, so the file passes in any order. Rows are inserted and removed through the local REST API with the
// local secret key (the table has no grants for anyone else). Callback members 9000000000000000{51,52,53} are not in the seed.
import type { APIRequestContext } from '@playwright/test'
import { test, expect } from './write-fixtures'
import { MEMBERS, signInAs } from './session'

const [URL_, KEY] = [process.env.E2E_SUPABASE_URL, process.env.E2E_SUPABASE_SECRET_KEY]
const TABLE = `${URL_}/rest/v1/member_linked_accounts`
const HEADERS = { 'apikey': KEY!, 'authorization': `Bearer ${KEY}`, 'content-type': 'application/json' }
const API = '/api/members/linked-accounts'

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
    }
  })

  test('LNK-05 an account another member already linked is not taken over', async ({ playwright, baseURL }) => {
    const [id, owner] = ['900000000000000053', MEMBERS.pine.id]
    await remove([id, owner])
    await insert([{ discord_id: owner, provider: 'twitch', provider_account_id: '123456789', name: 'original_owner' }])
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
})
