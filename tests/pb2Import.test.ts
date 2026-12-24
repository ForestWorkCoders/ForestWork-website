// Run with: pnpm test. Pure parts of scripts/pb2-import.mjs (no database, invented data only).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
// @ts-expect-error plain .mjs without types
import { parseSeason, buildPlan, planCounts, bracketLayout, roundTitle, formatFor, formatForPlayed, main } from '../scripts/pb2-import.mjs'

// The .mjs has no types: just the fields these tests read.
interface SeasonRow { stage: string, pos: string, walkover: boolean, status: string, added?: boolean, src: string, format: string }
interface PlanMember { nickname: string, team: string, role: string }
interface PlanTeam { short: string }
interface PlanMatch { src: string, phase: string, red: string, blue: string, games: { n: number, red: number, blue: number }[], row: { status: string, completed_at?: string } }
interface DbTeam { id: string, short_sign: string }
interface DbPlayer { id: string, nickname: string }

const sample = () => JSON.parse(readFileSync(new URL('../scripts/pb2-import.sample/season-9.json', import.meta.url), 'utf8'))
const ctx = (over: object = {}) => ({ players: [], maps: [], aliases: {}, mapSpecs: {}, snap: undefined, ...over })

test('the sample parses clean and the playoffs get a bracket', () => {
  const s = parseSeason(sample(), 'season-9.json')
  assert.deepEqual(s.errors, [])
  const po = s.rows.filter((r: SeasonRow) => r.stage === 'playoffs').map((r: SeasonRow) => r.pos)
  assert.deepEqual(po, ['UB_R1_M1', 'UB_R1_M2', 'UB_R2_M1', 'UB_R2_M2'])
  assert.equal(s.tournament.title, 'Plazma League Season 9')
  assert.equal(s.tournament.created_at, '2031-03-01T18:00:00.000Z')
})

test('format comes from the winner\'s wins; titles are normalised', () => {
  assert.equal(formatFor(2), 'BO3')
  assert.equal(formatFor(3), 'BO5')
  assert.equal(formatFor(9), null)
  assert.equal(roundTitle('Quarter-final'), 'Quarter-Finals')
  assert.equal(roundTitle('Grand Final'), 'Finals')
  assert.equal(roundTitle('Week 3'), 'Week 3')
})

test('bracket: semis feed the final, losers feed the third-place match', () => {
  const m = [['#2.1.1.1', 'Semi 1'], ['#2.1.1.2', 'Semi 2'], ['#2.1.2.1', 'Final'], ['#2.1.2.2', '3rd place']].map(([no, bracket_slot]) => ({ no, bracket_slot }))
  const { layout, errors } = bracketLayout(m)
  assert.deepEqual(errors, [])
  assert.equal(layout[0].next, 2)
  assert.equal(layout[1].next, 2)
  assert.equal(layout[0].nextLoser, 3)
  assert.equal(layout[3].pos, 'UB_R2_M2')
})

test('bracket: an unparsable number or impossible shape is an error', () => {
  assert.ok(bracketLayout([{ no: 'x' }]).errors.length)
  const three = ['#2.1.1.1', '#2.1.1.2', '#2.1.1.3', '#2.1.2.1'].map(no => ({ no }))
  assert.ok(bracketLayout(three).errors.length)
})

test('checks: unknown team, non-numeric score, inconsistent games, drawn playoff', () => {
  const bad = sample()
  bad.matches[0][4] = 'Nobody'
  bad.matches[1][6] = 'two'
  bad.matches[2][11] = [['sample-map-one', 15, 1], ['sample-map-one', 15, 2], ['sample-map-one', 15, 3]] // 3-0 but series 1-2
  bad.matches[5][7] = '3' // 3-3 in the playoffs
  const errs = parseSeason(bad).errors.join('\n')
  assert.match(errs, /"Nobody" is not in teams/)
  assert.match(errs, /series scores must be numbers/)
  assert.match(errs, /games give 3-0 with 0 odd game\(s\) but the series is 1-2/)
  assert.match(errs, /playoff match cannot end 3-3/)
})

