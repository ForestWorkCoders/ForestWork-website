// Run with: node --test tests/mahjongPhases.test.ts
// WL25a: multi-table phases (`groups`), opt-in tie-break, per-phase columns. Local fixtures only; no database.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import type { Phase } from '../app/types/phases.ts'
import { processPlayerMatches } from '../server/utils/mahjongPhaseEngine.ts'
import { buildPhases, phaseColumns } from '../server/utils/mahjongPhaseView.ts'
import { REGULAR_TIE_CHAIN } from '../server/utils/mahjongTieBreak.ts'
import {
  INVITATIONAL, KOYA_CONFIG, KOYA_MATCHES, KOYA_RULE, LADDER_CONFIG, LADDER_LEAGUE, LADDER_MATCHES, LADDER_RULE, REGULAR, SANMA, match, playerDict
} from './fixtures/mahjongPhaseFixtures.ts'

const dict = playerDict(Array.from({ length: 130 }, (_, i) => i + 1))
const plain = (x: unknown) => JSON.parse(JSON.stringify(x))
type EngineArgs = Parameters<typeof processPlayerMatches>
const names = (rows: { rank: number | string, name: string }[]) => rows.map(r => `${r.rank}:${r.name}`)

// ---------------------------------------------------------------- old vs new: nothing moves for existing tournaments

// Golden file = output of the engine before WL25a (staging 8f6b65f3) on the same fixtures.
const golden = JSON.parse(readFileSync(new URL('./fixtures/mahjongPhaseGolden.json', import.meta.url), 'utf8'))

async function legacyShape(f: typeof REGULAR | typeof INVITATIONAL | typeof SANMA, chain: EngineArgs[6]) {
  const data = await processPlayerMatches(f.matches(), f.rule, f.config, dict, f.dnfThreshold, new Set(f.excluded), chain)
  return plain(Object.fromEntries(Object.entries(data).map(([id, p]) => {
    assert.equal(p.groups.length, 1, `${id}: a phase without groups is one group`)
    assert.equal(p.groups[0]!.id, id)
    assert.equal(p.groups[0]!.title, undefined)
    return [id, { leaderboard: p.groups[0]!.leaderboard, matches: p.groups[0]!.matches }]
  })))
}

test('regular tournament: standings and matches equal the pre-WL25a output', async () => {
  assert.deepEqual(await legacyShape(REGULAR, REGULAR_TIE_CHAIN), golden.regular)
})

test('invitational (phases routed by group_tag, no groups): equal to the pre-WL25a output', async () => {
  assert.deepEqual(await legacyShape(INVITATIONAL, []), golden.invitational)
})

test('sanma phase: equal to the pre-WL25a output', async () => {
  assert.deepEqual(await legacyShape(SANMA, []), golden.sanma)
})

test('a config without tiebreak never reaches the opt-in chain (invitational keeps sorting by total only)', async () => {
  const data = await processPlayerMatches(INVITATIONAL.matches(), INVITATIONAL.rule, INVITATIONAL.config, dict, 0, new Set(), [])
  assert.ok(data.G!.groups[0]!.leaderboard.every(r => r.tieGames === undefined))
})

// ---------------------------------------------------------------- 小屋杯 shape

const koya = async (config: EngineArgs[2] = KOYA_CONFIG, chain: EngineArgs[6] = []) =>
  processPlayerMatches(KOYA_MATCHES(), KOYA_RULE, config, dict, 0, new Set(), chain)

test('koya: one standings table per table, 4 + 2 + 1', async () => {
  const data = await koya()
  assert.deepEqual(data.P1!.groups.map(g => g.id), ['A1', 'A2', 'A3', 'A4'])
  assert.deepEqual(data.P2!.groups.map(g => g.id), ['B1', 'B2'])
  assert.deepEqual(data.F!.groups.map(g => g.id), ['F'])
  for (const phase of Object.values(data)) {
    for (const g of phase.groups) assert.equal(g.leaderboard.length, 4, `${g.id} has its 4 players`)
  }
  // a table only holds its own players
  assert.deepEqual(data.P1!.groups[1]!.leaderboard.map(r => r.account_id!).sort((a, b) => a - b), [105, 106, 107, 108])
  assert.equal(data.P1!.groups[0]!.title, 'A1')
})

test('koya: the study\'s worked example, level on points and average rank, last game decides', async () => {
  const a1 = (await koya()).P1!.groups[0]!.leaderboard
  assert.deepEqual(names(a1), ['1:P102', '2:P101', '3:P103', '4:P104'])
  const by = Object.fromEntries(a1.map(r => [r.name, r]))
  assert.equal(by.P101.total, 30)
  assert.equal(by.P102.total, 30)
  assert.equal(by.P103.total, 10)
  assert.equal(by.P104.total, -70)
  assert.deepEqual([by.P101.game_1, by.P101.game_2], [38, -8])
  assert.deepEqual([by.P102.game_1, by.P102.game_2], [14, 16])
})

