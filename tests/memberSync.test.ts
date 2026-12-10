// Run with: pnpm test  (node's built-in test runner)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  avatarUrl,
  collectMembers,
  countChannelName,
  countRole,
  isSnowflake,
  needsRename,
  refreshLeftUser,
  retryWaitMs,
  toLeftUserUpdate,
  toUserRow,
  type GuildMember,
  type MemberPage
} from '../server/utils/memberSync.ts'

const member = (id: number, roles: string[] = []): GuildMember => ({ user: { id: String(id), username: `u${id}` }, roles })
const page = (from: number, n: number): MemberPage => ({ ok: true, members: Array.from({ length: n }, (_, i) => member(from + i)) })

test('avatarUrl: png, gif for animated hashes, null when unset', () => {
  assert.equal(avatarUrl('1', 'abc'), 'https://cdn.discordapp.com/avatars/1/abc.png')
  assert.equal(avatarUrl('1', 'a_abc'), 'https://cdn.discordapp.com/avatars/1/a_abc.gif')
  assert.equal(avatarUrl('1', null), null)
  assert.equal(avatarUrl('1', ''), null)
})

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
    avatar_url: null,
    in_guild: true,
    synced_at: 'T'
  })
  assert.equal(toUserRow(member(5), 'T').server_nick, null)
  assert.equal(toUserRow(member(5), 'T').global_name, null)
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
  const full = toLeftUserUpdate({ id: '1', username: ' Eagle ', global_name: ' Eagle G ', avatar: 'abc' }, 'T')
  assert.deepEqual(full, { username: 'eagle', global_name: 'Eagle G', avatar_url: 'https://cdn.discordapp.com/avatars/1/abc.png', synced_at: 'T' })
  assert.deepEqual(Object.keys(full).sort(), ['avatar_url', 'global_name', 'synced_at', 'username'])
  assert.equal(toLeftUserUpdate({ id: '1', username: 'a', global_name: '' }, 'T').global_name, null)
  assert.equal(toLeftUserUpdate({ id: '1', username: 'a' }, 'T').avatar_url, null)
  assert.match(toLeftUserUpdate({ id: '1', username: 'a', avatar: 'a_x' }, 'T').avatar_url!, /a_x\.gif$/)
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
  assert.deepEqual(u, { kind: 'updated', update: { username: 'bob', global_name: null, avatar_url: null, synced_at: 'T' } })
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
