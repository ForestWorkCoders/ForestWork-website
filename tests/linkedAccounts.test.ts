// Run with: pnpm test  (node's built-in test runner)
import { after, before, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createClient } from '@supabase/supabase-js'
import { deleteLink, formatOAuthState, isProvider, parseOAuthState, pickLinkable, upsertLinks, withFlag } from '../server/utils/linkedAccounts.ts'
import { dbSkip } from './requireDb.ts'

const c = (type: string, id: string, name: string, extra: object = {}) => ({ type, id, name, verified: true, visibility: 1, ...extra })

test('pickLinkable: verified Twitch and YouTube are kept, with their account id', () => {
  assert.deepEqual(pickLinkable([c('twitch', '123', 'streamer'), c('youtube', 'UCabc', 'Channel')]), [
    { provider: 'twitch', id: '123', name: 'streamer' },
    { provider: 'youtube', id: 'UCabc', name: 'Channel' }
  ])
})

test('pickLinkable: unverified, revoked and other types are ignored', () => {
  assert.deepEqual(pickLinkable([
    c('twitch', '1', 'a', { verified: false }),
    c('youtube', '2', 'b', { revoked: true }),
    c('steam', '3', 'c'),
    c('twitch', '4', 'd', { verified: 'true' })
  ]), [])
})

test('pickLinkable: a hidden connection (visibility 0) is kept', () => {
  assert.deepEqual(pickLinkable([c('twitch', '1', 'quiet', { visibility: 0 })]), [{ provider: 'twitch', id: '1', name: 'quiet' }])
})

test('pickLinkable: one per provider, the first wins', () => {
  assert.deepEqual(pickLinkable([c('twitch', '1', 'first'), c('twitch', '2', 'second')]), [{ provider: 'twitch', id: '1', name: 'first' }])
  // a rejected first entry does not use up the slot
  assert.deepEqual(pickLinkable([c('twitch', '1', 'bad', { verified: false }), c('twitch', '2', 'good')]), [{ provider: 'twitch', id: '2', name: 'good' }])
})

test('pickLinkable: garbage input gives nothing and never throws', () => {
  for (const bad of [undefined, null, 'x', 42, {}, [null], [1, 'a', []], [{}], [{ type: 'twitch' }]]) assert.deepEqual(pickLinkable(bad), [], String(bad))
})

test('pickLinkable: missing, empty or non-string id or name is ignored', () => {
  assert.deepEqual(pickLinkable([
    { type: 'twitch', name: 'n', verified: true },
    c('twitch', '', 'n'),
    c('youtube', '  ', 'n'),
    { ...c('youtube', '1', 'n'), id: 1 },
    { ...c('youtube', '1', 'n'), name: '' }
  ]), [])
})

test('isProvider: only the two providers', () => {
  assert.ok(isProvider('twitch') && isProvider('youtube'))
  for (const v of ['steam', 'Twitch', '', undefined, 1]) assert.ok(!isProvider(v), String(v))
})

test('OAuth state cookie: plain login keeps the old two-field format and is not link mode', () => {
  const cookie = formatOAuthState('abc', '/profiles/1?tab=cards', false)
  assert.equal(cookie.split('.').length, 2)
  assert.deepEqual(parseOAuthState(cookie), { state: 'abc', returnTo: '/profiles/1?tab=cards', link: false })
})

test('OAuth state cookie: link mode round-trips; an old cookie and garbage parse safely', () => {
  assert.deepEqual(parseOAuthState(formatOAuthState('abc', '/x', true)), { state: 'abc', returnTo: '/x', link: true })
  assert.deepEqual(parseOAuthState('abc.' + Buffer.from('/y').toString('base64url') + '.other'), { state: 'abc', returnTo: '/y', link: false })
  assert.deepEqual(parseOAuthState(''), { state: '', returnTo: '', link: false })
})

test('withFlag: sets one query flag and keeps the rest of the path', () => {
  assert.equal(withFlag('/profiles/1?tab=links#top', 'linked', 'twitch,youtube'), '/profiles/1?tab=links&linked=twitch%2Cyoutube#top')
  assert.equal(withFlag('/x?link=taken', 'link', 'error'), '/x?link=error')
})

const YT_ID = 'UC' + 'a'.repeat(22)

test('pickLinkable: names are display text only, kept as given (non-ASCII too); the id is the key', () => {
  assert.deepEqual(pickLinkable([c('youtube', YT_ID, '  森の配信 Ch  '), c('twitch', '123456789', 'Nüx')]), [
    { provider: 'youtube', id: YT_ID, name: '森の配信 Ch' },
    { provider: 'twitch', id: '123456789', name: 'Nüx' }
  ])
})

/**
 * In-memory member_linked_accounts with the table's two unique constraints, answering the same query chains the code builds.
 * `beforeWrite(n)` runs before the n-th write: a test uses it to let another member act inside the window.
 */