test('koya: without the tiebreak opt-in the two level players stay in table order', async () => {
  const noTie = { ...KOYA_CONFIG, tiebreak: undefined }
  const a1 = (await koya(noTie)).P1!.groups[0]!.leaderboard
  assert.deepEqual(names(a1), ['1:P101', '2:P102', '3:P103', '4:P104'])
})

test('koya: the regular chain wins over the config (regular tournaments are not touched)', async () => {
  const odd = { ...KOYA_CONFIG, tiebreak: ['last_game_rank'] }
  const a = (await koya(odd, ['games_played'])).P1!.groups[0]!.leaderboard
  assert.deepEqual(names(a).slice(0, 2), ['1:P101', '1:P102']) // games_played leaves them level: shared rank
})

test('koya: unknown tiebreak keys are ignored', async () => {
  const a1 = (await koya({ ...KOYA_CONFIG, tiebreak: ['head_to_head_avg', 'nope'] as NonNullable<EngineArgs[2]['tiebreak']> })).P1!.groups[0]!.leaderboard
  assert.deepEqual(names(a1), ['1:P101', '2:P102', '3:P103', '4:P104'])
})

test('koya: games are numbered inside the table, whatever the match tags', async () => {
  const data = await koya()
  const b1 = data.P2!.groups[0]!.leaderboard // tags 3 and 4
  assert.ok(b1.every(r => 'game_1' in r && 'game_2' in r && !('game_3' in r)))
  assert.deepEqual(data.P2!.groups[0]!.matches.map(m => m.round), ['Game 2', 'Game 1'])
  assert.equal(Object.keys(data.F!.groups[0]!.leaderboard[0]!).filter(k => k.startsWith('game_')).length, 3)
})

test('koya: a table with no matches yet is an empty table, not an error', async () => {
  const cfg = { ...KOYA_CONFIG, phases: [{ ...KOYA_CONFIG.phases[0], groups: [{ id: 'A1' }, { id: 'A9' }] }] }
  const g = (await koya(cfg)).P1!.groups
  assert.equal(g[1]!.id, 'A9')
  assert.deepEqual(g[1]!.leaderboard, [])
})

test('players level on every key share a rank (here: two tables of one group)', async () => {
  const cfg = { entity_type: 'player', tiebreak: ['avg_rank', 'last_game_rank'], phases: [{ id: 'Z', groups: [{ id: 'Z' }] }] }
  const ms = [
    match(1, 'Z', [21, 22, 23, 24], [40000, 30000, 20000, 10000], 0),
    match(1, 'Z', [25, 26, 27, 28], [40000, 30000, 20000, 10000], 1)
  ]
  const rows = (await processPlayerMatches(ms, KOYA_RULE, cfg, dict, 0, new Set(), [])).Z!.groups[0]!.leaderboard
  assert.deepEqual(rows.map(r => r.rank), [1, 1, 3, 3, 5, 5, 7, 7])
})

// ---------------------------------------------------------------- the Phase shape the page draws

test('koya: top 2 of every table are marked (promotedRanks apply to each table\'s own ranks)', async () => {
  const phases = buildPhases('external', KOYA_CONFIG, await koya())
  const p1 = phases[0]!
  assert.deepEqual(p1.promotedRanks, [1, 2])
  assert.equal(p1.groups.length, 4)
  for (const g of p1.groups) {
    const marked = g.standings!.filter(r => p1.promotedRanks!.includes(r.rank as number))
    assert.equal(marked.length, 2, `${g.id}: two through`)
  }
  assert.deepEqual(p1.groups[0]!.standings!.map(r => r.entrant.name).slice(0, 2), ['P102', 'P101'])
})

test('koya: columns per phase (2 games, 2 games, 3 games)', async () => {
  const phases = buildPhases('external', KOYA_CONFIG, await koya())
  assert.deepEqual(phases.map(p => p.columns.map(c => c.key)), [
    ['total', 'game_1', 'game_2'], ['total', 'game_1', 'game_2'], ['total', 'game_1', 'game_2', 'game_3']
  ])
  assert.deepEqual(phases[2]!.columns.map(c => c.label), ['TOTAL', 'G1', 'G2', 'G3'])
  assert.equal(phases[2]!.final, true)
  assert.equal(phases[0]!.sides, 4)
})

test('phaseColumns: count, list, or the shared list', () => {
  const shared = [{ key: 'game_1', label: 'G1' }, { key: 'game_2', label: 'G2' }, { key: 'game_3', label: 'G3' }]
  assert.deepEqual(phaseColumns({}, shared).map(c => c.key), ['total', 'game_1', 'game_2', 'game_3'])
  assert.deepEqual(phaseColumns({ columns: 1 }, shared).map(c => c.key), ['total', 'game_1'])
  assert.deepEqual(phaseColumns({ columns: [{ key: 'game_1', label: '初' }] }, shared).map(c => c.label), ['TOTAL', '初'])
  assert.deepEqual(phaseColumns({ columns: 0 }, shared).length, 4) // not a usable count: shared list
  assert.equal(phaseColumns({}, shared)[1]!.signed, true)
  assert.equal(phaseColumns({}, shared)[0]!.signed, undefined)
})

