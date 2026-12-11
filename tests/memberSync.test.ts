// Run with: pnpm test  (node's built-in test runner)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  boostMonths,
  chunk,
  collectMembers,
  countChannelName,
  countRole,
  isSnowflake,
  needsRename,
  planBoostSync,
  refreshLeftUser,
  retryWaitMs,
  toLeftUserUpdate,
  countBanners,
  toUserRow,
  type BoostProfile,
  type GuildMember,
  type MemberPage
} from '../server/utils/memberSync.ts'

const HASH = '0123456789abcdef0123456789abcdef'
const member = (id: number, roles: string[] = []): GuildMember => ({ user: { id: String(id), username: `u${id}` }, roles })
const page = (from: number, n: number): MemberPage => ({ ok: true, members: Array.from({ length: n }, (_, i) => member(from + i)) })

test('toUserRow maps names, keeps the ID a string and marks the member as in the guild', () => {
  const row = toUserRow(
    { user: { id: '123456789012345678', username: ' Eagle ', global_name: 'Eagle G', avatar: null }, nick: 'Nick', roles: [] },
    'T'
  )
  assert.deepEqual(row, {
    discord_id: '123456789012345678',
    username: 'eagle',
    global_name: 'Eagle G',
    server_nick: 'Nick',
    avatar: null,
    banner: null,
    guild_banner: null,
    in_guild: true,
    synced_at: 'T'
  })
  assert.equal(toUserRow(member(5), 'T').server_nick, null)
  assert.equal(toUserRow(member(5), 'T').global_name, null)
})

test('toUserRow stores the avatar hash as sent (animated too); a malformed hash becomes null', () => {
  const row = (avatar: string) => toUserRow({ user: { id: '1', username: 'a', avatar }, roles: [] }, 'T').avatar
  assert.equal(row(HASH), HASH)
  assert.equal(row(`a_${HASH}`), `a_${HASH}`)
  assert.equal(row('abc'), null)
})

test('toUserRow sets joined_at from the member, and leaves it out when absent', () => {
  const joined = '2024-05-06T07:08:09.000000+00:00'
  assert.equal(toUserRow({ ...member(5), joined_at: joined }, 'T').joined_at, joined)
  assert.equal('joined_at' in toUserRow(member(5), 'T'), false)
  assert.equal('joined_at' in toUserRow({ ...member(5), joined_at: null }, 'T'), false)
})

test('collectMembers: a short page ends the walk and passes the last ID as the cursor', async () => {
  const afters: string[] = []
  const result = await collectMembers(async (after) => {
    afters.push(after)
    return after === '0' ? page(1, 1000) : page(2000, 3)
  })
  assert.deepEqual(afters, ['0', '1000'])
  assert.equal(result.members.length, 1003)
  assert.equal(result.complete, true)
})

test('collectMembers: exactly 1000 members needs one more (empty) page', async () => {
  const afters: string[] = []
  const result = await collectMembers(async (after) => {
    afters.push(after)
    return after === '0' ? page(1, 1000) : page(0, 0)
  })
  assert.equal(afters.length, 2)
  assert.equal(result.complete, true)
})

test('collectMembers: a failed page is incomplete', async () => {
  let calls = 0
  const result = await collectMembers(async () => (calls++ === 0 ? page(1, 1000) : { ok: false }))
  assert.equal(result.complete, false)
  assert.equal(result.members.length, 1000)
})

test('collectMembers: an empty guild is not trusted as complete', async () => {
  const result = await collectMembers(async () => page(0, 0))
  assert.equal(result.complete, false)
})

test('countRole counts members holding the role', () => {
  const list = [member(1, ['a', 'b']), member(2, ['b']), { user: { id: '3' } } as GuildMember]
  assert.equal(countRole(list, 'b'), 2)
  assert.equal(countRole(list, 'x'), 0)
})

test('channel name and rename decision', () => {
  assert.equal(countChannelName(42), '📜 居民数量 : 42')
  assert.equal(needsRename('📜 居民数量 : 42', countChannelName(42)), false)
  assert.equal(needsRename('📜 居民数量 : 41', countChannelName(42)), true)
  assert.equal(needsRename(undefined, countChannelName(42)), true)
})

test('retryWaitMs caps the wait at 10 seconds', () => {
  assert.equal(retryWaitMs(0.5), 500)
  assert.equal(retryWaitMs(3), 3000)
  assert.equal(retryWaitMs(60), 10_000)
  assert.equal(retryWaitMs(undefined), 10_000)
  assert.equal(retryWaitMs('nope'), 10_000)
})

