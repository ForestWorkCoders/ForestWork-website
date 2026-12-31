// SQL-level tests for claim_streamelements_points / streamelements_claim_status (#499, WL39c).
// Needs the local Supabase stack (pnpm db:start) with the migrations applied; skips itself when it is not running.
// Talks to the database through PostgREST with the LOCAL service key read from the kong container, never anything else.
// Invented members 900000000000000501..506 and rows named sql_claim_*; everything is removed again at the end.
import { after, before, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { dbSkip } from './requireDb.ts'

const API = 'http://127.0.0.1:54421' // fixed in supabase/config.toml
const kong = spawnSync('docker', ['exec', 'supabase_kong_forestwork', 'cat', '/home/kong/kong.yml'], { encoding: 'utf8', env: { ...process.env, MSYS_NO_PATHCONV: '1' } })
const secret = kong.stdout?.match(/sb_secret_[A-Za-z0-9_-]+/)?.[0]
const publishable = kong.stdout?.match(/sb_publishable_[A-Za-z0-9_-]+/)?.[0]
const up = !!secret && await fetch(`${API}/rest/v1/forest_coin_ledger?limit=1`, { headers: { apikey: secret, authorization: `Bearer ${secret}` } }).then(r => r.ok, () => false)
const skip = dbSkip(up, 'the local Supabase stack with the #499 migration is not running')

const H = { 'apikey': secret ?? '', 'authorization': `Bearer ${secret}`, 'content-type': 'application/json' }
const M = { none: '900000000000000501', a: '900000000000000502', b: '900000000000000503', c: '900000000000000504', d: '900000000000000505', e: '900000000000000506' }
const ids = Object.values(M)
const rest = (path: string, init: RequestInit = {}) => fetch(`${API}/rest/v1/${path}`, { ...init, headers: { ...H, ...(init.headers as object) } })
const insert = async (table: string, rows: object[]) => assert.equal((await rest(table, { method: 'POST', body: JSON.stringify(rows) })).ok, true, `insert ${table}`)
const select = async (path: string) => (await rest(path)).json() as Promise<Record<string, unknown>[]>
type Res = { status: string, row_id: number | null, coins: number | null, balance: number | null }
const rpc = async (fn: string, id: string): Promise<Res> => {
  const r = await rest(`rpc/${fn}`, { method: 'POST', body: JSON.stringify({ p_discord_id: id }) })
  assert.equal(r.ok, true, await r.clone().text())
  return ((await r.json()) as Res[])[0]!
}
const claim = (id: string) => rpc('claim_streamelements_points', id)
const status = (id: string) => rpc('streamelements_claim_status', id)
const link = (id: string, tw: string, name: string) => ({ discord_id: id, provider: 'twitch', provider_account_id: tw, name })
const seRow = (name: string, coins: number, twitchId: string | null = null) => ({ twitch_username: name, raw_points: coins * 10, standardized_coins: coins, twitch_user_id: twitchId })
const balance = async (id: string) => (await select(`member_profiles?discord_id=eq.${id}&select=forest_coins`))[0]!.forest_coins
const ledger = (id: string) => select(`forest_coin_ledger?discord_id=eq.${id}`)
const inList = `in.(${ids.join(',')})`

async function clean() {
  await rest(`forest_coin_ledger?discord_id=${inList}`, { method: 'DELETE' })
  await rest('streamelements_points?twitch_username=like.sql_claim_*', { method: 'DELETE' })
  await rest(`member_linked_accounts?discord_id=${inList}`, { method: 'DELETE' })
  await rest(`member_profiles?discord_id=${inList}`, { method: 'DELETE' })
  await rest(`discord_users?discord_id=${inList}`, { method: 'DELETE' })
}

describe('claim_streamelements_points', { skip }, () => {
  before(async () => {
    await clean()
    await insert('discord_users', ids.map(id => ({ discord_id: id, username: `sql_claim_${id.slice(-3)}` })))
    await insert('member_profiles', ids.map(id => ({ discord_id: id, forest_coins: 10 })))
  })
  after(clean)

  test('no linked Twitch account: no_link, nothing changes', async () => {
    assert.equal((await claim(M.none)).status, 'no_link')
    assert.equal(await balance(M.none), 10)
    assert.deepEqual(await ledger(M.none), [])
  })

  test('a link with no matching row: no_match', async () => {
    await insert('member_linked_accounts', [link(M.none, '7001', 'nobody_here')])
    assert.equal((await status(M.none)).status, 'no_match')
    assert.equal((await claim(M.none)).status, 'no_match')
    assert.equal(await balance(M.none), 10)
  })

  test('claim by name (case-insensitive): credits once, stores the Twitch id, writes the ledger row, a second call credits nothing', async () => {
    await insert('streamelements_points', [seRow('sql_claim_alpha', 120)])
    await insert('member_linked_accounts', [link(M.a, '7002', 'SQL_Claim_Alpha')])
    const peek = await status(M.a)
    assert.deepEqual([peek.status, peek.coins, peek.balance], ['claimable', 120, 10])
    assert.equal(await balance(M.a), 10, 'status is read-only')

    const first = await claim(M.a)
    assert.deepEqual([first.status, first.coins, first.balance], ['claimed', 120, 130])
    assert.equal(await balance(M.a), 130)
    const [row] = await select('streamelements_points?twitch_username=eq.sql_claim_alpha')
    assert.equal(row!.claimed_by, Number(M.a))
    assert.equal(row!.twitch_user_id, '7002')
    assert.ok(row!.claimed_at)
    const book = await ledger(M.a)
    assert.equal(book.length, 1)
    assert.deepEqual([book[0]!.delta, book[0]!.reason, book[0]!.ref], [120, 'streamelements_claim', row!.id])

    const second = await claim(M.a)
    assert.deepEqual([second.status, second.coins, second.balance], ['already_claimed', 120, 130])
    assert.equal(await balance(M.a), 130)
    assert.equal((await ledger(M.a)).length, 1)
  })

  test('a second member with the same name but another Twitch account gets nothing from a claimed row', async () => {
    await insert('member_linked_accounts', [link(M.b, '7003', 'sql_claim_alpha')])
    assert.equal((await claim(M.b)).status, 'no_match')
    assert.equal(await balance(M.b), 10)
    assert.deepEqual(await ledger(M.b), [])
  })

  test('a row with a stored Twitch id matches on the id, not the name (renamed account)', async () => {
    await insert('streamelements_points', [seRow('sql_claim_oldname', 50, '7004')])
    await insert('member_linked_accounts', [link(M.c, '7004', 'sql_claim_newname')])
    assert.deepEqual([(await status(M.c)).status, (await status(M.c)).coins], ['claimable', 50])
    assert.equal((await claim(M.c)).balance, 60)
  })

  test('a row with a stored Twitch id ignores a member whose name matches but whose id differs', async () => {
    await insert('streamelements_points', [seRow('sql_claim_pinned', 70, '7005')])
    await insert('member_linked_accounts', [link(M.d, '7006', 'sql_claim_pinned')])
    assert.equal((await claim(M.d)).status, 'no_match')
  })

  test('a row worth 0 coins is never offered', async () => {
    await insert('streamelements_points', [seRow('sql_claim_zero', 0)])
    await insert('member_linked_accounts', [link(M.e, '7007', 'sql_claim_zero')])
    assert.equal((await claim(M.e)).status, 'no_match')
  })
})

describe('claim_streamelements_points: Twitch id already held by another row', { skip }, () => {
  before(async () => {
    await clean()
    await insert('discord_users', ids.map(id => ({ discord_id: id, username: `sql_claim_${id.slice(-3)}` })))
    await insert('member_profiles', ids.map(id => ({ discord_id: id, forest_coins: 10 })))
  })
  after(clean)

  test('a name match whose Twitch id sits on another row is a conflict: no credit, no ledger row, no error', async () => {
    // R1 holds B's Twitch id (claimed earlier by A); R2 is unclaimed and carries B's link name, so copying the id onto R2 would hit the unique index
    await insert('streamelements_points', [{ ...seRow('sql_claim_holder', 40, '7201'), claimed_by: M.a, claimed_at: new Date().toISOString() }])
    await insert('streamelements_points', [seRow('sql_claim_victim', 90)])
    await insert('member_linked_accounts', [link(M.b, '7201', 'sql_claim_victim')])
    const peek = await status(M.b)
    assert.deepEqual([peek.status, peek.row_id, peek.coins, peek.balance], ['conflict', null, null, 10])
    const res = await claim(M.b)
    assert.deepEqual([res.status, res.coins, res.balance], ['conflict', null, 10])
    assert.equal(await balance(M.b), 10)
    assert.deepEqual(await ledger(M.b), [])
    const [victim] = await select('streamelements_points?twitch_username=eq.sql_claim_victim')
    assert.deepEqual([victim!.claimed_by, victim!.twitch_user_id], [null, null])
  })
})

describe('claim_streamelements_points: parallel requests', { skip }, () => {
  before(async () => {
    await clean()
    await insert('discord_users', ids.map(id => ({ discord_id: id, username: `sql_claim_${id.slice(-3)}` })))
    await insert('member_profiles', ids.map(id => ({ discord_id: id, forest_coins: 10 })))
  })
  after(clean)

  test('ten parallel claims by one member: exactly one credit and one ledger row', async () => {
    await insert('streamelements_points', [seRow('sql_claim_race', 200)])
    await insert('member_linked_accounts', [link(M.a, '7101', 'sql_claim_race')])
    const results = await Promise.all(Array.from({ length: 10 }, () => claim(M.a)))
    assert.equal(results.filter(r => r.status === 'claimed').length, 1)
    assert.equal(results.filter(r => r.status === 'already_claimed').length, 9)
    assert.equal(await balance(M.a), 210)
    assert.equal((await ledger(M.a)).length, 1)
  })

  test('two members claiming the same name at once: one wins, the other gets no_match', async () => {
    await insert('streamelements_points', [seRow('sql_claim_duel', 300)])
    await insert('member_linked_accounts', [link(M.b, '7102', 'sql_claim_duel'), link(M.c, '7103', 'sql_claim_duel')])
    const results = await Promise.all([claim(M.b), claim(M.c), claim(M.b), claim(M.c)])
    assert.equal(results.filter(r => r.status === 'claimed').length, 1)
    const balances = [await balance(M.b), await balance(M.c)].sort()
    assert.deepEqual(balances, [10, 310])
    assert.equal((await select(`forest_coin_ledger?discord_id=in.(${M.b},${M.c})`)).length, 1)
  })
})

describe('claim_streamelements_points: access', { skip }, () => {
  test('anon cannot call either function, nor read the ledger', async () => {
    const anon = { 'apikey': publishable!, 'authorization': `Bearer ${publishable}`, 'content-type': 'application/json' }
    for (const fn of ['claim_streamelements_points', 'streamelements_claim_status']) {
      const r = await fetch(`${API}/rest/v1/rpc/${fn}`, { method: 'POST', headers: anon, body: JSON.stringify({ p_discord_id: M.a }) })
      assert.ok(r.status === 401 || r.status === 403 || r.status === 404, `${fn}: ${r.status}`)
    }
    const led = await fetch(`${API}/rest/v1/forest_coin_ledger?limit=1`, { headers: anon })
    assert.ok(led.status === 401 || led.status === 403 || led.status === 404, `ledger: ${led.status}`)
  })

  test('the ledger refuses a zero delta, an unknown reason and a repeated (reason, ref)', async () => {
    await clean()
    await insert('discord_users', [{ discord_id: M.a, username: 'sql_claim_x' }])
    await insert('member_profiles', [{ discord_id: M.a }])
    const put = (row: object) => rest('forest_coin_ledger', { method: 'POST', body: JSON.stringify(row) })
    assert.equal((await put({ discord_id: M.a, delta: 0, reason: 'streamelements_claim', ref: 1 })).ok, false)
    assert.equal((await put({ discord_id: M.a, delta: 5, reason: 'bonus', ref: 1 })).ok, false)
    assert.equal((await put({ discord_id: M.a, delta: 5, reason: 'streamelements_claim', ref: 1 })).ok, true)
    assert.equal((await put({ discord_id: M.a, delta: 5, reason: 'streamelements_claim', ref: 1 })).ok, false)
    await clean()
  })
})