test('odd games (tie, no score) only account for wins the other games do not', () => {
  const s = sample() // Week 2: 15-12, 15-15 (odd), 4-15 inside a 1-2 series
  assert.deepEqual(parseSeason(s).errors, [])
  s.matches[2][6] = '2'
  s.matches[2][7] = '0'
  assert.match(parseSeason(s).errors.join(), /games give 1-1 with 1 odd game\(s\) but the series is 2-0/)
})

test('walkover rows: W/F decides the side; the extra list is added', () => {
  const s = parseSeason(sample())
  const w = s.rows.filter((r: SeasonRow) => r.walkover)
  assert.deepEqual(w.map((r: SeasonRow) => r.status), ['Walkover_Red', 'Walkover_Red'])
  assert.equal(w.filter((r: SeasonRow) => r.added).length, 1)
})

test('players: case-insensitive match keeps the existing spelling, alias maps, new ones are created', () => {
  const players = [{ id: 'p1', nickname: 'Sample ALDER' }, { id: 'p2', nickname: 'sample cedar' }]
  const plan = buildPlan(parseSeason(sample()), ctx({ players, aliases: { 'coach pebble': 'Sample Birch' } }))
  assert.deepEqual(plan.errors, [])
  assert.deepEqual(plan.caseOnly, [{ source: 'Sample Alder', existing: 'Sample ALDER' }])
  assert.equal(plan.matchedPlayers.length, 2)
  assert.equal(plan.newPlayers.length, 8)
  assert.ok(!plan.newPlayers.includes('Sample Alder'))
  assert.ok(plan.members.find((m: PlanMember) => m.nickname === 'Sample Birch' && m.team === 'FRN')?.role === 'manager')
})

test('an alias to nobody is an error; an unused alias is a warning', () => {
  const plan = buildPlan(parseSeason(sample()), ctx({ aliases: { 'Coach Pebble': 'Nobody Here', 'Ghost': 'Sample Iris' } }))
  assert.match(plan.errors.join(), /"Coach Pebble" -> "Nobody Here"/)
  assert.match(plan.warnings.join(), /alias "ghost" is not used/)
})

test('maps: unknown ids are listed and their games skipped; a maps.json entry creates one', () => {
  const plan = buildPlan(parseSeason(sample()), ctx({ maps: [{ id: 'm1', pb2_map_id: 'SAMPLE-MAP-ONE' }] }))
  assert.deepEqual(plan.unmatchedMaps, ['sample-map-two'])
  assert.equal(plan.matches.flatMap((m: PlanMatch) => m.games).length, 8)
  assert.equal(plan.mapsToCreate.length, 0)
  const spec = { 'sample-map-one': { pb2_map_id: 'sample-map-one', name: 'One', thumbnail_url: '/x.png', category: 'arena' } }
  assert.equal(buildPlan(parseSeason(sample()), ctx({ mapSpecs: spec })).mapsToCreate.length, 1)
})

test('plan counts, and a plan against its own result changes nothing', () => {
  const s = parseSeason(sample())
  const maps = [{ id: 'm1', pb2_map_id: 'sample-map-one' }]
  const first = buildPlan(s, ctx({ maps }))
  assert.equal(planCounts(first).created.matches, 10)
  assert.equal(planCounts(first).created.teams, 4)
  // Pretend everything was written: the same plan then has nothing to create.
  const teams = first.teams.map((t: PlanTeam, i: number) => ({ id: `t${i}`, short_sign: t.short }))
  const tid = (sh: string) => teams.find((t: DbTeam) => t.short_sign === sh)!.id
  const matches = first.matches.map((m: PlanMatch, i: number) => ({ id: `m${i}`, phase_tag: m.phase, red_team_id: tid(m.red), blue_team_id: tid(m.blue) }))
  const players = first.newPlayers.map((nickname: string, i: number) => ({ id: `p${i}`, nickname }))
  const members = plan2members(first, players, teams)
  const games = first.matches.flatMap((m: PlanMatch, i: number) => m.games.map(g => ({ match_id: `m${i}`, game_number: g.n })))
  const snap = { tournament: { id: 'T' }, teams, members, matches, games }
  const again = buildPlan(s, ctx({ players, snap, maps }))
  assert.equal(planCounts(again).created.members, 0)
  assert.equal(planCounts(again).created.games, 0)
  assert.equal(planCounts(again).created.matches, 0)
  assert.equal(planCounts(again).created.tournament, 0)
})