test('toLeftUserUpdate maps like toUserRow and carries only profile fields', () => {
  const full = toLeftUserUpdate({ id: '1', username: ' Eagle ', global_name: ' Eagle G ', avatar: HASH }, 'T')
  assert.deepEqual(full, { username: 'eagle', global_name: 'Eagle G', avatar: HASH, banner: null, guild_banner: null, synced_at: 'T' })
  assert.deepEqual(Object.keys(full).sort(), ['avatar', 'banner', 'global_name', 'guild_banner', 'synced_at', 'username'])
  assert.equal(toLeftUserUpdate({ id: '1', username: 'a', banner: `a_${HASH}` }, 'T').banner, `a_${HASH}`)
  // a stale server banner is cleared whatever Discord sends
  assert.equal(toLeftUserUpdate({ id: '1', username: 'a', guild_banner: HASH } as never, 'T').guild_banner, null)
  assert.equal(toLeftUserUpdate({ id: '1', username: 'a', global_name: '' }, 'T').global_name, null)
  assert.equal(toLeftUserUpdate({ id: '1', username: 'a' }, 'T').avatar, null)
  assert.equal(toLeftUserUpdate({ id: '1', username: 'a', avatar: `a_${HASH}` }, 'T').avatar, `a_${HASH}`)
})

const ID = '123456789012345678'
const ok = (body: unknown = { id: ID, username: 'Bob' }) => ({ status: 200, body })
const run = (responses: unknown[]) => {
  const sleeps: number[] = []
  let i = 0
  const send = async () => {
    const r = responses[Math.min(i++, responses.length - 1)]
    if (r instanceof Error) throw r
    return r as { status: number, body: unknown } | null
  }
  return { sleeps, result: refreshLeftUser(ID, send, 'T', async (ms) => {
    sleeps.push(ms)
  }) }
}

test('refreshLeftUser: 200 updated, 404 notFound', async () => {
  const u = await run([ok()]).result
  assert.deepEqual(u, { kind: 'updated', update: { username: 'bob', global_name: null, avatar: null, banner: null, guild_banner: null, synced_at: 'T' } })
  const n = await run([{ status: 404, body: null }]).result
  assert.deepEqual(n, { kind: 'notFound' })
})

test('refreshLeftUser: a 429 is retried once after retry_after', async () => {
  const r = run([{ status: 429, body: { retry_after: 1.2 } }, ok()])
  assert.equal((await r.result).kind, 'updated')
  assert.deepEqual(r.sleeps, [retryWaitMs(1.2)])
  const twice = run([{ status: 429, body: null, retryAfter: '2' }])
  assert.equal((await twice.result).kind, 'failed')
  assert.deepEqual(twice.sleeps, [2000])
})

test('refreshLeftUser: failures never throw', async () => {
  for (const r of [{ status: 500, body: null }, null, new Error('x'), ok({ id: '999999999999999999' }), ok('text'), ok(null)]) {
    assert.deepEqual(await run([r]).result, { kind: 'failed' })
  }
})

test('isSnowflake accepts 15-25 digit strings only', () => {
  assert.equal(isSnowflake(ID), true)
  for (const v of ['123', '1'.repeat(26), '12345678901234a', '../x', null, {}]) assert.equal(isSnowflake(v), false)
})

// ---- boost sync ----
const NOW = new Date('2026-12-10T12:00:00.000Z')
const BIG = '1234567890123456789' // above 2^53: must stay a string
const bm = (id: string, premium_since?: string | null): GuildMember => ({ user: { id, username: 'u' }, premium_since })
const prof = (id: string, boosting: boolean, since: string | null, months = 0): BoostProfile =>
  ({ discord_id: id, is_currently_boosting: boosting, premium_since: since, historical_boost_months: months })

test('boostMonths: whole calendar months, years counted, minimum 1', () => {
  assert.equal(boostMonths('2026-12-09T00:00:00Z', NOW), 1) // under a month
  assert.equal(boostMonths('2026-11-10T12:00:00Z', NOW), 1) // exactly one
  assert.equal(boostMonths('2026-11-10T12:00:01Z', NOW), 1) // just short of one, floor is 1
  assert.equal(boostMonths('2026-05-10T12:00:00Z', NOW), 7)
  assert.equal(boostMonths('2025-10-10T12:00:00Z', NOW), 14) // SQL EXTRACT(MONTH FROM AGE()) would say 2
  assert.equal(boostMonths('2024-12-10T12:00:00Z', NOW), 24)
  assert.equal(boostMonths('2026-05-11T00:00:00Z', NOW), 6) // day not reached yet
  assert.equal(boostMonths('2027-01-01T00:00:00Z', NOW), 1) // future
  assert.equal(boostMonths(null, NOW), 1)
  assert.equal(boostMonths('garbage', NOW), 1)
})

test('planBoostSync: start for a profile that is not boosting, keeps banked months', () => {
  const plan = planBoostSync([bm(BIG, '2026-12-01T00:00:00.000000+00:00')], [prof(BIG, false, null, 5)], NOW, true)
  assert.deepEqual(plan.writes, [{
    kind: 'started', created: false,
    row: { discord_id: BIG, is_currently_boosting: true, premium_since: '2026-12-01T00:00:00.000000+00:00', historical_boost_months: 5, updated_at: NOW.toISOString() }
  }])
  assert.deepEqual(plan.defaults, [])
})

test('planBoostSync: a booster without a profile gets a full row from 0 months', () => {
  const [w] = planBoostSync([bm('5', '2026-12-01T00:00:00Z')], [], NOW, true).writes
  assert.equal(w!.kind, 'started')
  assert.equal(w!.created, true)
  assert.equal(w!.row.historical_boost_months, 0)
})

