// SQL-level tests for the creator activity columns and queries (#500).
// Needs the local Supabase stack (pnpm db:start) with the migrations applied; skips itself when it is not running.
// Uses the LOCAL service key read from the kong container, never anything else.
// Invented members 900000000000000611..612 and Twitch ids 92000xx; everything is removed again at the end.
import { after, before, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createClient } from '@supabase/supabase-js'
import { supabaseActivityDb } from '../server/utils/creatorActivity.ts'
import { upsertLinks } from '../server/utils/linkedAccounts.ts'

const API = 'http://127.0.0.1:54421' // fixed in supabase/config.toml
const kong = spawnSync('docker', ['exec', 'supabase_kong_forestwork', 'cat', '/home/kong/kong.yml'], { encoding: 'utf8', env: { ...process.env, MSYS_NO_PATHCONV: '1' } })
const secret = kong.stdout?.match(/sb_secret_[A-Za-z0-9_-]+/)?.[0]
const db = createClient(API, secret ?? 'absent', { auth: { persistSession: false } })
const up = !!secret && !(await db.from('member_linked_accounts').select('activity_checked_at').limit(1)).error
const skip = up ? false : 'the local Supabase stack with the #500 migration is not running'

const ids = ['900000000000000611', '900000000000000612']
const row = async () => (await db.from('member_linked_accounts').select('*').eq('discord_id', ids[0]!).single()).data!

async function clean() {
  for (const table of ['member_linked_accounts', 'member_profiles', 'discord_users']) await db.from(table).delete().in('discord_id', ids)
}

describe('creator activity columns', { skip }, () => {
  before(async () => {
    await clean()
    assert.equal((await db.from('discord_users').insert(ids.map(id => ({ discord_id: id, username: `sql_activity_${id.slice(-3)}` })))).error, null)
    assert.equal((await db.from('member_profiles').insert(ids.map(id => ({ discord_id: id })))).error, null)
    assert.equal((await db.from('member_linked_accounts').insert({ discord_id: ids[0], provider: 'twitch', provider_account_id: '9200001', name: 'sql_activity' })).error, null)
  })
  after(clean)

  test('defaults: override auto, no live days; the override accepts only auto / on / off', async () => {
    const r = await row()
    assert.deepEqual([r.creator_override, r.live_days, r.creator_since, r.channel], ['auto', [], null, null])
    const bad = await db.from('member_linked_accounts').update({ creator_override: 'maybe' }).eq('discord_id', ids[0]!)
    assert.equal(bad.error?.code, '23514')
  })

  test('the job\'s list and save work against the real table and leave the override alone; a moved row is not written', async () => {
    await db.from('member_linked_accounts').update({ creator_override: 'on' }).eq('discord_id', ids[0]!)
    const store = supabaseActivityDb(db)
    const mine = (await store.listLinks()).find(l => l.twitchId === '9200001')!
    const patch = { is_active: true, last_active_at: '2027-01-02T03:04:05Z', creator_since: '2027-01-02T03:04:05Z', live_days: ['2027-01-02'], channel: null, activity_checked_at: '2027-01-02T03:04:05Z' }
    assert.equal(await store.save(mine.id, '9200001', patch), true)
    assert.equal(await store.save(mine.id, '9200002', patch), false)
    const r = await row()
    assert.deepEqual([r.creator_override, r.live_days, r.is_active], ['on', ['2027-01-02'], true])
  })

  test('switching to another account resets everything that described the old one', async () => {
    await upsertLinks(db, ids[0]!, [{ provider: 'twitch', id: '9200003', name: 'sql_activity_next' }])
    const r = await row()
    assert.deepEqual(
      [r.provider_account_id, r.creator_override, r.creator_since, r.live_days, r.channel, r.is_active, r.last_active_at, r.activity_checked_at],
      ['9200003', 'auto', null, [], null, null, null, null])
  })
})