test('existing tournaments: phases keep one group, the shared columns, and no group title', async () => {
  const data = await processPlayerMatches(INVITATIONAL.matches(), INVITATIONAL.rule, INVITATIONAL.config, dict, 0, new Set(), [])
  const phases = buildPhases('invitational', INVITATIONAL.config, data)
  assert.deepEqual(phases.map(p => p.groups.map(g => [g.id, g.title])), [[['G', undefined]], [['FINAL', undefined]]])
  assert.deepEqual(phases[0]!.columns.map(c => c.key), ['total', 'game_1', 'game_2'])
  assert.deepEqual(phases[0]!.disqualifiedRanks, [4])
})

test('an event has no phases', async () => {
  assert.deepEqual(buildPhases('event', KOYA_CONFIG, await koya()), [])
})

// ---------------------------------------------------------------- bubble ladder (gauntlet)

const S = (n: number) => 200 + n
const ladderDict = playerDict([201, 202, 203, 204, 205, 206])
const ladder = async (ms: EngineArgs[0]) => {
  const all = [...LADDER_LEAGUE(), ...ms]
  const data = await processPlayerMatches(all, LADDER_RULE, LADDER_CONFIG, ladderDict, 0, new Set(), [])
  return buildPhases('external', LADDER_CONFIG, data)
}
const cards = (p: Phase | undefined) => p!.groups[0]!.sections![0]!.rounds.map(r => r.matches[0]!)

test('ladder: worked example, 4 cards chained, out flags, winner only on the last, final placings 1-6', async () => {
  const [league, p] = await ladder(LADDER_MATCHES())
  assert.equal(league!.stage, 'league')
  assert.equal(p!.stage, 'gauntlet')
  assert.equal(p!.sides, 3)
  assert.deepEqual(p!.columns, [{ key: 'out', label: 'MATCH', main: true }])
  const g = p!.groups[0]!
  assert.equal(g.id, 'ladder')
  assert.equal(g.standings, undefined)
  assert.equal(g.rounds.length, 4)
  assert.deepEqual(g.sections![0]!.rounds.map(r => r.title), ['Match 1', 'Match 2', 'Match 3', 'Match 4'])
  const cs = cards(p)
  assert.deepEqual(cs.map(c => c.label), ['種子 4、5、6 加入 · Seeds 4, 5, 6 enter', '種子 3 加入 · Seed 3 enters', '種子 2 加入 · Seed 2 enters', '種子 1 加入 · Seed 1 enters'])
  assert.deepEqual(cs.map(c => c.next), [cs[1].id, cs[2].id, cs[3].id, undefined])
  assert.deepEqual(cs.map(c => c.sides.map(s => s.entrant!.name)), [
    ['P204', 'P206', 'P205'], ['P203', 'P204', 'P206'], ['P203', 'P204', 'P202'], ['P203', 'P201', 'P204']
  ])
  assert.deepEqual(cs.map(c => c.sides.map(s => !!s.out)), [
    [false, false, true], [false, false, true], [false, false, true], [false, false, false]
  ])
  assert.deepEqual(cs.map(c => c.sides.map(s => !!s.winner)), [
    [false, false, false], [false, false, false], [false, false, false], [true, false, false]
  ])
  assert.deepEqual(g.placings!.map(r => [r.rank, r.entrant.name]), [
    [1, 'P203'], [2, 'P201'], [3, 'P204'], [4, 'P202'], [5, 'P206'], [6, 'P205']
  ])
  assert.deepEqual(g.placings!.map(r => r.stats.out), [4, 4, 4, 3, 2, 1])
})

test('ladder: equal scores in a match follow seat order (east beats south, the lower seat is out)', async () => {
  const [, p] = await ladder([match(1, 'ladder', [S(4), S(5), S(6)], [35000, 35000, 35000], 100)])
  const c = cards(p)[0]
  assert.deepEqual(c.sides.map(s => s.entrant!.name), ['P204', 'P205', 'P206'])
  assert.deepEqual(c.sides.map(s => !!s.out), [false, false, true])
})

test('ladder: partly played keeps all cards, unplayed ones empty, placings only 6th and 5th', async () => {
  const [, p] = await ladder(LADDER_MATCHES(2))
  const cs = cards(p)
  assert.equal(cs.length, 4)
  assert.deepEqual(cs.map(c => c.sides.every(s => s.entrant === null && s.score === null)), [false, false, true, true])
  assert.deepEqual(cs.map(c => c.label), ['種子 4、5、6 加入 · Seeds 4, 5, 6 enter', '種子 3 加入 · Seed 3 enters', '種子 2 加入 · Seed 2 enters', '種子 1 加入 · Seed 1 enters'])
  assert.equal(cs[2].id, 'ladder_m3')
  assert.equal(cs[2].sides.length, 3)
  assert.deepEqual(p!.groups[0]!.placings!.map(r => [r.rank, r.entrant.name]), [[5, 'P206'], [6, 'P205']])
})