test('planBoostSync: same premium_since means no write, whatever the timestamp format', () => {
  const plan = planBoostSync([bm('5', '2026-05-01T10:20:30.123456+00:00')], [prof('5', true, '2026-05-01T10:20:30.123+00:00', 3)], NOW, true)
  assert.deepEqual(plan, { writes: [], defaults: [] })
})

test('planBoostSync: a different premium_since banks the old streak up to the new start', () => {
  const [w] = planBoostSync([bm('5', '2026-11-01T00:00:00Z')], [prof('5', true, '2026-05-01T00:00:00Z', 2)], NOW, true).writes
  assert.equal(w!.kind, 'restarted')
  assert.equal(w!.row.premium_since, '2026-11-01T00:00:00Z')
  assert.equal(w!.row.is_currently_boosting, true)
  assert.equal(w!.row.historical_boost_months, 2 + 6) // May 1 -> Nov 1, not up to now
})

test('planBoostSync: seen without premium_since ends the streak and banks it, years included', () => {
  const [w] = planBoostSync([bm('5', null), bm('6')], [prof('5', true, '2025-10-10T12:00:00Z', 1), prof('6', true, '2026-12-09T00:00:00Z', 0)], NOW, true).writes
  assert.equal(w!.kind, 'ended')
  assert.deepEqual(w!.row, { discord_id: '5', is_currently_boosting: false, premium_since: null, historical_boost_months: 1 + 14, updated_at: NOW.toISOString() })
  assert.equal(planBoostSync([bm('6')], [prof('6', true, '2026-12-09T00:00:00Z', 0)], NOW, true).writes[0]!.row.historical_boost_months, 1)
})

test('planBoostSync: a boosting member who left is ended with the row kept, big ID intact', () => {
  const plan = planBoostSync([bm('1')], [prof(BIG, true, '2026-06-10T12:00:00Z', 4), prof('1', false, null)], NOW, true)
  assert.equal(plan.writes.length, 1)
  assert.deepEqual(plan.writes[0], {
    kind: 'ended', created: false,
    row: { discord_id: BIG, is_currently_boosting: false, premium_since: null, historical_boost_months: 4 + 6, updated_at: NOW.toISOString() }
  })
})

test('planBoostSync: a partial member list never ends a streak by absence', () => {
  const profiles = [prof(BIG, true, '2026-06-10T12:00:00Z', 4)]
  assert.deepEqual(planBoostSync([bm('1')], profiles, NOW, false).writes, [])
  // but what the partial list did see is still handled
  assert.equal(planBoostSync([bm(BIG, null)], profiles, NOW, false).writes[0]!.kind, 'ended')
})

test('planBoostSync: members without a profile get a default row, once; known non-boosters get nothing', () => {
  const plan = planBoostSync([bm('1'), bm('1'), bm('2'), bm('3', null)], [prof('2', false, null)], NOW, true)
  assert.deepEqual(plan.defaults.map(d => d.discord_id), ['1', '3'])
  assert.deepEqual(plan.writes, [])
})

test('planBoostSync: no double banking, the plan applied once leaves nothing to do', () => {
  const profiles = [prof('5', true, '2026-05-01T00:00:00Z', 2), prof('6', true, '2026-06-01T00:00:00Z', 0)]
  const members = [bm('5', null)] // 6 left
  const first = planBoostSync(members, profiles, NOW, true)
  assert.equal(first.writes.length, 2)
  const after = first.writes.map(w => ({ ...w.row }))
  assert.deepEqual(planBoostSync(members, after, new Date(NOW.getTime() + 3600_000), true), { writes: [], defaults: [] })
})

test('chunk splits into pieces of at most the size', () => {
  assert.deepEqual(chunk([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]])
  assert.deepEqual(chunk([], 2), [])
})

test('toUserRow: banner and guild_banner follow the avatar rule (absent or malformed = null, so a removed banner clears)', () => {
  const row = (user: object, banner?: string | null) => toUserRow({ user: { id: '1', username: 'a', ...user }, banner, roles: [] }, 'T')
  assert.deepEqual([row({ banner: HASH }, `a_${HASH}`).banner, row({ banner: HASH }, `a_${HASH}`).guild_banner], [HASH, `a_${HASH}`])
  assert.deepEqual([row({}).banner, row({}).guild_banner], [null, null])
  assert.deepEqual([row({ banner: 'x' }, 'y').banner, row({ banner: 'x' }, 'y').guild_banner], [null, null])
})

test('countBanners counts valid guild and user banner hashes', () => {
  const m = (banner?: string | null, ub?: string | null): GuildMember => ({ user: { id: '1', banner: ub }, banner, roles: [] })
  assert.deepEqual(countBanners([m(HASH, null), m(null, HASH), m(HASH, HASH), m('bad', 'bad'), m()]), { guild: 2, user: 2 })
  assert.deepEqual(countBanners([]), { guild: 0, user: 0 })
})
