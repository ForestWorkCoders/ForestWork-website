// Twitch watch (#515, WL42): the poll logic with Twitch and the database stubbed. Run with: pnpm test
import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { chatterIds, createTwitchApi, liveBroadcasters, pollPartners, runSlot, POLL_MINUTES } from '../server/utils/twitchWatch.ts'
import type { Partner, TwitchApi, WatchDb } from '../server/utils/twitchWatch.ts'
import { twitchRedirectUri } from '../server/utils/twitchWatch.ts'

type Reply = { status?: number, body?: unknown, headers?: Record<string, string> }
const json = (r: Reply) => new Response(JSON.stringify(r.body ?? {}), { status: r.status ?? 200, headers: r.headers })

/** A fetch stub: token requests are answered by `tokens`, Helix calls by `route(url)`. Every call is recorded. */
function stubFetch(route: (url: URL, n: number) => Reply, tokens: (n: number) => Reply = n => ({ body: { access_token: `tok${n}`, expires_in: 3600 } })) {
  const calls: { url: string, auth: string | null }[] = []
  let tokenN = 0
  const fn = (async (input: URL | string, init?: RequestInit) => {
    const url = new URL(String(input))
    const auth = new Headers(init?.headers).get('authorization')
    calls.push({ url: url.toString(), auth })
    if (url.host === 'id.twitch.tv') return json(tokens(++tokenN))
    return json(route(url, calls.filter(c => !c.url.includes('id.twitch.tv')).length))
  }) as typeof fetch
  return { fn, calls }
}
const api = (fn: typeof fetch, now = () => 0) => createTwitchApi({ clientId: 'cid', clientSecret: 'sec', fetchFn: fn, now })

describe('runSlot', () => {
  test('is the same for every moment of one 5-minute slot and changes at the boundary', () => {
    const t = Date.UTC(2026, 11, 25, 10, 0, 0)
    assert.equal(POLL_MINUTES, 5)
    assert.equal(runSlot(t), runSlot(t + 4 * 60_000 + 59_000))
    assert.equal(runSlot(t) + 1, runSlot(t + 5 * 60_000))
  })
})

describe('createTwitchApi', () => {
  test('gets one app token, reuses it, and sends Client-Id and Bearer', async () => {
    const s = stubFetch(() => ({ body: { data: [] } }))
    const a = api(s.fn)
    await a.get('/streams', [['user_id', '1']])
    await a.get('/streams', [['user_id', '2']])
    assert.equal(s.calls.filter(c => c.url.includes('id.twitch.tv')).length, 1)
    assert.equal(s.calls.at(-1)!.auth, 'Bearer tok1')
  })

  test('a 401 fetches a fresh token and retries once', async () => {
    const s = stubFetch((_u, n) => (n === 1 ? { status: 401 } : { body: { data: [] } }))
    const res = await api(s.fn).get('/streams', [])
    assert.equal(res.status, 200)
    assert.equal(s.calls.filter(c => c.url.includes('id.twitch.tv')).length, 2)
    assert.equal(s.calls.at(-1)!.auth, 'Bearer tok2')
  })

  test('a token that is about to expire is renewed', async () => {
    let t = 0
    const s = stubFetch(() => ({ body: { data: [] } }), n => ({ body: { access_token: `tok${n}`, expires_in: 100 } }))
    const a = api(s.fn, () => t)
    await a.get('/streams', [])
    t = 50_000 // inside the last minute of the token
    await a.get('/streams', [])
    assert.equal(s.calls.filter(c => c.url.includes('id.twitch.tv')).length, 2)
  })

  test('a failed token request throws', async () => {
    const s = stubFetch(() => ({}), () => ({ status: 500 }))
    await assert.rejects(api(s.fn).get('/streams', []), /token request failed/)
  })

  test('reads the rate-limit reset header', async () => {
    const s = stubFetch(() => ({ status: 429, headers: { 'ratelimit-reset': '1800000000' } }))
    assert.equal((await api(s.fn).get('/chat/chatters', [])).resetAt, 1_800_000_000_000)
  })
})