type Row = { discord_id: string, provider: string, provider_account_id: string, name: string, show_on_profile: boolean }
function fakeTable(rows: Row[], beforeWrite: (n: number, rows: Row[]) => void = () => {}, profiles?: Set<string>) {
  let writes = 0
  const clash = (r: Row, skip?: Row) => rows.some(o => o !== skip && ((o.provider === r.provider && o.provider_account_id === r.provider_account_id) || (o.discord_id === r.discord_id && o.provider === r.provider)))
  const violation = { code: '23505', message: 'duplicate key' }
  const db = {
    schema: () => ({}),
    from: () => ({
      insert: async (r: Omit<Row, 'show_on_profile'>) => {
        beforeWrite(writes++, rows)
        const row = { show_on_profile: false, ...r }
        if (profiles && !profiles.has(r.discord_id)) return { error: { code: '23503', message: 'foreign key' } }
        if (clash(row)) return { error: violation }
        rows.push(row)
        return { error: null }
      },
      update(patch: Partial<Row>) {
        const filters: [string, string][] = []
        const q = {
          eq(c: string, v: string) {
            filters.push([c, v])
            return q
          },
          select() {
            beforeWrite(writes++, rows)
            const hit = rows.filter(r => filters.every(([c, v]) => r[c as keyof Row] === v))
            for (const r of hit) {
              if (clash({ ...r, ...patch }, r)) return { data: null, error: violation }
            }
            for (const r of hit) Object.assign(r, patch)
            return { data: hit.map((_, id) => ({ id })), error: null }
          }
        }
        return q
      }
    })
  }
  return { db, rows }
}

const mine = (provider: string, id: string, extra: Partial<Row> = {}): Row => ({ discord_id: '1', provider, provider_account_id: id, name: 'n', show_on_profile: false, ...extra })

test('upsertLinks: a first link is inserted, hidden', async () => {
  const { db, rows } = fakeTable([])
  assert.deepEqual(await upsertLinks(db, '1', [{ provider: 'youtube', id: YT_ID, name: '森の配信' }]), { linked: ['youtube'], taken: [], noprofile: [] })
  assert.deepEqual(rows, [{ discord_id: '1', provider: 'youtube', provider_account_id: YT_ID, name: '森の配信', show_on_profile: false, last_checked_at: rows[0]!['last_checked_at' as keyof Row] }])
})

test('upsertLinks: the same account again refreshes the name and keeps show_on_profile', async () => {
  const { db, rows } = fakeTable([mine('twitch', '5', { show_on_profile: true, name: 'old' })])
  assert.deepEqual(await upsertLinks(db, '1', [{ provider: 'twitch', id: '5', name: 'new' }]), { linked: ['twitch'], taken: [], noprofile: [] })
  assert.equal(rows.length, 1)
  assert.equal(rows[0]!.name, 'new')
  assert.equal(rows[0]!.show_on_profile, true)
})

test('upsertLinks: a changed account replaces the member\'s old row for that provider and is hidden again', async () => {
  const { db, rows } = fakeTable([mine('twitch', '5', { show_on_profile: true }), mine('youtube', YT_ID)])
  assert.deepEqual(await upsertLinks(db, '1', [{ provider: 'twitch', id: '6', name: 'next' }]), { linked: ['twitch'], taken: [], noprofile: [] })
  assert.deepEqual(rows.map(r => [r.provider, r.provider_account_id, r.show_on_profile]), [['twitch', '6', false], ['youtube', YT_ID, false]])
  // Nothing that described the old account survives (the creator check's columns, #500)
  const moved = rows[0] as unknown as Record<string, unknown>
  assert.deepEqual([moved.creator_since, moved.live_days, moved.channel, moved.activity_checked_at], [null, [], null, null])
})

test('upsertLinks: an account owned by member B stays B\'s; A is told it is taken and keeps A\'s old row', async () => {
  const { db, rows } = fakeTable([mine('twitch', '5', { discord_id: '2' }), mine('twitch', '9', { name: 'old' })])
  assert.deepEqual(await upsertLinks(db, '1', [{ provider: 'twitch', id: '5', name: 'x' }]), { linked: [], taken: ['twitch'], noprofile: [] })
  assert.deepEqual(rows.map(r => [r.discord_id, r.provider_account_id]), [['2', '5'], ['1', '9']])
})

test('upsertLinks race: B links the account between A\'s look and A\'s write; A is taken, A\'s old row survives', async () => {
  // Write 0 is A's refresh of the same account (finds nothing), write 1 is A's move. B takes the account in between.
  const { db, rows } = fakeTable([mine('twitch', '9', { name: 'old' })], (n, all) => {
    if (n === 1) all.push(mine('twitch', '5', { discord_id: '2' }))
  })
  assert.deepEqual(await upsertLinks(db, '1', [{ provider: 'twitch', id: '5', name: 'x' }]), { linked: [], taken: ['twitch'], noprofile: [] })
  assert.deepEqual(rows.map(r => [r.discord_id, r.provider_account_id, r.name]), [['1', '9', 'old'], ['2', '5', 'n']])
})

