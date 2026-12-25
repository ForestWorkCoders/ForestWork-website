// Creator activity sync (#500): the daily job with Twitch and the database stubbed. Run with: pnpm test
import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { createTwitchApi } from '../server/utils/twitchWatch.ts'
import { judge, syncActivity, LIVE_DAYS_FROM } from '../server/utils/creatorActivity.ts'
import type { ActivityDb, ActivityPatch, TrackedLink } from '../server/utils/creatorActivity.ts'

const NOW = Date.parse('2027-03-01T13:33:00Z')
const DAY = 86_400_000
const ago = (days: number) => new Date(NOW - days * DAY).toISOString()
const link = (id: number, extra: Partial<TrackedLink> = {}): TrackedLink => ({ id, twitchId: String(1000 + id), lastActiveAt: null, creatorSince: null, liveDays: [], ...extra })
const user = (id: string, broadcasterType = '') => ({ id, login: `u${id}`, display_name: `U${id}`, profile_image_url: `https://example.invalid/${id}.png`, broadcaster_type: broadcasterType })
const video = (daysAgo: number, type = 'archive') => ({ created_at: ago(daysAgo), type })

type Reply = { status?: number, data?: unknown } | 'throw'
/** Twitch stubbed per path. By default every asked-for user exists, nobody is live and nobody has videos. */
function twitch(route: { users?: (ids: string[]) => Reply, streams?: (ids: string[]) => Reply, videos?: (id: string) => Reply } = {}) {
  const calls: { path: string, ids: string[], first: string | null }[] = []
  const fetchFn = (async (input: URL | string) => {
    const url = new URL(String(input))
    if (url.host === 'id.twitch.tv') return new Response(JSON.stringify({ access_token: 't', expires_in: 3600 }))
    const path = url.pathname.replace('/helix', '')
    const ids = url.searchParams.getAll(path === '/users' ? 'id' : 'user_id')
    calls.push({ path, ids, first: url.searchParams.get('first') })
    const reply: Reply = path === '/users'
      ? route.users?.(ids) ?? { data: ids.map(id => user(id)) }
      : path === '/streams' ? route.streams?.(ids) ?? { data: [] } : route.videos?.(ids[0]!) ?? { data: [] }
    if (reply === 'throw') throw new Error('timeout')
    return new Response(JSON.stringify({ data: reply.data }), { status: reply.status ?? 200 })
  }) as typeof fetch
  return { api: createTwitchApi({ clientId: 'c', clientSecret: 's', fetchFn, now: () => 0 }), calls }
}

function fakeDb(links: TrackedLink[], failFor: number[] = []) {
  const saved = new Map<number, ActivityPatch>()
  const db: ActivityDb = {
    listLinks: async () => links,
    save: async (id, _twitchId, patch) => {
      if (failFor.includes(id)) throw new Error('db down')
      saved.set(id, patch)
      return true
    }
  }
  return { db, saved }
}

describe('judge', () => {
  const at = (l: TrackedLink, videos: Record<string, unknown>[] = [], liveSince: string | null = null) => judge(l, user(l.twitchId), liveSince, videos, NOW)

  test('active: live now, or a stream VOD or upload in the last 30 days', () => {
    assert.equal(at(link(1)).is_active, false)
    assert.equal(at(link(1), [], ago(0)).is_active, true)
    assert.equal(at(link(1), [video(29, 'upload')]).is_active, true)
    assert.equal(at(link(1), [video(31)]).is_active, false)
  })

  test('a highlight is not activity: a quiet channel stays quiet and last_active_at does not move', () => {
    const p = at(link(1, { lastActiveAt: ago(40) }), [video(0, 'highlight')])
    assert.deepEqual([p.is_active, p.last_active_at], [false, ago(40)])
    assert.equal(at(link(1), [video(0, 'highlight')]).last_active_at, null)
    assert.ok(at(link(1), Array.from({ length: 10 }, () => video(40, 'highlight'))).creator_since) // the 10 videos count every type
  })

  test('last_active_at only moves forward: an expired VOD does not make a recently seen channel quiet', () => {
    const p = at(link(1, { lastActiveAt: ago(3) }))
    assert.equal(p.is_active, true)
    assert.equal(p.last_active_at, ago(3))
  })

  test('qualifies by affiliate / partner, by 10 videos, or by 10 live days', () => {
    for (const type of ['affiliate', 'partner']) assert.ok(judge(link(1), user('1001', type), null, [], NOW).creator_since)
    assert.equal(at(link(1), Array.from({ length: 9 }, () => video(40, 'upload'))).creator_since, null)
    assert.ok(at(link(1), Array.from({ length: 10 }, () => video(40, 'upload'))).creator_since)
    const nine = Array.from({ length: 9 }, (_, i) => `2027-01-0${i + 1}`)
    assert.equal(at(link(1, { liveDays: nine })).creator_since, null)
    assert.ok(at(link(1, { liveDays: nine }), [], ago(0)).creator_since)
  })

  test('once qualified stays qualified; going quiet only makes it inactive', () => {
    const p = at(link(1, { creatorSince: ago(200) }))
    assert.equal(p.creator_since, ago(200))
    assert.equal(p.is_active, false)
  })

  test('live days: one per Taipei day, so a rerun, the stream\'s own VOD and a second stream do not add', () => {
    const first = at(link(1), [], ago(0))
    assert.equal(first.live_days.length, 1)
    const again = at(link(1, { liveDays: first.live_days }), [{ created_at: ago(0), type: 'archive' }], ago(0))
    assert.deepEqual(again.live_days, first.live_days)
    // 16:30 UTC is already the next day in Taipei
    assert.deepEqual(at(link(1), [{ created_at: '2027-02-01T16:30:00Z', type: 'archive' }]).live_days, ['2027-02-02'])
  })

  test('live days: uploads, highlights and streams from before launch do not count; the list stops at 10', () => {
    const before = new Date(Date.parse(`${LIVE_DAYS_FROM}T00:00:00+08:00`) - 1000).toISOString()
    assert.deepEqual(at(link(1), [video(1, 'upload'), video(2, 'highlight'), { created_at: before, type: 'archive' }]).live_days, [])
    assert.equal(at(link(1), Array.from({ length: 15 }, (_, i) => video(i))).live_days.length, 10)
  })

  test('an account Twitch no longer lists goes inactive and keeps what it earned', () => {
    const p = judge(link(1, { lastActiveAt: ago(1), creatorSince: ago(50) }), undefined, null, [], NOW)
    assert.deepEqual([p.is_active, p.channel, p.creator_since, p.last_active_at], [false, null, ago(50), ago(1)])
  })
})

