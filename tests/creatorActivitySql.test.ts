// SQL-level tests for the creator activity columns and queries (#500).
// Needs the local Supabase stack (pnpm db:start) with the migrations applied; skips itself when it is not running.
// Uses the LOCAL service key read from the kong container, never anything else.
// Invented members 900000000000000611..614 and Twitch ids 92000xx; everything is removed again at the end.
// The creator_videos tests also run psql in the db container, to hold two sessions open against each other.
import { after, before, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { createClient } from '@supabase/supabase-js'
import { supabaseActivityDb } from '../server/utils/creatorActivity.ts'
import { deleteLink, upsertLinks } from '../server/utils/linkedAccounts.ts'
import { dbSkip } from './requireDb.ts'

const API = 'http://127.0.0.1:54421' // fixed in supabase/config.toml
const kong = spawnSync('docker', ['exec', 'supabase_kong_forestwork', 'cat', '/home/kong/kong.yml'], { encoding: 'utf8', env: { ...process.env, MSYS_NO_PATHCONV: '1' } })
const secret = kong.stdout?.match(/sb_secret_[A-Za-z0-9_-]+/)?.[0]
const db = createClient(API, secret ?? 'absent', { auth: { persistSession: false } })
const up = !!secret && !(await db.from('member_linked_accounts').select('activity_checked_at').limit(1)).error
const skip = dbSkip(up, 'the local Supabase stack with the #500 migration is not running')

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

  test('defaults: no live days, not a creator, nothing cached', async () => {
    const r = await row()
    assert.deepEqual([r.live_days, r.creator_since, r.channel], [[], null, null])
  })

  test('the job\'s list and save work against the real table; a moved row is not written', async () => {
    const store = supabaseActivityDb(db)
    const mine = (await store.listLinks()).find(l => l.twitchId === '9200001')!
    const patch = { is_active: true, last_active_at: '2027-01-02T03:04:05Z', creator_since: '2027-01-02T03:04:05Z', live_days: ['2027-01-02'], channel: null, activity_checked_at: '2027-01-02T03:04:05Z' }
    assert.equal(await store.save(mine.id, '9200001', patch), true)
    assert.equal(await store.save(mine.id, '9200002', patch), false)
    const r = await row()
    assert.deepEqual([r.live_days, r.is_active], [['2027-01-02'], true])
  })

  test('switching to another account resets everything that described the old one', async () => {
    await upsertLinks(db, ids[0]!, [{ provider: 'twitch', id: '9200003', name: 'sql_activity_next' }])
    const r = await row()
    assert.deepEqual(
      [r.provider_account_id, r.creator_since, r.live_days, r.channel, r.is_active, r.last_active_at, r.activity_checked_at],
      ['9200003', null, [], null, null, null, null])
  })
})

// --- creator_videos (#500 item 3) ---
const videosUp = up && !(await db.from('creator_videos').select('video_id').limit(1)).error
const videoSkip = dbSkip(videosUp, 'the local Supabase stack with the creator_videos migration is not running')
const publishable = kong.stdout?.match(/sb_publishable_[A-Za-z0-9_-]+/)?.[0] ?? 'absent'
const members = ['900000000000000613', '900000000000000614']
const [OLD, NEXT] = ['9200013', '9200099']

const vrow = (video_id: string, started_at = '2027-01-02T00:00:00Z') => ({ video_id, title: `v${video_id}`, started_at, duration_seconds: 60, kind: 'archive' as const, thumbnail_url: null })
const listOf = (rows: ReturnType<typeof vrow>[], since: string | null = null) => ({ rows, ids: rows.map(r => r.video_id), since })
const stored = async (account: string) =>
  ((await db.from('creator_videos').select('video_id, listed').eq('provider_account_id', account).order('video_id')).data ?? []).map(r => `${r.video_id}:${r.listed}`)
const insertVideo = (account: string, id: string) =>
  `insert into public.creator_videos (provider, provider_account_id, video_id, title, started_at, duration_seconds, kind) values ('twitch', '${account}', '${id}', 't', now(), 1, 'archive')`