test('upsertLinks race: B links the account between A\'s look and A\'s first insert; A is taken, nothing of B\'s changes', async () => {
  const { db, rows } = fakeTable([], (n, all) => {
    if (n === 2) all.push(mine('twitch', '5', { discord_id: '2', name: 'b' }))
  })
  assert.deepEqual(await upsertLinks(db, '1', [{ provider: 'twitch', id: '5', name: 'x' }]), { linked: [], taken: ['twitch'], noprofile: [] })
  assert.deepEqual(rows, [mine('twitch', '5', { discord_id: '2', name: 'b' })])
})

test('upsertLinks: a member without a member_profiles row (FK 23503) gets noprofile, nothing is written; 23505 stays taken', async () => {
  const { db, rows } = fakeTable([mine('twitch', '5', { discord_id: '2' })], undefined, new Set(['1', '2']))
  assert.deepEqual(await upsertLinks(db, '3', [{ provider: 'youtube', id: YT_ID, name: 'x' }]), { linked: [], taken: [], noprofile: ['youtube'] })
  assert.equal(rows.length, 1)
  assert.deepEqual(await upsertLinks(db, '1', [{ provider: 'twitch', id: '5', name: 'x' }]), { linked: [], taken: ['twitch'], noprofile: [] })
})

test('upsertLinks: any other database error throws', async () => {
  const q = { eq: () => q, select: () => ({ data: null, error: { code: '42501', message: 'denied' } }) }
  const db = { schema: () => ({}), from: () => ({ update: () => q }) }
  await assert.rejects(upsertLinks(db, '1', [{ provider: 'twitch', id: '5', name: 'x' }]), /denied/)
})

// --- SQL level: creator_overrides (#500). Needs the local Supabase stack (pnpm db:start); skips itself when it is not running.
// Uses the LOCAL keys read from the kong container, never anything else. Invented member 900000000000000621.

const API = 'http://127.0.0.1:54421' // fixed in supabase/config.toml
const kong = spawnSync('docker', ['exec', 'supabase_kong_forestwork', 'cat', '/home/kong/kong.yml'], { encoding: 'utf8', env: { ...process.env, MSYS_NO_PATHCONV: '1' } })
const secret = kong.stdout?.match(/sb_secret_[A-Za-z0-9_-]+/)?.[0]
const publishable = kong.stdout?.match(/sb_publishable_[A-Za-z0-9_-]+/)?.[0]
const service = createClient(API, secret ?? 'absent', { auth: { persistSession: false } })
const up = !!secret && !!publishable && !(await service.from('creator_overrides').select('setting').limit(1)).error
const skip = dbSkip(up, 'the local Supabase stack with the creator_overrides migration is not running')

const MEMBER = '900000000000000621'
const ACCOUNT = { provider: 'twitch', provider_account_id: '9300001' }

async function clean() {
  await service.from('creator_overrides').delete().eq('provider_account_id', ACCOUNT.provider_account_id)
  for (const table of ['member_linked_accounts', 'member_profiles', 'discord_users']) await service.from(table).delete().eq('discord_id', MEMBER)
}

describe('creator_overrides table', { skip }, () => {
  before(async () => {
    await clean()
    assert.equal((await service.from('discord_users').insert({ discord_id: MEMBER, username: 'sql_override' })).error, null)
    assert.equal((await service.from('member_profiles').insert({ discord_id: MEMBER })).error, null)
  })
  after(clean)

  test('anon can neither read nor write it', async () => {
    const anon = createClient(API, publishable!, { auth: { persistSession: false } })
    assert.equal((await anon.from('creator_overrides').select('setting')).error?.code, '42501')
    assert.equal((await anon.from('creator_overrides').insert({ ...ACCOUNT, setting: 'on' })).error?.code, '42501')
  })

  test('only on / off and the two providers; one row per account', async () => {
    const insert = async (row: object) => (await service.from('creator_overrides').insert({ ...ACCOUNT, setting: 'off', ...row })).error?.code
    assert.equal(await insert({ setting: 'auto' }), '23514')
    assert.equal(await insert({ setting: null }), '23502')
    assert.equal(await insert({ provider: 'steam' }), '23514')
    assert.equal(await insert({}), undefined)
    assert.equal(await insert({ setting: 'on' }), '23505')
  })

  test('the override survives an unlink and re-link', async () => {
    const link = [{ provider: 'twitch' as const, id: ACCOUNT.provider_account_id, name: 'sql_override' }]
    await upsertLinks(service, MEMBER, link)
    assert.equal(await deleteLink(service, MEMBER, 'twitch'), true)
    await upsertLinks(service, MEMBER, link)
    const { data } = await service.from('creator_overrides').select('setting').match(ACCOUNT)
    assert.deepEqual(data, [{ setting: 'off' }])
  })
})
