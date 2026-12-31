// SQL-level tests for record_twitch_watch (#515, WL42).
// Needs the local Supabase stack (pnpm db:start) with the migrations applied; skips itself when it is not running.
// Talks to the database through PostgREST with the LOCAL service key read from the kong container, never anything else.
// Invented members 900000000000000601..607 and Twitch ids 9100001..; everything is removed again at the end.
import { after, before, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { dbSkip } from './requireDb.ts'

const API = 'http://127.0.0.1:54421' // fixed in supabase/config.toml
const kong = spawnSync('docker', ['exec', 'supabase_kong_forestwork', 'cat', '/home/kong/kong.yml'], { encoding: 'utf8', env: { ...process.env, MSYS_NO_PATHCONV: '1' } })
const secret = kong.stdout?.match(/sb_secret_[A-Za-z0-9_-]+/)?.[0]
const up = !!secret && await fetch(`${API}/rest/v1/twitch_watch_days?limit=1`, { headers: { apikey: secret, authorization: `Bearer ${secret}` } }).then(r => r.ok, () => false)
const skip = dbSkip(up, 'the local Supabase stack with the #515 migration is not running')

const H = { 'apikey': secret ?? '', 'authorization': `Bearer ${secret}`, 'content-type': 'application/json' }
const M = { a: '900000000000000601', b: '900000000000000602', c: '900000000000000603', d: '900000000000000604', e: '900000000000000605', f: '900000000000000606', g: '900000000000000607' }
const TW = { a: '9100001', b: '9100002', c: '9100003', d: '9100004', e: '9100005', f: '9100006', g: '9100007', host: '9100099', stranger: '9100098' }
const ids = Object.values(M)
const inList = `in.(${ids.join(',')})`
const rest = (path: string, init: RequestInit = {}) => fetch(`${API}/rest/v1/${path}`, { ...init, headers: { ...H, ...(init.headers as object) } })
const insert = async (table: string, rows: object[]) => assert.equal((await rest(table, { method: 'POST', body: JSON.stringify(rows) })).ok, true, `insert ${table}`)
const select = async (path: string) => (await rest(path)).json() as Promise<Record<string, unknown>[]>

let runCounter = 700_000_000_000 // far from any real slot number; every test takes fresh runs
const nextRun = () => ++runCounter
const watch = async (run: number, minutes: number, broadcaster: string, twitchIds: string[]) => {
  const r = await rest('rpc/record_twitch_watch', { method: 'POST', body: JSON.stringify({ p_run_id: run, p_minutes: minutes, p_broadcaster_id: broadcaster, p_twitch_ids: twitchIds }) })
  assert.equal(r.ok, true, await r.clone().text())
  return ((await r.json()) as { members: number, coins: number }[])[0]!
}
const balance = async (id: string) => (await select(`member_profiles?discord_id=eq.${id}&select=forest_coins`))[0]!.forest_coins
const ledger = (id: string) => select(`forest_coin_ledger?discord_id=eq.${id}&order=id`)
const day = async (id: string) => select(`twitch_watch_days?discord_id=eq.${id}`)
const taipeiDay = (offsetDays = 0) => new Date(Date.now() + 8 * 3600_000 + offsetDays * 86_400_000).toISOString().slice(0, 10)

async function clean() {
  await rest(`forest_coin_ledger?discord_id=${inList}`, { method: 'DELETE' })
  await rest(`twitch_watch_credits?discord_id=${inList}`, { method: 'DELETE' })
  await rest(`twitch_watch_days?discord_id=${inList}`, { method: 'DELETE' })
  await rest(`member_linked_accounts?discord_id=${inList}`, { method: 'DELETE' })
  await rest(`member_profiles?discord_id=${inList}`, { method: 'DELETE' })
  await rest(`discord_users?discord_id=${inList}`, { method: 'DELETE' })
}

describe('record_twitch_watch', { skip }, () => {
  before(async () => {
    await clean()
    await insert('discord_users', ids.map(id => ({ discord_id: id, username: `sql_watch_${id.slice(-3)}` })))
    await insert('member_profiles', ids.map(id => ({ discord_id: id, forest_coins: 10 })))
    // a..f and the host are linked Twitch members; g is a member without a link; TW.stranger belongs to nobody
    await insert('member_linked_accounts', (['a', 'b', 'c', 'd', 'e', 'f'] as const).map(k => ({ discord_id: M[k], provider: 'twitch', provider_account_id: TW[k], name: `sql_watch_${k}` })))
    await insert('member_linked_accounts', [{ discord_id: M.g, provider: 'youtube', provider_account_id: 'UC_sql_watch_g', name: 'sql_watch_g' }])
  })
  after(clean)

  test('one 5-minute poll: 2 coins (floor of 2.5), one ledger row, 5 minutes counted', async () => {
    const res = await watch(nextRun(), 5, TW.host, [TW.a])
    assert.deepEqual(res, { members: 1, coins: 2 })
    assert.equal(await balance(M.a), 12)
    const book = await ledger(M.a)
    assert.equal(book.length, 1)
    assert.deepEqual([book[0]!.delta, book[0]!.reason], [2, 'twitch_watch'])
    assert.deepEqual((await day(M.a)).map(d => [d.day, d.minutes, d.coins_paid]), [[taipeiDay(), 5, 2]])
  })

  test('linear partial credit: 10 minutes in two polls pays 5 in total (2 then 3)', async () => {
    await watch(nextRun(), 5, TW.host, [TW.b])
    await watch(nextRun(), 5, TW.host, [TW.b])
    assert.equal(await balance(M.b), 15)
    assert.deepEqual((await ledger(M.b)).map(l => l.delta), [2, 3])
    assert.deepEqual((await day(M.b)).map(d => [d.minutes, d.coins_paid]), [[10, 5]])
  })

  test('the cap: 30 minutes pay 15 coins, more minutes pay nothing and write no ledger row', async () => {
    for (let i = 0; i < 6; i++) await watch(nextRun(), 5, TW.host, [TW.c])
    assert.equal(await balance(M.c), 25)
    assert.deepEqual((await day(M.c)).map(d => [d.minutes, d.coins_paid]), [[30, 15]])
    const extra = await watch(nextRun(), 5, TW.host, [TW.c])
    assert.deepEqual(extra, { members: 1, coins: 0 })
    assert.equal(await balance(M.c), 25)
    const book = await ledger(M.c)
    assert.equal(book.reduce((n, l) => n + (l.delta as number), 0), 15)
    assert.deepEqual((await day(M.c)).map(d => [d.minutes, d.coins_paid]), [[30, 15]])
  })

  test('a call that overshoots the cap is clipped to 30 minutes', async () => {
    await watch(nextRun(), 25, TW.host, [TW.d])
    await watch(nextRun(), 25, TW.host, [TW.d])
    assert.deepEqual((await day(M.d)).map(d => [d.minutes, d.coins_paid]), [[30, 15]])
    assert.equal(await balance(M.d), 25)
  })

  test('idempotent: the same run again pays nothing, whether it repeats alone or with other members', async () => {
    const run = nextRun()
    assert.deepEqual(await watch(run, 5, TW.host, [TW.e]), { members: 1, coins: 2 })
    assert.deepEqual(await watch(run, 5, TW.host, [TW.e]), { members: 0, coins: 0 })
    assert.deepEqual(await watch(run, 5, TW.host, [TW.e, TW.f]), { members: 1, coins: 2 }) // only f is new
    assert.equal(await balance(M.e), 12)
    assert.equal(await balance(M.f), 12)
    assert.equal((await ledger(M.e)).length, 1)
  })

  test('two partners in one run: a member in both chats is counted once', async () => {
    const run = nextRun()
    await watch(run, 5, '9100090', [TW.a, TW.b])
    const a = await balance(M.a)
    await watch(run, 5, '9100091', [TW.a, TW.b])
    assert.equal(await balance(M.a), a)
  })

  test('parallel calls of the same run pay once', async () => {
    const before = await balance(M.f)
    const run = nextRun()
    const results = await Promise.all(Array.from({ length: 10 }, () => watch(run, 5, TW.host, [TW.f])))
    assert.equal(results.reduce((n, r) => n + r.members, 0), 1)
    assert.equal(await balance(M.f), (before as number) + 3) // f already had 5 minutes / 2 coins: 10 minutes pay 5 in total
  })

  test('parallel different runs for one member never exceed the cap', async () => {
    await clean()
    await insert('discord_users', ids.map(id => ({ discord_id: id, username: `sql_watch_${id.slice(-3)}` })))
    await insert('member_profiles', ids.map(id => ({ discord_id: id, forest_coins: 10 })))
    await insert('member_linked_accounts', [{ discord_id: M.a, provider: 'twitch', provider_account_id: TW.a, name: 'sql_watch_a' }])
    await Promise.all(Array.from({ length: 12 }, () => watch(nextRun(), 5, TW.host, [TW.a])))
    assert.deepEqual((await day(M.a)).map(d => [d.minutes, d.coins_paid]), [[30, 15]])
    assert.equal(await balance(M.a), 25)
    assert.equal((await ledger(M.a)).reduce((n, l) => n + (l.delta as number), 0), 15)
  })

  test('the broadcaster earns nothing on their own channel, but earns as a viewer elsewhere', async () => {
    await insert('member_linked_accounts', [{ discord_id: M.b, provider: 'twitch', provider_account_id: TW.host, name: 'sql_watch_host' }])
    const before = await balance(M.b)
    assert.deepEqual(await watch(nextRun(), 5, TW.host, [TW.host]), { members: 0, coins: 0 })
    assert.equal(await balance(M.b), before)
    assert.deepEqual(await watch(nextRun(), 5, TW.c, [TW.host]), { members: 1, coins: 2 })
    assert.equal(await balance(M.b), (before as number) + 2)
  })

  test('unlinked viewers, a YouTube-only member and unknown ids earn nothing', async () => {
    const res = await watch(nextRun(), 5, TW.host, [TW.stranger, 'UC_sql_watch_g', '', '0'])
    assert.deepEqual(res, { members: 0, coins: 0 })
    assert.equal(await balance(M.g), 10)
    assert.deepEqual(await ledger(M.g), [])
    assert.deepEqual(await day(M.g), [])
  })

  test('an empty list and a null list are fine', async () => {
    assert.deepEqual(await watch(nextRun(), 5, TW.host, []), { members: 0, coins: 0 })
    const r = await rest('rpc/record_twitch_watch', { method: 'POST', body: JSON.stringify({ p_run_id: nextRun(), p_minutes: 5, p_broadcaster_id: TW.host, p_twitch_ids: null }) })
    assert.equal(r.ok, true)
  })

  test('a new Taipei day starts again from zero', async () => {
    // a's counter is full today; moving it to yesterday is the same as the day rolling over
    await watch(nextRun(), 5, TW.host, [TW.a]) // already capped: 0 coins
    const before = await balance(M.a)
    await rest(`twitch_watch_days?discord_id=eq.${M.a}&day=eq.${taipeiDay()}`, { method: 'PATCH', body: JSON.stringify({ day: taipeiDay(-1) }) })
    assert.deepEqual(await watch(nextRun(), 5, TW.host, [TW.a]), { members: 1, coins: 2 })
    assert.equal(await balance(M.a), (before as number) + 2)
    assert.deepEqual((await day(M.a)).map(d => [d.day, d.minutes, d.coins_paid]).sort(), [[taipeiDay(-1), 30, 15], [taipeiDay(), 5, 2]])
  })

  test('minutes outside 1..30 are refused and change nothing', async () => {
    for (const p_minutes of [0, -5, 31, null]) {
      const r = await rest('rpc/record_twitch_watch', { method: 'POST', body: JSON.stringify({ p_run_id: nextRun(), p_minutes, p_broadcaster_id: TW.host, p_twitch_ids: [TW.d] }) })
      assert.equal(r.ok, false)
    }
  })

  test('the ledger refuses a second booking of the same (reason, ref)', async () => {
    const [book] = await ledger(M.a)
    const r = await rest('forest_coin_ledger', { method: 'POST', body: JSON.stringify({ discord_id: M.a, delta: 1, reason: 'twitch_watch', ref: book!.ref }) })
    assert.equal(r.status, 409)
  })

  test('anon cannot call the function or read the tables', async () => {
    const publishable = spawnSync('docker', ['exec', 'supabase_kong_forestwork', 'cat', '/home/kong/kong.yml'], { encoding: 'utf8', env: { ...process.env, MSYS_NO_PATHCONV: '1' } }).stdout?.match(/sb_publishable_[A-Za-z0-9_-]+/)?.[0] ?? ''
    const anon = { 'apikey': publishable, 'authorization': `Bearer ${publishable}`, 'content-type': 'application/json' }
    const call = await fetch(`${API}/rest/v1/rpc/record_twitch_watch`, { method: 'POST', headers: anon, body: JSON.stringify({ p_run_id: 1, p_minutes: 5, p_broadcaster_id: '1', p_twitch_ids: [TW.a] }) })
    assert.ok([401, 403, 404].includes(call.status), `rpc status ${call.status}`)
    for (const t of ['twitch_partners', 'twitch_moderator', 'twitch_watch_days', 'twitch_watch_credits']) {
      const r = await fetch(`${API}/rest/v1/${t}?limit=1`, { headers: anon })
      assert.ok(r.status === 401 || r.status === 403, `${t} status ${r.status}`)
    }
  })
})