describe('liveBroadcasters', () => {
  test('only type live counts; offline partners are absent', async () => {
    const s = stubFetch(() => ({ body: { data: [{ user_id: '1', type: 'live' }, { user_id: '2', type: '' }] } }))
    assert.deepEqual([...await liveBroadcasters(api(s.fn), ['1', '2', '3'])], ['1'])
  })

  test('asks 100 ids at a time', async () => {
    const s = stubFetch(() => ({ body: { data: [] } }))
    await liveBroadcasters(api(s.fn), Array.from({ length: 150 }, (_, i) => String(i + 1)))
    const streamCalls = s.calls.filter(c => c.url.includes('/streams'))
    assert.equal(streamCalls.length, 2)
    assert.equal(new URL(streamCalls[0]!.url).searchParams.getAll('user_id').length, 100)
  })

  test('an API failure throws (no list, no poll)', async () => {
    const s = stubFetch(() => ({ status: 500 }))
    await assert.rejects(liveBroadcasters(api(s.fn), ['1']), /HTTP 500/)
  })
})

describe('chatterIds', () => {
  test('follows the cursor across pages and sends moderator_id', async () => {
    const s = stubFetch((u) => {
      const after = u.searchParams.get('after')
      if (!after) return { body: { data: [{ user_id: 'a' }, { user_id: 'b' }], pagination: { cursor: 'c1' } } }
      if (after === 'c1') return { body: { data: [{ user_id: 'c' }], pagination: { cursor: 'c2' } } }
      return { body: { data: [{ user_id: 'd' }], pagination: {} } }
    })
    assert.deepEqual(await chatterIds(api(s.fn), '10', '99'), { ok: true, ids: ['a', 'b', 'c', 'd'] })
    const first = new URL(s.calls.find(c => c.url.includes('/chat/chatters'))!.url)
    assert.equal(first.searchParams.get('moderator_id'), '99')
    assert.equal(first.searchParams.get('broadcaster_id'), '10')
  })

  test('401 and 403 are results, not exceptions', async () => {
    // a 401 is retried once with a fresh token; the stub keeps answering 401, so the result is 401
    assert.deepEqual(await chatterIds(api(stubFetch(() => ({ status: 401 })).fn), '10', '99'), { ok: false, status: 401, rateLimited: false })
    assert.deepEqual(await chatterIds(api(stubFetch(() => ({ status: 403 })).fn), '10', '99'), { ok: false, status: 403, rateLimited: false })
  })

  test('429 is flagged as rate limited', async () => {
    assert.deepEqual(await chatterIds(api(stubFetch(() => ({ status: 429 })).fn), '10', '99'), { ok: false, status: 429, rateLimited: true })
  })

  test('a cursor that never ends stops after the page limit', async () => {
    const s = stubFetch(() => ({ body: { data: [{ user_id: 'x' }], pagination: { cursor: 'same' } } }))
    const r = await chatterIds(api(s.fn), '10', '99')
    assert.equal(r.ok, true)
    assert.equal(s.calls.filter(c => c.url.includes('/chat/chatters')).length, 50)
  })
})