/** The job's upsert as one statement over a stored and a new video, pausing between the two rows. */
const upsertStoredAndNew = (account: string, seconds: number) => `
  insert into public.creator_videos (provider, provider_account_id, video_id, title, started_at, duration_seconds, kind)
  select 'twitch', '${account}', v.id, case when v.id = '2' then coalesce(pg_sleep(${seconds})::text, 't') else 't' end, now(), 1, 'archive'
    from (values ('1'), ('2')) as v(id)
  on conflict (provider, video_id) do update set title = excluded.title`

/** One psql session. ON_ERROR_STOP: a failed statement ends it with a non-zero code and the SQLSTATE on stderr. */
function psql(name: string, sql: string) {
  const child = spawn('docker', ['exec', '-e', `PGAPPNAME=${name}`, 'supabase_db_forestwork', 'psql', '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-v', 'VERBOSITY=verbose', '-c', sql])
  let err = ''
  child.stderr.on('data', d => err += d)
  return new Promise<{ code: number | null, err: string }>(res => child.on('close', code => res({ code, err })))
}

/** Waits until the named session is inside pg_sleep, so its earlier statements have run and their locks are held. */
async function sleeping(name: string) {
  const sql = `select 1 from pg_stat_activity where application_name = '${name}' and wait_event = 'PgSleep'`
  for (let i = 0; i < 50; i++) {
    if (spawnSync('docker', ['exec', 'supabase_db_forestwork', 'psql', '-U', 'postgres', '-d', 'postgres', '-tAc', sql], { encoding: 'utf8' }).stdout?.trim() === '1') return
    await new Promise(r => setTimeout(r, 100))
  }
  assert.fail(`session ${name} never got to pg_sleep`)
}

async function cleanVideos() {
  for (const table of ['member_linked_accounts', 'member_profiles', 'discord_users']) await db.from(table).delete().in('discord_id', members)
}
const relink = async (account: string) => {
  await db.from('member_linked_accounts').delete().in('discord_id', members)
  assert.equal((await db.from('member_linked_accounts').insert({ discord_id: members[0], provider: 'twitch', provider_account_id: account, name: 'sql_videos' })).error, null)
}

