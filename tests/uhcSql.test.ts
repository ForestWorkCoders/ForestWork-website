// SQL-level tests for schema `uhc`, public.uhc_tournaments() and public.uhc_tournament() (#289).
// Needs the local Supabase stack (pnpm db:start) with the migrations applied; skips itself when it is not running.
// `uhc` is not exposed, so the rows are written with psql. Invented tournament `sqltest-cup`, players with uuids
// 00000000-0000-4000-a000-* and one member, all removed again at the end. Never resets the database.
import { after, before, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { createClient } from '@supabase/supabase-js'
import type { UhcTournament, UhcTournamentList } from '../app/types/uhc.ts'
import { toTournament, toTournamentList } from '../server/utils/uhc.ts'
import { dbSkip } from './requireDb.ts'

const API = 'http://127.0.0.1:54421' // fixed in supabase/config.toml
const kong = spawnSync('docker', ['exec', 'supabase_kong_forestwork', 'cat', '/home/kong/kong.yml'], { encoding: 'utf8', env: { ...process.env, MSYS_NO_PATHCONV: '1' } })
const key = (kind: string) => kong.stdout?.match(new RegExp(`sb_${kind}_[A-Za-z0-9_-]+`))?.[0] ?? 'absent'
const client = (kind: string) => createClient(API, key(kind), { auth: { persistSession: false } })
const db = client('secret')
const up = key('secret') !== 'absent' && !(await db.rpc('uhc_tournaments')).error
const skip = dbSkip(up, 'the local Supabase stack with the uhc migration is not running')

const run = (sql: string) => spawnSync('docker', ['exec', '-i', 'supabase_db_forestwork', 'psql', '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-tA'], { input: sql, encoding: 'utf8' })

function psql(sql: string) {
  const r = run(sql)
  assert.equal(r.status, 0, r.stderr)
  return r.stdout.trim()
}

const ID = '00000000-0000-4000-a000-000000000289'
const PLAYERS = '00000000-0000-4000-a000-'
const A = `${PLAYERS}00000000000a`
const B = `${PLAYERS}00000000000b`
const MEMBER = '900000000000000289'
const NOBODY = '900000000000000288' // no discord_users row
const TABLES = ['series', 'tournaments', 'teams', 'team_players', 'players', 'awards', 'events']
const HELPERS = ['person_json', 'teams_json', 'awards_json', 'events_json']
const NAME_CALL = `uhc.shown_name('a', 'b', 'c')`

const clean = () => psql(`
  delete from uhc.tournaments where id = '${ID}';
  delete from uhc.players where player_uuid::text like '${PLAYERS}%';
  delete from public.discord_users where discord_id = ${MEMBER};`)

function seed() {
  clean()
  psql(`
    insert into uhc.tournaments (id, code, series_id, title) values ('${ID}', 'sqltest-cup', 'muhc', 'SQL test cup');
    insert into uhc.players (player_uuid, display_name, discord_id) values ('${A}', 'A', null), ('${B}', 'B', ${NOBODY});
    insert into uhc.teams (id, tournament_id, round, placement, disqualified) values
      ('sqltest-r3', '${ID}', 3, 1, false), ('sqltest-r2', '${ID}', 2, 1, false),
      ('sqltest-out', '${ID}', 1, null, true), ('sqltest-r1', '${ID}', 1, 1, false);
    insert into uhc.team_players (team_id, player_uuid, survival_points, kills, role) values
      ('sqltest-r1', '${B}', 2, 1, 'spy'), ('sqltest-r1', '${A}', null, null, 'captain'),
      ('sqltest-r2', '${A}', null, null, null), ('sqltest-r3', '${B}', null, null, null),
      ('sqltest-out', '${B}', null, null, null);
    insert into uhc.awards (tournament_id, award, player_uuid, amount) values ('${ID}', 'miner', '${A}', 7);
    insert into uhc.events (tournament_id, round, position, type, clock_s, victim, killer) values
      ('${ID}', 2, 1, 'glowing', null, null, null), ('${ID}', 1, 2, 'death', 90, '${B}', '${A}'),
      ('${ID}', 1, 1, 'border_start', 60, null, null);`)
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
    assert.deepEqual(t.awards, [{ award: 'miner', player_uuid: A, name: 'A', minecraft_name: null, profile_id: null, amount: 7, detail: null }])
    assert.deepEqual(t.events.map(e => [e.round, e.position, e.type, e.clock_s, e.victim?.name ?? null, e.killer?.name ?? null]), [
      [1, 1, 'border_start', 60, null, null], [1, 2, 'death', 90, 'B', 'A'], [2, 1, 'glowing', null, null, null]
    ])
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

  test('a Discord ID without a member never leaves; profile_id is null', async () => {
    const { data } = await db.rpc('uhc_tournament', { p_id: ID })
    assert.doesNotMatch(JSON.stringify(data), new RegExp(`discord|${NOBODY}`))
    assert.deepEqual((await detail(ID))!.teams[0]!.players.map(p => p.profile_id), [null, null])
    assert.doesNotMatch(JSON.stringify((await db.rpc('uhc_tournaments')).data), new RegExp(`discord|${NOBODY}`))
  })

  test('a member gives the name (nickname, then global name) and a profile_id string', async () => {
    const b = async () => (await detail(ID))!.teams[0]!.players.find(p => p.player_uuid === B)!
    psql(`insert into public.discord_users (discord_id, username, global_name, server_nick)
        values (${MEMBER}, 'sqltest_member', 'sqltest-global', 'sqltest-nick');
      update uhc.players set discord_id = ${MEMBER} where player_uuid = '${B}';`)
    assert.deepEqual([(await b()).name, (await b()).profile_id], ['sqltest-nick', MEMBER])
    psql(`update public.discord_users set server_nick = null where discord_id = ${MEMBER};`)
    assert.equal((await b()).name, 'sqltest-global')
    psql(`update public.discord_users set global_name = null where discord_id = ${MEMBER};`)
    assert.deepEqual([(await b()).name, (await b()).profile_id], ['B', MEMBER])
    seed()
  })

  test('a changed player uuid follows into seats, awards and events', async () => {
    const next = `${PLAYERS}00000000000c`
    psql(`update uhc.players set player_uuid = '${next}' where player_uuid = '${A}';`)
    const t = (await detail(ID))!
    assert.ok(t.teams[0]!.players.some(p => p.player_uuid === next))
    assert.equal(t.awards[0]!.player_uuid, next)
    assert.equal(t.events[1]!.killer!.player_uuid, next)
    psql(`update uhc.players set player_uuid = '${PLAYERS}00000000000d' where player_uuid = '${B}';`)
    assert.equal((await detail(ID))!.events[1]!.victim!.player_uuid, `${PLAYERS}00000000000d`)
    seed()
  })

  test('events: victim exactly on a death, no killer or cause without one, no negatives, video_s needs a url', () => {
    const insert = (columns: string, values: string) =>
      run(`insert into uhc.events (tournament_id, position, ${columns}) values ('${ID}', 9, ${values});`).stderr
    const bad: [string, string][] = [
      ['type', `'death'`], ['type, victim', `'glowing', '${A}'`], ['type, killer', `'glowing', '${A}'`],
      ['type, cause', `'glowing', 'lava'`], ['type', `'respawn'`], ['type, clock_s', `'glowing', -1`],
      ['type, round', `'glowing', 0`], ['type, video_s', `'glowing', 5`], ['type, video_url, video_s', `'glowing', 'https://example.com/v', -1`]
    ]
    for (const [columns, values] of bad) assert.match(insert(columns, values), /violates check constraint/, `${columns}: ${values}`)
    assert.match(run(`insert into uhc.events (tournament_id, position, type) values ('${ID}', -1, 'glowing');`).stderr, /violates check constraint/)
    assert.match(insert('type, victim', `'death', '${PLAYERS}0000000000ff'`), /violates foreign key constraint/)
  })

  test('clock_approx comes through, is off by default and needs a clock', async () => {
    const set = (round: number, position: number) =>
      run(`update uhc.events set clock_approx = true where tournament_id = '${ID}' and round = ${round} and position = ${position};`)
    const flags = async () => (await detail(ID))!.events.map(e => e.clock_approx)
    assert.deepEqual(await flags(), [false, false, false])
    assert.match(set(2, 1).stderr, /events_clock_approx_check/)
    assert.equal(set(1, 2).status, 0)
    assert.deepEqual(await flags(), [false, true, false])
    seed()
  })

  test('connection_lost comes through; it takes no victim, killer or cause', async () => {
    const insert = (columns: string, values: string) =>
      run(`insert into uhc.events (tournament_id, position, type${columns}) values ('${ID}', 9, 'connection_lost'${values});`)
    for (const [column, value] of [['victim', A], ['killer', A], ['cause', 'lava']]) {
      assert.match(insert(`, ${column}`, `, '${value}'`).stderr, /violates check constraint/, column)
    }
    assert.equal(insert('', '').status, 0)
    assert.deepEqual((await detail(ID))!.events.filter(e => e.round === 1).map(e => e.type), ['border_start', 'death', 'connection_lost'])
    seed()
  })

  test('videos, banner and MvP picture come through the detail; the list leaves them out', async () => {
    psql(`update uhc.tournaments set banner = 'banner/x.webp', mvp_image = 'mvp/x.webp',
      videos = '[{"url": "https://example.com/v", "title": "V", "kind": "montage", "embed": true}]' where id = '${ID}';`)
    const t = (await detail(ID))!
    assert.deepEqual([t.code, t.banner, t.mvp_image], ['sqltest-cup', '/banner/x.webp', '/mvp/x.webp'])
    assert.deepEqual(t.videos, [{ url: 'https://example.com/v', title: 'V', kind: 'montage', embed: true }])
    seed()
  })

  test('the list holds the series in order and the tournament without its long fields', async () => {
    const { data, error } = await db.rpc('uhc_tournaments')
    assert.equal(error, null)
    const list: UhcTournamentList = toTournamentList(data, '')
    assert.deepEqual(list.series.map(s => s.id), ['linjian', 'xingta', 'muhc'])
    assert.ok(list.tournaments.some(t => t.id === ID))
    const raw = (data as { tournaments: object[] }).tournaments[0]!
    for (const long of ['rules', 'videos', 'content_md', 'poll', 'banner', 'mvp_image']) assert.ok(!(long in raw), long)
  })

  test('the list names each player once, by display name and by the name played under', async () => {
    const names = async () => toTournamentList((await db.rpc('uhc_tournaments')).data, '').tournaments.find(t => t.id === ID)!.player_names
    assert.deepEqual(await names(), ['A', 'B'])
    psql(`update uhc.team_players set played_as = 'sqltest-alias' where team_id in ('sqltest-r1', 'sqltest-r2') and player_uuid = '${A}';
      update uhc.team_players set played_as = 'B' where team_id = 'sqltest-r3';`)
    assert.deepEqual([...await names()].sort(), ['A', 'B', 'sqltest-alias'])
    psql(`delete from uhc.teams where tournament_id = '${ID}';`)
    assert.deepEqual(await names(), [])
    seed()
  })

  test('the list also holds the name a member is shown by, and never the Discord ID', async () => {
    const list = async () => (await db.rpc('uhc_tournaments')).data
    const names = async () => [...toTournamentList(await list(), '').tournaments.find(t => t.id === ID)!.player_names].sort()
    psql(`insert into public.discord_users (discord_id, username, global_name, server_nick)
        values (${MEMBER}, 'sqltest_member', 'sqltest-global', 'sqltest-nick');
      update uhc.players set discord_id = ${MEMBER} where player_uuid = '${B}';`)
    assert.deepEqual(await names(), ['A', 'B', 'sqltest-nick'])
    assert.doesNotMatch(JSON.stringify(await list()), new RegExp(`discord|${MEMBER}`))
    psql(`update public.discord_users set server_nick = '' where discord_id = ${MEMBER};`)
    assert.deepEqual(await names(), ['A', 'B', 'sqltest-global'])
    seed()
  })

  test('banner_360 comes through the detail only, is off by default and needs a banner', async () => {
    const set = (banner: string) => run(`update uhc.tournaments set banner = ${banner}, banner_360 = true where id = '${ID}';`)
    assert.equal((await detail(ID))!.banner_360, false)
    assert.match(set('null').stderr, /violates check constraint/)
    assert.equal(set(`'banner/x.webp'`).status, 0)
    assert.equal((await detail(ID))!.banner_360, true)
    const rows = ((await db.rpc('uhc_tournaments')).data as { tournaments: object[] }).tournaments
    assert.ok(rows.every(row => !('banner_360' in row)))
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

  test('map_seed is text: a 19-digit seed comes through exactly, none is null, anything but digits is refused', async () => {
    const set = (value: string) => run(`update uhc.tournaments set map_seed = ${value} where id = '${ID}';`)
    assert.equal(psql(`select data_type from information_schema.columns
      where table_schema = 'uhc' and table_name = 'tournaments' and column_name = 'map_seed'`), 'text')
    assert.equal((await detail(ID))!.map_seed, null)
    assert.equal(set(`'-8123456789012345679'`).status, 0)
    assert.equal((await detail(ID))!.map_seed, '-8123456789012345679')
    for (const bad of ['', '-', '12a', '1.5', ' 1', '+1', '--1']) assert.match(set(`'${bad}'`).stderr, /tournaments_map_seed_check/, `'${bad}'`)
    assert.equal(set('null').status, 0)
    seed()
  })

  test('team survival_points comes through, 0 included; none is null, a negative is refused', async () => {
    const set = (value: string) => run(`update uhc.teams set survival_points = ${value} where id = 'sqltest-r1';`)
    const points = async () => (await detail(ID))!.teams.map(m => m.survival_points)
    assert.deepEqual(await points(), [null, null, null, null])
    assert.equal(set('7').status, 0)
    assert.deepEqual(await points(), [7, null, null, null])
    assert.equal(set('0').status, 0)
    assert.deepEqual(await points(), [0, null, null, null])
    assert.match(set('-1').stderr, /teams_survival_points_check/)
    seed()
  })

  test('an unknown id gives null', async () => {
    assert.equal(await detail(`${PLAYERS}00000000dead`), null)
  })

  test('a malformed id is refused by the database', async () => {
    assert.equal((await db.rpc('uhc_tournament', { p_id: 'sqltest-cup' })).error?.code, '22P02')
  })

  test('the local seed can run twice', () => {
    const sql = readFileSync(new URL('../supabase/seed/90_uhc.sql', import.meta.url), 'utf8')
    psql(sql)
    psql(sql)
    assert.equal(psql(`select string_agg(role, ',' order by role) from uhc.team_players where team_id like 'test-%'`), 'captain,spy')
    assert.equal(psql(`select string_agg(code, ',') from uhc.tournaments where code like 'test-%' and played_on_month_only`), 'test-linjian-1')
  })

  test('anon and authenticated reach no table and no function', async () => {
    for (const role of ['anon', 'authenticated']) {
      const calls = ['public.uhc_tournaments()', `public.uhc_tournament('${ID}')`, ...HELPERS.map(f => `uhc.${f}('${ID}')`), NAME_CALL]
      for (const sql of [...TABLES.map(t => `select * from uhc.${t}`), ...calls.map(c => `select ${c}`)])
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