function plan2members(plan: { members: PlanMember[] }, players: DbPlayer[], teams: DbTeam[]) {
  return plan.members.map(m => ({
    team_id: teams.find(t => t.short_sign === m.team)!.id,
    player_id: players.find(p => p.nickname === m.nickname)!.id
  }))
}

test('prod is refused without the confirm flag and without the caller\'s env', async () => {
  await assert.rejects(main(['--source', 'x', '--target', 'prod']), /--confirm-production/)
  const keep = { u: process.env.SUPABASE_URL, k: process.env.SUPABASE_SERVICE_ROLE_KEY }
  delete process.env.SUPABASE_URL
  delete process.env.SUPABASE_SERVICE_ROLE_KEY
  try {
    await assert.rejects(main(['--source', 'x', '--target', 'prod', '--confirm-production']), /SUPABASE_URL/)
  } finally {
    if (keep.u) process.env.SUPABASE_URL = keep.u
    if (keep.k) process.env.SUPABASE_SERVICE_ROLE_KEY = keep.k
  }
  await assert.rejects(main(['--source', 'x', '--apply', '--dry-run']), /exclude each other/)
})

test('maps.json: a category outside the enum is a check error, before any write', () => {
  const spec = { 'sample-map-one': { pb2_map_id: 'sample-map-one', name: 'One', thumbnail_url: '/x.png', category: 'bogus' } }
  assert.match(buildPlan(parseSeason(sample()), ctx({ mapSpecs: spec })).errors.join(), /category "bogus" is not one of/)
})

test('a drawn league series is stored as Draw, format from the games played', () => {
  const s = parseSeason(sample())
  const draw = s.rows.find((r: SeasonRow) => r.src === '#1.1.3.1')
  assert.equal(draw.status, 'Draw')
  assert.equal(draw.format, 'BO3') // two games played, not "winner's wins" (1 -> BO1)
  assert.equal(draw.walkover, false)
  assert.equal(formatForPlayed(0), 'BO1')
  assert.equal(formatForPlayed(4), 'BO5')
  const plan = buildPlan(s, ctx())
  const m = plan.matches.find((x: PlanMatch) => x.src === '#1.1.3.1')
  assert.equal(m.row.status, 'Draw')
  assert.ok(m.row.completed_at)
  const noGames = sample()
  noGames.matches[4][11] = []
  assert.equal(parseSeason(noGames).rows.find((r: SeasonRow) => r.src === '#1.1.3.1').format, 'BO3') // series total 2 -> BO3
})

test('a drawn playoff series is still an error', () => {
  const bad = sample()
  bad.matches[5][7] = '3'
  assert.match(parseSeason(bad).errors.join(), /playoff match cannot end 3-3/)
})

test('awarded game: counts for that side, recorded score is kept', () => {
  const s = sample() // #1.1.1.1 game 1 is recorded 8-15 but awarded to side 1: series 2-1
  assert.deepEqual(parseSeason(s).errors, [])
  const game = buildPlan(parseSeason(s), ctx({ maps: [{ id: 'm1', pb2_map_id: 'sample-map-one' }] })).matches.find((m: PlanMatch) => m.src === '#1.1.1.1').games[0]
  assert.deepEqual([game.red, game.blue], [8, 15])
  s.matches[0][11][0][3] = null // without the award the same games give 1-2
  assert.match(parseSeason(s).errors.join(), /#1\.1\.1\.1: games give 1-2/)
  s.matches[0][11][0][3] = 3
  assert.match(parseSeason(s).errors.join(), /awarded must be 1 or 2/)
})

test('awarded game: object form works the same', () => {
  const s = sample()
  s.matches[0][11][0] = { map_id: 'sample-map-one', score_1: 8, score_2: 15, awarded: 1 }
  assert.deepEqual(parseSeason(s).errors, [])
})

test('a 0-0 series is a check error naming the match, not a Draw', () => {
  const s = sample()
  s.matches[4][6] = '0'
  s.matches[4][7] = '0'
  s.matches[4][11] = []
  assert.match(parseSeason(s).errors.join(), /#1\.1\.3\.1: a 0-0 series means not played/)
})