describe('creator_videos table', { skip: videoSkip }, () => {
  const store = supabaseActivityDb(db)
  before(async () => {
    await cleanVideos()
    assert.equal((await db.from('discord_users').insert(members.map(id => ({ discord_id: id, username: `sql_videos_${id.slice(-3)}` })))).error, null)
    assert.equal((await db.from('member_profiles').insert(members.map(id => ({ discord_id: id })))).error, null)
  })
  after(cleanVideos)

  test('a vanished video is unlisted and comes back when seen again; an empty list unlists all', async () => {
    await relink(OLD)
    await store.saveVideos(OLD, listOf([vrow('1'), vrow('2')]))
    await store.saveVideos(OLD, listOf([vrow('2')]))
    assert.deepEqual(await stored(OLD), ['1:false', '2:true'])
    await store.saveVideos(OLD, listOf([vrow('1'), vrow('2')]))
    assert.deepEqual(await stored(OLD), ['1:true', '2:true'])
    await store.saveVideos(OLD, listOf([]))
    assert.deepEqual(await stored(OLD), ['1:false', '2:false'])
  })

  test('a cut-off answer does not unlist what is as old as its oldest video or older', async () => {
    await relink(OLD)
    await store.saveVideos(OLD, listOf([vrow('1', '2026-01-01T00:00:00Z'), vrow('2', '2027-01-03T00:00:00Z'), vrow('3', '2027-01-04T00:00:00Z')]))
    await store.saveVideos(OLD, listOf([vrow('3', '2027-01-04T00:00:00Z')], '2027-01-01T00:00:00Z'))
    assert.deepEqual(await stored(OLD), ['1:true', '2:false', '3:true'])
  })

  test('unlinking deletes the rows; a late save creates nothing and does not throw', async () => {
    await relink(OLD)
    await store.saveVideos(OLD, listOf([vrow('1')]))
    await deleteLink(db, members[0]!, 'twitch')
    assert.deepEqual(await stored(OLD), [])
    await store.saveVideos(OLD, listOf([vrow('1')]))
    assert.deepEqual(await stored(OLD), [])
  })

  test('switching accounts deletes the old rows and never hands them to the new one; a late save creates nothing', async () => {
    await relink(OLD)
    await store.saveVideos(OLD, listOf([vrow('1')]))
    await upsertLinks(db, members[0]!, [{ provider: 'twitch', id: NEXT, name: 'sql_videos_next' }])
    await store.saveVideos(OLD, listOf([vrow('1'), vrow('2')]))
    assert.deepEqual([await stored(OLD), await stored(NEXT)], [[], []])
  })

  test('an in-place key change runs the trigger; a name-only update keeps the rows', async () => {
    await relink(OLD)
    await store.saveVideos(OLD, listOf([vrow('1')]))
    const mine = () => db.from('member_linked_accounts')
    assert.equal((await mine().update({ name: 'renamed', provider_account_id: OLD }).eq('discord_id', members[0]!)).error, null)
    assert.deepEqual(await stored(OLD), ['1:true'])
    assert.equal((await mine().update({ provider_account_id: NEXT }).eq('discord_id', members[0]!)).error, null)
    assert.deepEqual([await stored(OLD), await stored(NEXT)], [[], []])
  })

  const change = `update public.member_linked_accounts set provider_account_id = '${NEXT}' where discord_id = ${members[0]}`

  test('two sessions: a switch waits for the job\'s uncommitted insert, then removes it', async () => {
    await relink(OLD)
    const job = psql('fw_videos_job', `begin; ${insertVideo(OLD, '7')}; select pg_sleep(2); commit;`)
    await sleeping('fw_videos_job')
    const member = await psql('fw_videos_member', change)
    assert.deepEqual([(await job).code, member.code], [0, 0], member.err)
    assert.deepEqual([await stored(OLD), await stored(NEXT)], [[], []])
  })

  // Lock order: every path takes the link row before any video row, or these two deadlock (40P01)
  for (const [action, sql] of [
    ['unlink', `delete from public.member_linked_accounts where discord_id = ${members[0]}`],
    ['switch', change]
  ] as const) {
    test(`two sessions: ${action} while the job's upsert holds a stored and a new video; both succeed`, async () => {
      await relink(OLD)
      await store.saveVideos(OLD, listOf([vrow('1')]))
      const job = psql(`fw_videos_${action}_job`, upsertStoredAndNew(OLD, 2))
      await sleeping(`fw_videos_${action}_job`)
      const member = await psql(`fw_videos_${action}_member`, sql)
      const done = await job
      assert.deepEqual([done.code, member.code], [0, 0], done.err + member.err)
      assert.deepEqual([await stored(OLD), await stored(NEXT)], [[], []])
    })
  }

  test('two sessions: the job\'s upsert waits for an uncommitted switch, then fails with 23503', async () => {
    await relink(OLD)
    await store.saveVideos(OLD, listOf([vrow('1')]))
    const member = psql('fw_videos_switch', `begin; ${change}; select pg_sleep(2); commit;`)
    await sleeping('fw_videos_switch')
    const job = await psql('fw_videos_late', upsertStoredAndNew(OLD, 0))
    assert.equal((await member).code, 0)
    assert.match(job.err, /23503/)
    assert.deepEqual([await stored(OLD), await stored(NEXT)], [[], []])
  })

  test('anon has no access', async () => {
    const anon = createClient(API, publishable, { auth: { persistSession: false } })
    assert.ok((await anon.from('creator_videos').select('video_id')).error)
    assert.ok((await anon.from('creator_videos').insert({ provider: 'twitch', provider_account_id: OLD, ...vrow('9') })).error)
    const sql = `select bool_or(has_table_privilege(r, 'public.creator_videos', 'SELECT, INSERT, UPDATE, DELETE')) from unnest(array['anon', 'authenticated']) r`
    assert.equal(spawnSync('docker', ['exec', 'supabase_db_forestwork', 'psql', '-U', 'postgres', '-d', 'postgres', '-tAc', sql], { encoding: 'utf8' }).stdout.trim(), 'f')
  })
})