describe('pollPartners', () => {
  const NOW = Date.UTC(2026, 11, 25, 10, 2, 0)
  const partners: Partner[] = [{ broadcaster_id: '1', login: 'alpha' }, { broadcaster_id: '2', login: 'beta' }, { broadcaster_id: '3', login: 'gamma' }]
  const fakeDb = (over: Partial<WatchDb> = {}) => {
    const recorded: unknown[][] = []
    const db: WatchDb = {
      listPartners: async () => partners,
      moderatorId: async () => '99',
      record: async (...args) => { recorded.push(args); return { members: args[3].length, coins: 2 } },
      ...over
    }
    return { db, recorded }
  }
  const route = (live: string[], chatters: Record<string, Reply>) => (u: URL): Reply =>
    u.pathname.endsWith('/streams')
      ? { body: { data: u.searchParams.getAll('user_id').filter(id => live.includes(id)).map(user_id => ({ user_id, type: 'live' })) } }
      : (chatters[u.searchParams.get('broadcaster_id')!] ?? { status: 500 })

  test('records only the live partners, with the slot as run id and the poll interval as minutes', async () => {
    const s = stubFetch(route(['1', '3'], { 1: { body: { data: [{ user_id: 'u1' }] } }, 3: { body: { data: [{ user_id: 'u2' }, { user_id: 'u3' }] } } }))
    const { db, recorded } = fakeDb()
    const sum = await pollPartners(api(s.fn), db, NOW)
    assert.deepEqual(recorded, [[runSlot(NOW), 5, '1', ['u1']], [runSlot(NOW), 5, '3', ['u2', 'u3']]])
    assert.deepEqual(sum, { partners: 3, live: 2, members: 3, coins: 4, skipped: [] })
  })

  test('nobody live: no chatters call, nothing recorded', async () => {
    const s = stubFetch(route([], {}))
    const { db, recorded } = fakeDb()
    await pollPartners(api(s.fn), db, NOW)
    assert.equal(recorded.length, 0)
    assert.equal(s.calls.filter(c => c.url.includes('/chat/chatters')).length, 0)
  })

  test('no partner rows: no Twitch call at all', async () => {
    const s = stubFetch(route([], {}))
    await pollPartners(api(s.fn), fakeDb({ listPartners: async () => [] }).db, NOW)
    assert.equal(s.calls.length, 0)
  })

  test('no moderator yet: logs and skips, no Twitch call', async () => {
    const s = stubFetch(route(['1'], {}))
    const logs: string[] = []
    const sum = await pollPartners(api(s.fn), fakeDb({ moderatorId: async () => null }).db, NOW, m => logs.push(m))
    assert.deepEqual(sum.skipped, ['no-moderator'])
    assert.equal(s.calls.length, 0)
    assert.match(logs[0]!, /moderator/)
  })

  test('403 on one partner is logged and skipped; the others still run', async () => {
    const s = stubFetch(route(['1', '2'], { 1: { status: 403 }, 2: { body: { data: [{ user_id: 'u9' }] } } }))
    const { db, recorded } = fakeDb()
    const logs: string[] = []
    const sum = await pollPartners(api(s.fn), db, NOW, m => logs.push(m))
    assert.deepEqual(recorded.map(r => r[2]), ['2'])
    assert.deepEqual(sum.skipped, ['alpha:403'])
    assert.match(logs[0]!, /alpha.*403/)
  })

  test('401 on a partner is skipped too', async () => {
    const s = stubFetch(route(['1'], { 1: { status: 401 } }))
    const sum = await pollPartners(api(s.fn), fakeDb().db, NOW)
    assert.deepEqual(sum.skipped, ['alpha:401'])
  })

  test('429 stops the round: the rest wait for the next poll', async () => {
    const s = stubFetch(route(['1', '2'], { 1: { status: 429 }, 2: { body: { data: [{ user_id: 'u' }] } } }))
    const { db, recorded } = fakeDb()
    const sum = await pollPartners(api(s.fn), db, NOW)
    assert.equal(recorded.length, 0)
    assert.deepEqual(sum.skipped, ['alpha:429'])
  })

  test('a database failure on one partner does not stop the next', async () => {
    const s = stubFetch(route(['1', '2'], { 1: { body: { data: [{ user_id: 'u' }] } }, 2: { body: { data: [{ user_id: 'v' }] } } }))
    const done: string[] = []
    const db = fakeDb({ record: async (_r, _m, b) => { if (b === '1') throw new Error('boom'); done.push(b); return { members: 1, coins: 1 } } }).db
    const sum = await pollPartners(api(s.fn), db, NOW)
    assert.deepEqual(done, ['2'])
    assert.deepEqual(sum.skipped, ['alpha:db'])
  })
})

describe('twitchRedirectUri', () => {
  test('matches the registered redirect URLs', () => {
    assert.equal(twitchRedirectUri({ NODE_ENV: 'production' }), 'https://forestwork.vercel.app/api/auth/twitch/callback')
    assert.equal(twitchRedirectUri({ NODE_ENV: 'development' }), 'http://localhost:3000/api/auth/twitch/callback')
    assert.equal(twitchRedirectUri({ TWITCH_REDIRECT_URI: ' https://x.test/cb ' }), 'https://x.test/cb')
  })
})
