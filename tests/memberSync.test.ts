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
  countGuildBanners,
  runBannerPass,
  selectBannerBatch,
  BANNER_USERS_MAX_PER_RUN,
  BANNER_PASS_BUDGET_MS,
  LEFT_PASS_BUDGET_MS,
  toBannerUpdate,
  type BannerUpdate,
  toUserRow,
  type BoostProfile,
  type GuildMember,
  type MemberPage
} from '../server/utils/memberSync.ts'

type BatchQuery = Parameters<typeof selectBannerBatch>[0]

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

test('a never-joined row: the left pass writes no joined_at, a later join writes the real date', async () => {
  assert.equal('joined_at' in toLeftUserUpdate({ id: '1', username: 'a' }, 'T'), false)
  const r = await run([ok()]).result
  assert.equal(r.kind === 'updated' && 'joined_at' in r.update, false)
  const joined = '2026-12-01T10:00:00.000000+00:00'
  assert.equal(toUserRow({ ...member(5), joined_at: joined }, 'T').joined_at, joined)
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

test('toUserRow never writes banner (the hourly sync must not wipe what the banner batch stored); guild_banner follows the avatar rule', () => {
  const row = (banner?: string | null, user: object = {}) => toUserRow({ user: { id: '1', username: 'a', ...user }, banner, roles: [] }, 'T')
  assert.equal('banner' in row(), false)
  // even if Discord ever sent a user banner in the list, the row has no such key
  assert.equal('banner' in row(null, { banner: HASH }), false)
  assert.deepEqual([row(`a_${HASH}`).guild_banner, row().guild_banner, row('y').guild_banner], [`a_${HASH}`, null, null])
})

test('countGuildBanners counts valid server banner hashes only', () => {
  const m = (banner?: string | null): GuildMember => ({ user: { id: '1' }, banner, roles: [] })
  assert.equal(countGuildBanners([m(HASH), m(null), m(`a_${HASH}`), m('bad'), m()]), 2)
  assert.equal(countGuildBanners([]), 0)
})

test('toBannerUpdate: valid hash stored, absent or malformed clears, always stamps the check time', () => {
  assert.deepEqual(toBannerUpdate({ banner: HASH }, 'T'), { banner: HASH, banner_checked_at: 'T' })
  assert.deepEqual(toBannerUpdate({ banner: `a_${HASH}` }, 'T').banner, `a_${HASH}`)
  assert.deepEqual(toBannerUpdate({ banner: null }, 'T'), { banner: null, banner_checked_at: 'T' })
  assert.deepEqual(toBannerUpdate({}, 'T'), { banner: null, banner_checked_at: 'T' })
  assert.deepEqual(toBannerUpdate({ banner: 'x' }, 'T'), { banner: null, banner_checked_at: 'T' })
})

// ---- banner pass ----
const BID = (n: number) => '100000000000000' + String(n).padStart(3, '0')
const bannerUser = (id: string, banner?: string | null) => ({ status: 200, body: { id, banner } })
function bannerHarness(respond: (id: string, call: number) => ReturnType<NonNullable<Parameters<typeof runBannerPass>[1]['send']>>, opts: { max?: number, budgetMs?: number, tick?: number, saveOk?: boolean } = {}) {
  const calls: Record<string, number> = {}
  const saved: [string, BannerUpdate][] = []
  const sleeps: number[] = []
  let t = 1_700_000_000_000
  return {
    saved, sleeps, calls,
    /** Moves the fake clock forward, as a long earlier phase would. */
    advance: (ms: number) => { t += ms },
    run: (ids: unknown[]) => runBannerPass(ids, {
      send: (id) => {
        calls[id] = (calls[id] ?? 0) + 1
        return respond(id, calls[id])
      },
      save: async (id, u) => {
        saved.push([id, u])
        return opts.saveOk !== false
      },
      sleep: async (ms) => { sleeps.push(ms) },
      now: () => (t += opts.tick ?? 0),
      max: opts.max,
      budgetMs: opts.budgetMs
    })
  }
}

test('runBannerPass stores a found banner, and null clears a removed one', async () => {
  const h = bannerHarness(async id => bannerUser(id, id === BID(1) ? HASH : null))
  const s = await h.run([BID(1), BID(2)])
  assert.deepEqual(s, { checked: 2, updated: 2, notFound: 0, failed: 0, skipped: 0 })
  assert.equal(h.saved[0]![1].banner, HASH)
  assert.equal(h.saved[1]![1].banner, null)
  assert.equal(h.saved[0]![1].banner_checked_at, h.saved[1]![1].banner_checked_at)
})

test('runBannerPass: 404 only stamps the check (no banner key), no retry', async () => {
  const h = bannerHarness(async () => ({ status: 404, body: { message: 'Unknown User' } }))
  const s = await h.run([BID(1)])
  assert.deepEqual(s, { checked: 1, updated: 0, notFound: 1, failed: 0, skipped: 0 })
  assert.deepEqual(Object.keys(h.saved[0]![1]), ['banner_checked_at'])
  assert.equal(h.calls[BID(1)], 1)
})

test('runBannerPass: 429 waits retry_after once and retries; a second 429 is a failure that is only stamped', async () => {
  const h = bannerHarness(async (id, call) => call === 1 ? { status: 429, body: { retry_after: 2 } } : bannerUser(id, HASH))
  assert.equal((await h.run([BID(1)])).updated, 1)
  assert.equal(h.calls[BID(1)], 2)
  assert.equal(h.sleeps[0], 2000)

  const stuck = bannerHarness(async () => ({ status: 429, body: { retry_after: 1 } }))
  assert.deepEqual(await stuck.run([BID(1), BID(2)]), { checked: 2, updated: 0, notFound: 0, failed: 2, skipped: 0 })
  assert.deepEqual(stuck.saved.map(([, u]) => Object.keys(u)), [['banner_checked_at'], ['banner_checked_at']])
})

test('runBannerPass: network error, bad body, wrong id and a failed save count as failed; the run goes on', async () => {
  const h = bannerHarness(async (id) => {
    if (id === BID(1)) return null
    if (id === BID(2)) return { status: 200, body: { id: BID(99) } }
    if (id === BID(3)) return { status: 500, body: null }
    return bannerUser(id, HASH)
  })
  assert.deepEqual(await h.run([BID(1), BID(2), BID(3), BID(4)]), { checked: 4, updated: 1, notFound: 0, failed: 3, skipped: 0 })
  const bad = bannerHarness(async id => bannerUser(id, HASH), { saveOk: false })
  assert.deepEqual(await bad.run([BID(1)]), { checked: 1, updated: 0, notFound: 0, failed: 1, skipped: 0 })
  const sendThrows = bannerHarness(async () => {
    throw new Error('x')
  })
  assert.equal((await sendThrows.run([BID(1)])).failed, 1)
})

test('runBannerPass: a non-snowflake id is never put in a URL', async () => {
  const h = bannerHarness(async id => bannerUser(id))
  const s = await h.run(['../me', 5, BID(1)])
  assert.deepEqual(s, { checked: 1, updated: 1, notFound: 0, failed: 2, skipped: 0 })
  assert.deepEqual(Object.keys(h.calls), [BID(1)])
})

test('runBannerPass: the per-run cap limits lookups', async () => {
  const ids = Array.from({ length: 10 }, (_, i) => BID(i))
  const h = bannerHarness(async id => bannerUser(id), { max: 3 })
  const s = await h.run(ids)
  assert.equal(s.checked, 3)
  assert.deepEqual(Object.keys(h.calls), ids.slice(0, 3))
})

test('runBannerPass: the time budget stops the pass and reports the rest as skipped', async () => {
  const ids = Array.from({ length: 10 }, (_, i) => BID(i))
  // the clock moves 10 ms per reading; 25 ms of budget lets the first few through
  const h = bannerHarness(async id => bannerUser(id), { budgetMs: 25, tick: 10 })
  const s = await h.run(ids)
  assert.ok(s.checked > 0 && s.checked < 10)
  assert.equal(s.checked + s.skipped, 10)
})

test('selectBannerBatch: in-guild, no server banner, never-checked first then oldest, capped', async () => {
  const log: unknown[][] = []
  const call = (...a: unknown[]): BatchQuery => {
    log.push(a)
    return q
  }
  const q: BatchQuery = {
    select: c => call('select', c),
    eq: (c, v) => call('eq', c, v),
    is: (c, v) => call('is', c, v),
    order: (c, o) => call('order', c, o),
    limit: async (n) => {
      log.push(['limit', n])
      return { data: [], error: null }
    }
  }
  await selectBannerBatch(q)
  assert.deepEqual(log, [
    ['select', 'discord_id::text'],
    ['eq', 'in_guild', true],
    ['is', 'guild_banner', null],
    ['order', 'banner_checked_at', { ascending: true, nullsFirst: true }],
    ['limit', BANNER_USERS_MAX_PER_RUN]
  ])
})

test('banner batch is small and its slice is separate from, and fits beside, the left pass', () => {
  assert.ok(BANNER_USERS_MAX_PER_RUN >= 20 && BANNER_USERS_MAX_PER_RUN <= 30)
  assert.ok(BANNER_PASS_BUDGET_MS <= 20_000)
  assert.ok(BANNER_PASS_BUDGET_MS + LEFT_PASS_BUDGET_MS <= 60_000)
  // 24 hourly runs a day cover ~1,300 members in under 3 days
  assert.ok(Math.ceil(1300 / (BANNER_USERS_MAX_PER_RUN * 24)) <= 3)
})

test('runBannerPass: 25 always-failing ids are all stamped, with only banner_checked_at (a failure never wipes a banner)', async () => {
  const ids = Array.from({ length: BANNER_USERS_MAX_PER_RUN }, (_, i) => BID(i))
  const h = bannerHarness(async () => ({ status: 500, body: null }))
  const s = await h.run(ids)
  assert.deepEqual(s, { checked: 25, updated: 0, notFound: 0, failed: 25, skipped: 0 })
  assert.deepEqual(h.saved.map(([id]) => id), ids)
  for (const [, u] of h.saved) assert.deepEqual(Object.keys(u), ['banner_checked_at'])
  // network error and a thrown send are lookups too
  const down = bannerHarness(async () => null)
  assert.equal((await down.run([BID(1)])).failed, 1)
  assert.deepEqual(Object.keys(down.saved[0]![1]), ['banner_checked_at'])
})

test('runBannerPass: a failed stamp is still one failure, not two', async () => {
  const h = bannerHarness(async () => ({ status: 500, body: null }), { saveOk: false })
  assert.deepEqual(await h.run([BID(1)]), { checked: 1, updated: 0, notFound: 0, failed: 1, skipped: 0 })
})

test('runBannerPass: members skipped by the time budget are not stamped', async () => {
  const ids = Array.from({ length: 10 }, (_, i) => BID(i))
  const h = bannerHarness(async id => bannerUser(id), { budgetMs: 25, tick: 10 })
  const s = await h.run(ids)
  assert.ok(s.skipped > 0)
  assert.equal(h.saved.length, s.checked)
  assert.deepEqual(h.saved.map(([id]) => id), ids.slice(0, s.checked))
})

test('selectBannerBatch + stamped failures: the next selection reaches other members', () => {
  // Fake table with the same ordering the query asks for: banner_checked_at ascending, nulls first.
  type Row = { discord_id: string, banner_checked_at: string | null }
  const rows: Row[] = Array.from({ length: 60 }, (_, i) => ({ discord_id: BID(i), banner_checked_at: null }))
  const pick = () => {
    let nullsFirst = true
    const q: BatchQuery = {
      select: () => q,
      eq: () => q,
      is: () => q,
      order: (_c, o) => {
        nullsFirst = o.nullsFirst
        return q
      },
      limit: (n) => {
        assert.equal(nullsFirst, true)
        const sorted = [...rows].sort((a, b) => (a.banner_checked_at ?? '') < (b.banner_checked_at ?? '') ? -1 : (a.banner_checked_at ?? '') > (b.banner_checked_at ?? '') ? 1 : 0)
        return Promise.resolve({ data: sorted.slice(0, n), error: null })
      }
    }
    return selectBannerBatch(q)
  }
  return (async () => {
    const failing = new Set(Array.from({ length: 25 }, (_, i) => BID(i)))
    const first = (await pick()).data!.map((r: Row) => r.discord_id)
    assert.deepEqual(first, Array.from({ length: 25 }, (_, i) => BID(i)))
    // the pass looks all 25 up, they all fail, and the stamps land (T1)
    const h = bannerHarness(async () => ({ status: 500, body: null }))
    await h.run(first)
    for (const [id, u] of h.saved) rows.find(r => r.discord_id === id)!.banner_checked_at = u.banner_checked_at
    const second = (await pick()).data!.map((r: Row) => r.discord_id)
    assert.ok(second.every((id: string) => !failing.has(id)))
    assert.equal(second.length, 25)
  })()
})

test('runBannerPass: a long earlier phase cannot eat its slice - the budget runs from its own start', async () => {
  const h = bannerHarness(async id => bannerUser(id), { budgetMs: BANNER_PASS_BUDGET_MS, tick: 1 })
  h.advance(BANNER_PASS_BUDGET_MS + 5_000)
  const s = await h.run(Array.from({ length: BANNER_USERS_MAX_PER_RUN }, (_, i) => BID(i)))
  assert.equal(s.checked, BANNER_USERS_MAX_PER_RUN)
  assert.equal(s.skipped, 0)
})

test('runBannerPass: a slow upstream (~700 ms per lookup) hits the 15 s budget and skips the rest', async () => {
  const h = bannerHarness(async id => bannerUser(id), { budgetMs: BANNER_PASS_BUDGET_MS, tick: 700 })
  const s = await h.run(Array.from({ length: BANNER_USERS_MAX_PER_RUN }, (_, i) => BID(i)))
  assert.ok(s.checked < BANNER_USERS_MAX_PER_RUN)
  assert.ok(s.skipped > 0)
  assert.equal(s.checked + s.skipped, BANNER_USERS_MAX_PER_RUN)
})
