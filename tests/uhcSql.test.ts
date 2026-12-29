// SQL-level tests for schema `uhc`, public.uhc_tournaments() and public.uhc_tournament() (#289).
// Needs the local Supabase stack (pnpm db:start) with the migrations applied; skips itself when it is not running.
// `uhc` is not exposed, so the rows are written with psql. Invented tournament and players `sqltest-*`, removed again
// at the end.
import { after, before, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { createClient } from '@supabase/supabase-js'
import type { UhcTournament, UhcTournamentList } from '../app/types/uhc.ts'
import { toTournament, toTournamentList } from '../server/utils/uhc.ts'

const API = 'http://127.0.0.1:54421' // fixed in supabase/config.toml
const kong = spawnSync('docker', ['exec', 'supabase_kong_forestwork', 'cat', '/home/kong/kong.yml'], { encoding: 'utf8', env: { ...process.env, MSYS_NO_PATHCONV: '1' } })
const key = (kind: string) => kong.stdout?.match(new RegExp(`sb_${kind}_[A-Za-z0-9_-]+`))?.[0] ?? 'absent'
const client = (kind: string) => createClient(API, key(kind), { auth: { persistSession: false } })
const db = client('secret')
const up = key('secret') !== 'absent' && !(await db.rpc('uhc_tournaments')).error
const skip = up ? false : 'the local Supabase stack with the uhc migration is not running'

const run = (sql: string) => spawnSync('docker', ['exec', '-i', 'supabase_db_forestwork', 'psql', '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-tA'], { input: sql, encoding: 'utf8' })

function psql(sql: string) {
  const r = run(sql)
  assert.equal(r.status, 0, r.stderr)
  return r.stdout.trim()
}

const ID = 'sqltest-cup'
const UUID = '00000000-0000-4000-8000-000000000289'
const TABLES = ['series', 'tournaments', 'teams', 'team_players', 'players', 'awards']

const clean = () => psql(`
  delete from uhc.tournaments where id = '${ID}';
  delete from uhc.players where id like 'sqltest-%';`)

function seed() {
  clean()
  psql(`
    insert into uhc.tournaments (id, series_id, title) values ('${ID}', 'muhc', 'SQL test cup');
    insert into uhc.players (id, display_name, player_uuid) values ('sqltest-a', 'A', '${UUID}'), ('sqltest-b', 'B', null);
    insert into uhc.teams (id, tournament_id, round, placement, disqualified) values
      ('sqltest-r3', '${ID}', 3, 1, false), ('sqltest-r2', '${ID}', 2, 1, false),
      ('sqltest-out', '${ID}', 1, null, true), ('sqltest-r1', '${ID}', 1, 1, false);
    insert into uhc.team_players (team_id, player_id, survival_points, kills, role) values
      ('sqltest-r1', 'sqltest-b', 2, 1, 'spy'), ('sqltest-r1', 'sqltest-a', null, null, 'captain'),
      ('sqltest-r2', 'sqltest-a', null, null, null), ('sqltest-r3', 'sqltest-b', null, null, null),
      ('sqltest-out', 'sqltest-b', null, null, null);
    insert into uhc.awards (tournament_id, award, player_id, amount) values ('${ID}', 'miner', 'sqltest-a', 7);`)
}

async function detail(id: string): Promise<UhcTournament | null> {
  const { data, error } = await db.rpc('uhc_tournament', { p_id: id })
  assert.equal(error, null)
  return toTournament(data, '')
}

describe('uhc functions', { skip }, () => {
  before(seed)
  after(clean)

  test('three rounds and a disqualified team come through, in round then placement order', async () => {
    const t = (await detail(ID))!
    assert.deepEqual(t.teams.map(m => [m.id, m.round, m.placement, m.disqualified]), [
      ['sqltest-r1', 1, 1, false], ['sqltest-out', 1, null, true], ['sqltest-r2', 2, 1, false], ['sqltest-r3', 3, 1, false]
    ])
    assert.deepEqual(t.teams[0]!.players.map(p => [p.name, p.survival_points, p.kills]), [['A', null, null], ['B', 2, 1]])
    assert.deepEqual(t.awards, [{ award: 'miner', player_id: 'sqltest-a', player_name: 'A', amount: 7, detail: null }])
    assert.equal(t.series.id, 'muhc')
    assert.equal(t.played_on, null)
  })

  test('a captain and a spy come through; any other role is refused', async () => {
    const t = (await detail(ID))!
    assert.deepEqual(t.teams[0]!.players.map(p => p.role), ['captain', 'spy'])
    assert.equal(t.teams[1]!.players[0]!.role, null)
    assert.match(run(`update uhc.team_players set role = 'mole' where team_id = 'sqltest-r1';`).stderr, /violates check constraint/)
  })

  test('a month-only date is flagged by both functions; the flag needs a date', async () => {
    const set = (day: string) => run(`update uhc.tournaments set played_on = ${day}, played_on_month_only = true where id = '${ID}';`)
    assert.match(set('null').stderr, /violates check constraint/)
    assert.equal(set(`'2000-05-01'`).status, 0)
    assert.equal((await detail(ID))!.played_on_month_only, true)
    const list = toTournamentList((await db.rpc('uhc_tournaments')).data, '')
    assert.equal(list.tournaments.find(t => t.id === ID)!.played_on_month_only, true)
    psql(`update uhc.tournaments set played_on = null, played_on_month_only = false where id = '${ID}';`)
  })

  test('neither function returns a player_uuid', async () => {
    for (const { data } of [await db.rpc('uhc_tournament', { p_id: ID }), await db.rpc('uhc_tournaments')])
      assert.doesNotMatch(JSON.stringify(data), new RegExp(`player_uuid|${UUID}`))
  })

  test('the list holds the series in order and the tournament without its long fields', async () => {
    const { data, error } = await db.rpc('uhc_tournaments')
    assert.equal(error, null)
    const list: UhcTournamentList = toTournamentList(data, '')
    assert.deepEqual(list.series.map(s => s.id), ['linjian', 'xingta', 'muhc'])
    assert.ok(list.tournaments.some(t => t.id === ID))
    const raw = (data as { tournaments: object[] }).tournaments[0]!
    for (const long of ['rules', 'videos', 'content_md', 'poll']) assert.ok(!(long in raw), long)
  })

  test('the list names each player once, by display name and by the name played under', async () => {
    const names = async () => toTournamentList((await db.rpc('uhc_tournaments')).data, '').tournaments.find(t => t.id === ID)!.player_names
    assert.deepEqual(await names(), ['A', 'B'])
    psql(`update uhc.team_players set played_as = 'sqltest-alias' where team_id in ('sqltest-r1', 'sqltest-r2') and player_id = 'sqltest-a';
      update uhc.team_players set played_as = 'B' where team_id = 'sqltest-r3';`)
    assert.deepEqual([...await names()].sort(), ['A', 'B', 'sqltest-alias'])
    psql(`delete from uhc.teams where tournament_id = '${ID}';`)
    assert.deepEqual(await names(), [])
    seed()
  })

  test('both functions return logo_credit without a redefinition; the page gets it from the detail', async () => {
    psql(`update uhc.tournaments set logo_credit = 'Invented Artist' where id = '${ID}';`)
    const one = await db.rpc('uhc_tournament', { p_id: ID })
    assert.equal((one.data as { logo_credit: string }).logo_credit, 'Invented Artist')
    const list = await db.rpc('uhc_tournaments')
    const rows = (list.data as { tournaments: { id: string, logo_credit: string }[] }).tournaments
    assert.equal(rows.find(t => t.id === ID)!.logo_credit, 'Invented Artist')
    assert.equal((await detail(ID))!.logo_credit, 'Invented Artist')
  })

  test('an unknown id gives null', async () => {
    assert.equal(await detail('sqltest-none'), null)
  })

  test('the local seed can run twice', () => {
    const sql = readFileSync(new URL('../supabase/seed/90_uhc.sql', import.meta.url), 'utf8')
    psql(sql)
    psql(sql)
    assert.equal(psql(`select string_agg(role, ',' order by role) from uhc.team_players where team_id like 'test-%'`), 'captain,spy')
    assert.equal(psql(`select string_agg(id, ',') from uhc.tournaments where id like 'test-%' and played_on_month_only`), 'test-linjian-1')
  })

  test('anon and authenticated reach no table and no function', async () => {
    for (const role of ['anon', 'authenticated']) {
      for (const sql of [...TABLES.map(t => `select * from uhc.${t}`), 'select public.uhc_tournaments()', `select public.uhc_tournament('${ID}')`])
        assert.match(run(`set role ${role}; ${sql};`).stderr, /permission denied/, `${role}: ${sql}`)
    }
    const anon = client('publishable')
    assert.equal((await anon.rpc('uhc_tournaments')).error?.code, '42501')
    assert.equal((await anon.rpc('uhc_tournament', { p_id: ID })).error?.code, '42501')
    assert.ok((await anon.schema('uhc').from('players').select('*')).error)
  })

  test('the service role reads the tables; the schema is not exposed; the bucket is public', async () => {
    for (const t of TABLES) psql(`set role service_role; select * from uhc.${t} limit 1;`)
    assert.ok((await db.schema('uhc').from('players').select('*')).error)
    assert.equal(psql(`select public from storage.buckets where id = 'minecraft-uhc'`), 't')
  })
})
