// SQL-level tests for public.smp_season_tree() and public.member_smp_unlocks() (#294).
// Needs the local Supabase stack (pnpm db:start) with the migrations applied; skips itself when it is not running.
// `smp` is not exposed, so the rows are written with psql. Invented season 9001, members 9000000000000006{21,22} and
// accounts ...0621/0622; everything is removed again at the end.
import { after, before, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createClient } from '@supabase/supabase-js'
import { dbSkip } from './requireDb.ts'

const API = 'http://127.0.0.1:54421' // fixed in supabase/config.toml
const kong = spawnSync('docker', ['exec', 'supabase_kong_forestwork', 'cat', '/home/kong/kong.yml'], { encoding: 'utf8', env: { ...process.env, MSYS_NO_PATHCONV: '1' } })
const key = (kind: string) => kong.stdout?.match(new RegExp(`sb_${kind}_[A-Za-z0-9_-]+`))?.[0] ?? 'absent'
const client = (kind: string) => createClient(API, key(kind), { auth: { persistSession: false } })
const db = client('secret')
const up = key('secret') !== 'absent' && !(await db.rpc('smp_season_tree', { p_season: 9001 })).error
const skip = dbSkip(up, 'the local Supabase stack with the advancement tree migration is not running')

function psql(sql: string) {
  const r = spawnSync('docker', ['exec', '-i', 'supabase_db_forestwork', 'psql', '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-tA'], { input: sql, encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
  return r.stdout.trim()
}

const SEASON = 9001
const [MINE, OTHER] = ['900000000000000621', '900000000000000622']
const uuid = (n: number) => `00000000-0000-4000-8000-000000000${n}`
const [A, B] = [uuid(621), uuid(622)]

const clean = () => psql(`
  delete from smp.seasons where id = ${SEASON};
  delete from smp.player_bindings where player_uuid in ('${A}', '${B}');
  delete from smp.players where player_uuid in ('${A}', '${B}');
  delete from public.discord_users where discord_id in (${MINE}, ${OTHER});`)

const unlocks = (member: string, account: string, season = SEASON) =>
  db.rpc('member_smp_unlocks', { p_discord_id: member as unknown as number, p_uuid: account, p_season: season })

function seed() {
  clean()
  psql(`
    insert into public.discord_users (discord_id, username) values (${MINE}, 'sql_tree_a'), (${OTHER}, 'sql_tree_b');
    insert into smp.seasons (id, name, is_active) values (${SEASON}, 'sql tree test', false);
    insert into smp.players (player_uuid, username) values ('${A}', 'SqlTreeA'), ('${B}', 'SqlTreeB');
    insert into smp.player_bindings (player_uuid, discord_id) values ('${A}', ${MINE}), ('${B}', ${OTHER});
    insert into smp.player_stats (season, player_uuid, username) values (${SEASON}, '${A}', 'SqlTreeA'), (${SEASON}, '${B}', 'SqlTreeB');
    insert into smp.season_advancements (season, advancement_id, tab, parent_id, frame, icon, title_en, title_zh_tw) values
      (${SEASON}, 'test:t/b', 'test:t', 'test:t/Z', 'goal', 'minecraft:stone', 'Second', '二'),
      (${SEASON}, 'test:t/Z', 'test:t', null, 'task', 'minecraft:stone', 'Root', '根');
    insert into smp.season_unlocks (season, player_uuid, advancement_id, unlocked_at) values
      (${SEASON}, '${A}', 'test:t/Z', '2027-01-02 03:04:05+00'),
      (${SEASON}, '${B}', 'test:t/Z', '2027-01-02 03:04:05+00');`)
}

describe('advancement tree functions', { skip }, () => {
  before(seed)
  after(clean)

  test('the tree: player count, nodes in byte order with their own unlock counts', async () => {
    const { data, error } = await db.rpc('smp_season_tree', { p_season: SEASON })
    assert.equal(error, null)
    const tree = data as { players: number, nodes: { id: string, parent: string | null, players: number, title_zh: string }[] }
    assert.equal(tree.players, 2)
    assert.deepEqual(tree.nodes.map(n => [n.id, n.parent, n.players, n.title_zh]), [['test:t/Z', null, 2, '根'], ['test:t/b', 'test:t/Z', 0, '二']])
  })

  test('an unknown season has no nodes', async () => {
    assert.deepEqual((await db.rpc('smp_season_tree', { p_season: 9002 })).data, { players: 0, nodes: [] })
  })

  test('unlocks: own account gives pairs, or [] without any; another member\'s account gives null', async () => {
    const own = await unlocks(MINE, A)
    assert.equal(own.error, null)
    assert.deepEqual(own.data, [['test:t/Z', '2027-01-02T03:04:05+00:00']])
    assert.deepEqual((await unlocks(MINE, A, 9002)).data, [])
    assert.equal((await unlocks(MINE, B)).data, null)
    assert.equal((await unlocks(OTHER, A)).data, null)
  })

  test('only the service role may run them', async () => {
    const rights = psql(`
      select string_agg(r || ':' || has_function_privilege(r, f, 'EXECUTE'), ',' order by r, f)
      from unnest(array['anon', 'authenticated', 'service_role']) as r,
           unnest(array['public.smp_season_tree(integer)', 'public.member_smp_unlocks(bigint, uuid, integer)']) as f;`)
    assert.equal(rights, 'anon:false,anon:false,authenticated:false,authenticated:false,service_role:true,service_role:true')
    const anon = client('publishable')
    assert.equal((await anon.rpc('smp_season_tree', { p_season: SEASON })).error?.code, '42501')
    assert.equal((await anon.rpc('member_smp_unlocks', { p_discord_id: MINE as unknown as number, p_uuid: A, p_season: SEASON })).error?.code, '42501')
  })
})
