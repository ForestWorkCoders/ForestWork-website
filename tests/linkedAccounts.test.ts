// Run with: pnpm test  (node's built-in test runner)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { formatOAuthState, isProvider, parseOAuthState, pickLinkable, upsertLinks, withFlag } from '../server/utils/linkedAccounts.ts'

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

/** Records the query chain of each call; `owners` are what the owner read-backs find, in order (the account's holder after the write). */
function fakeDb(...owners: (string | null)[]) {
  const calls: { op: string, args: unknown[][] }[] = []
  const db = {
    schema: () => ({}),
    from: () => {
      const call = { op: 'select', args: [] as unknown[][] }
      calls.push(call)
      const q: Record<string, unknown> = {
        then: (ok: (v: unknown) => void) => ok({ data: [], error: null }),
        maybeSingle: () => {
          const owner = owners.shift()
          return { data: owner ? { owner } : null, error: null }
        }
      }
      for (const m of ['select', 'eq', 'neq', 'order', 'upsert', 'update', 'delete']) {
        q[m] = (...a: unknown[]) => {
          if (m === 'upsert' || m === 'update' || m === 'delete') call.op = m
          call.args.push([m, ...a])
          return q
        }
      }
      return q
    }
  }
  return { db, calls }
}

const hasEq = (call: { args: unknown[][] }, col: string, val: string) => call.args.some(a => a[0] === 'eq' && a[1] === col && a[2] === val)

test('upsertLinks: inserts without overwriting an owner, then drops the member\'s other row of that provider', async () => {
  const { db, calls } = fakeDb('1')
  const res = await upsertLinks(db, '1', [{ provider: 'youtube', id: YT_ID, name: '森の配信' }])
  assert.deepEqual(res, { linked: ['youtube'], taken: [] })
  assert.deepEqual(calls.map(c => c.op), ['upsert', 'update', 'select', 'delete'])
  const [ins, upd, , del] = calls
  assert.equal(ins!.args[0]![1].provider_account_id, YT_ID)
  assert.deepEqual(ins!.args[0]![2], { onConflict: 'provider,provider_account_id', ignoreDuplicates: true })
  assert.ok(hasEq(upd!, 'discord_id', '1'), 'the name refresh only touches this member\'s row')
  assert.ok(del!.args.some(a => a[0] === 'neq' && a[1] === 'provider_account_id' && a[2] === YT_ID))
})

test('upsertLinks: an account owned by member B stays B\'s, member A gets taken, and A\'s old row is kept', async () => {
  const { db, calls } = fakeDb('2')
  assert.deepEqual(await upsertLinks(db, '1', [{ provider: 'twitch', id: '123456789', name: 'x' }]), { linked: [], taken: ['twitch'] })
  const [ins, upd] = calls
  assert.equal((ins!.args[0]![2] as { ignoreDuplicates: boolean }).ignoreDuplicates, true) // DO NOTHING on conflict, never DO UPDATE
  assert.ok(hasEq(upd!, 'discord_id', '1')) // the update cannot touch B's row
  assert.ok(!calls.some(c => c.op === 'delete'))
})

test('upsertLinks race: B inserts between our look and our write (the first look saw nobody); still taken, nothing deleted', async () => {
  // Same fake: the only owner read happens after the write, and it finds B. A write that could move the row would show up in `ins`/`upd` args.
  const { db, calls } = fakeDb('2')
  const res = await upsertLinks(db, '1', [{ provider: 'twitch', id: '123456789', name: 'x' }])
  assert.deepEqual(res.taken, ['twitch'])
  assert.ok(!calls.some(c => c.op === 'update' && c.args.some(a => a[0] === 'update' && 'discord_id' in (a[1] as object))))
  assert.ok(!calls.some(c => c.op === 'delete'))
})