describe('syncActivity', () => {
  test('caches the channel, records live now, and never writes creator_override', async () => {
    const t = twitch({ streams: () => ({ data: [{ user_id: '1001', type: 'live', started_at: ago(0) }] }) })
    const d = fakeDb([link(1)])
    const s = await syncActivity(t.api, d.db, NOW)
    assert.deepEqual([s.checked, s.active, s.failed, s.gone], [1, 1, 0, 0])
    const p = d.saved.get(1)!
    assert.deepEqual(p.channel, { login: 'u1001', display_name: 'U1001', avatar_url: 'https://example.invalid/1001.png', broadcaster_type: '', live_since: ago(0) })
    assert.equal('creator_override' in p, false)
  })

  test('more than 100 accounts: /users and /streams in batches of 100, /videos one by one', async () => {
    const t = twitch()
    const d = fakeDb(Array.from({ length: 205 }, (_, i) => link(i + 1)))
    assert.equal((await syncActivity(t.api, d.db, NOW)).checked, 205)
    for (const path of ['/users', '/streams']) assert.deepEqual(t.calls.filter(c => c.path === path).map(c => c.ids.length), [100, 100, 5])
    assert.equal(t.calls.filter(c => c.path === '/videos').length, 205)
    assert.deepEqual([...new Set(t.calls.map(c => `${c.path} ${c.first}`))], ['/users null', '/streams 100', '/videos 100']) // /users has no `first`
  })

  test('a deleted account is not asked for videos; the others are unaffected', async () => {
    const t = twitch({ users: ids => ({ data: ids.filter(id => id !== '1001').map(id => user(id)) }) })
    const d = fakeDb([link(1, { lastActiveAt: ago(1) }), link(2)])
    const s = await syncActivity(t.api, d.db, NOW)
    assert.deepEqual([s.checked, s.gone], [2, 1])
    assert.equal(d.saved.get(1)!.is_active, false)
    assert.deepEqual(t.calls.filter(c => c.path === '/videos').map(c => c.ids[0]), ['1002'])
  })

  test('a failure for one account (HTTP 500, timeout, database) leaves it untouched and the rest carry on', async () => {
    const t = twitch({ videos: id => (id === '1001' ? { status: 500 } : id === '1002' ? 'throw' : { data: [] }) })
    const d = fakeDb([link(1, { lastActiveAt: ago(1) }), link(2), link(3), link(4)], [3])
    const s = await syncActivity(t.api, d.db, NOW)
    assert.deepEqual([...d.saved.keys()], [4])
    assert.deepEqual([s.checked, s.failed], [1, 3])
  })

  test('a 429 stops the run without touching the accounts not reached', async () => {
    const t = twitch({ videos: id => (id === '1002' ? { status: 429 } : { data: [] }) })
    const d = fakeDb([link(1), link(2), link(3)])
    const s = await syncActivity(t.api, d.db, NOW)
    assert.equal(s.rateLimited, true)
    assert.deepEqual([...d.saved.keys()], [1])
  })

  for (const [name, route] of [
    ['/users answers 429', { users: () => ({ status: 429 }) }],
    ['/users answers 200 without a list', { users: () => ({ data: null }) }],
    ['/streams answers 503', { streams: () => ({ status: 503 }) }]
  ] as const) {
    test(`${name}: the run fails and nothing is written`, async () => {
      const d = fakeDb([link(1, { lastActiveAt: ago(1) })])
      await assert.rejects(syncActivity(twitch(route).api, d.db, NOW))
      assert.equal(d.saved.size, 0)
    })
  }

  test('a malformed id is skipped instead of poisoning its batch; no links means no Twitch call', async () => {
    const t = twitch()
    const d = fakeDb([link(1, { twitchId: 'not-a-number' }), link(2)])
    const s = await syncActivity(t.api, d.db, NOW)
    assert.deepEqual([s.checked, s.failed], [1, 1])
    assert.deepEqual(t.calls.find(c => c.path === '/users')!.ids, ['1002'])

    const none = twitch()
    await syncActivity(none.api, fakeDb([]).db, NOW)
    assert.equal(none.calls.length, 0)
  })
})
