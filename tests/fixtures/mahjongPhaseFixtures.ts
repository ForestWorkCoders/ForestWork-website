// Local fixtures for the Mahjong phase engine tests. No database, no network.
// Match rows have the columns the engine reads from mahjong.matches.

export type FixtureMatch = {
  uuid: string
  tag: number
  group_tag: string | null
  start_time: string
  end_time: string
  east_id: number | null
  east_score: number | null
  south_id: number | null
  south_score: number | null
  west_id: number | null
  west_score: number | null
  north_id: number | null
  north_score: number | null
}

let n = 0
// ids / scores in seat order E,S,W,(N); a 3-entry list is a sanma game
export function match(tag: number, group: string | null, ids: number[], scores: number[], minute = n): FixtureMatch {
  n += 1
  const t = (m: number) => new Date(Date.UTC(2026, 2, 15, 11, m)).toISOString()
  return {
    uuid: `m${String(n).padStart(3, '0')}`, tag, group_tag: group, start_time: t(minute), end_time: t(minute + 40),
    east_id: ids[0] ?? null, east_score: scores[0] ?? null,
    south_id: ids[1] ?? null, south_score: scores[1] ?? null,
    west_id: ids[2] ?? null, west_score: scores[2] ?? null,
    north_id: ids[3] ?? null, north_score: scores[3] ?? null
  }
}

export const playerDict = (ids: number[]) => new Map(ids.map(id => [id, { name: `P${id}`, avatar: null }]))

// ---------------------------------------------------------------- existing shapes (must not change)

// regular tournament: one MAIN phase, games numbered by tag, one tie, one DNF, one excluded account
export const REGULAR = {
  rule: { basepts: 25000, uma1: 15, uma2: 5, uma3: -5, uma4: -15 },
  config: { entity_type: 'player', columns: [], phases: [{ id: 'MAIN', title: '總積分榜', is_final: true, promoted_ranks: [], disqualified_ranks: [] }] },
  dnfThreshold: 2,
  excluded: [6],
  matches: () => [
    match(1, null, [1, 2, 3, 4], [40000, 30000, 20000, 10000], 0),
    match(1, null, [5, 6, 7, 8], [32000, 31000, 30000, 7000], 10),
    match(2, null, [2, 1, 4, 3], [35000, 35000, 20000, 10000], 100), // equal scores: seat order
    match(2, null, [5, 6, 7, 8], [45000, 25000, 20000, 10000], 110),
    match(3, null, [1, 2, 3, 5], [25000, 25000, 25000, 25000], 200),
    match(3, null, [9, 6, 7, 8], [60000, 20000, 10000, 10000], 210)
  ]
}

// invitational: two phases routed by group_tag, no `groups`; games indexed by tag within the phase
export const INVITATIONAL = {
  rule: { basepts: 25000, uma1: 15, uma2: 5, uma3: -5, uma4: -15 },
  config: { entity_type: 'player', columns: [{ key: 'game_1', label: 'G1' }, { key: 'game_2', label: 'G2' }], phases: [
    { id: 'G', title: '預賽', promoted_ranks: [1, 2], disqualified_ranks: [4] },
    { id: 'FINAL', title: '決賽', is_final: true }
  ] },
  dnfThreshold: 0,
  excluded: [],
  matches: () => [
    match(3, 'G', [1, 2, 3, 4], [40000, 30000, 20000, 10000], 0),
    match(4, 'G', [4, 3, 2, 1], [28000, 28000, 22000, 22000], 50),
    match(3, 'G', [5, 6, 7, 8], [50000, 20000, 20000, 10000], 5), // second table of the same tag
    match(4, 'G', [5, 6, 7, 8], [10000, 20000, 30000, 40000], 55),
    match(1, 'FINAL', [1, 5, 2, 6], [30000, 30000, 20000, 20000], 300),
    match(2, 'FINAL', [6, 2, 5, 1], [45000, 25000, 20000, 10000], 340)
  ]
}

// 3-player phase (sanma) in a phase config
export const SANMA = {
  rule: { basepts: 35000, uma1: 15, uma2: 0, uma3: -15, uma4: 0 },
  config: { entity_type: 'player', columns: [], phases: [{ id: 'S', title: '三麻', is_final: true }] },
  dnfThreshold: 0,
  excluded: [],
  matches: () => [
    match(1, 'S', [1, 2, 3], [45000, 35000, 25000], 0),
    match(2, 'S', [3, 1, 2], [40000, 40000, 25000], 40)
  ]
}

// ---------------------------------------------------------------- 小屋杯 shape (new)

// 25000 start, uma +20 / +10 / -10 / -20, no oka
export const KOYA_RULE = { basepts: 25000, uma1: 20, uma2: 10, uma3: -10, uma4: -20 }

export const KOYA_CONFIG = {
  entity_type: 'player',
  tiebreak: ['avg_rank', 'last_game_rank'],
  phases: [
    { id: 'P1', title: '初賽', columns: 2, promoted_ranks: [1, 2], groups: [{ id: 'A1' }, { id: 'A2' }, { id: 'A3' }, { id: 'A4' }] },
    { id: 'P2', title: '半決賽', columns: 2, promoted_ranks: [1, 2], groups: [{ id: 'B1' }, { id: 'B2' }] },
    { id: 'F', title: '決賽', is_final: true, columns: 3 }
  ]
}

// Account id 1 is the engine's placeholder seat, so the 16 players are accounts 101-116 (P1..P16 in the study = 100 + n).
const km = (tag: number, group: string, ids: number[], scores: number[], minute: number) => match(tag, group, ids.map(i => i + 100), scores, minute)

// Table A1 follows the study's worked example: same ranks per game, players 1 and 2 level on total and on average rank (2.0),
// player 2 2nd in the last game and player 1 3rd. (The study's made-up points put a 3rd place above a 2nd, so the raw scores
// here are re-derived to fit those ranks.) Totals after uma +20/+10/-10/-20: P1 +30.0, P2 +30.0, P3 +10.0, P4 -70.0.
//   G1  P1 43000 (1st, +38.0)  P2 29000 (2nd, +14.0)  P3 17000 (3rd, -18.0)  P4 11000 (4th, -34.0)
//   G2  P3 33000 (1st, +28.0)  P2 31000 (2nd, +16.0)  P1 27000 (3rd,  -8.0)  P4  9000 (4th, -36.0)
export const KOYA_MATCHES = () => {
  const out: FixtureMatch[] = [
    km(1, 'A1', [1, 2, 3, 4], [43000, 29000, 17000, 11000], 0),
    km(2, 'A1', [3, 2, 1, 4], [33000, 31000, 27000, 9000], 60)
  ]
  // A2..A4: plain tables, 2 games each, players 5-16
  const plain = [['A2', [5, 6, 7, 8]], ['A3', [9, 10, 11, 12]], ['A4', [13, 14, 15, 16]]] as const
  plain.forEach(([g, ids], i) => {
    out.push(km(1, g, [...ids], [40000, 30000, 20000, 10000], 10 + i))
    out.push(km(2, g, [ids[3], ids[2], ids[1], ids[0]], [38000, 32000, 18000, 12000], 70 + i))
  })
  // phase 2: 2 tables, 2 games
  out.push(km(3, 'B1', [2, 3, 5, 6], [40000, 30000, 20000, 10000], 200))
  out.push(km(4, 'B1', [6, 5, 3, 2], [40000, 30000, 20000, 10000], 260))
  out.push(km(3, 'B2', [9, 10, 13, 14], [40000, 30000, 20000, 10000], 205))
  out.push(km(4, 'B2', [14, 13, 10, 9], [40000, 30000, 20000, 10000], 265))
  // final: 3 games
  out.push(km(5, 'F', [2, 5, 9, 13], [40000, 30000, 20000, 10000], 400))
  out.push(km(6, 'F', [13, 9, 5, 2], [40000, 30000, 20000, 10000], 460))
  out.push(km(7, 'F', [2, 9, 5, 13], [40000, 30000, 20000, 10000], 520))
  return out
}

// ---------------------------------------------------------------- bubble ladder (gauntlet), 3-player tables
// Phase 1 league seeds S1..S6 (accounts 201-206; account 1 is the engine's placeholder), then 4 ladder matches tagged 1-4 in 'ladder'.
export const LADDER_RULE = SANMA.rule
export const LADDER_CONFIG = {
  entity_type: 'player',
  phases: [
    { id: 'league', title: 'Qualifier' },
    { id: 'ladder', title: 'Bubble ladder', stage: 'gauntlet', matches: 4, is_final: true }
  ]
}
const S = (n: number) => 200 + n
export const LADDER_LEAGUE = () => [
  match(1, 'league', [S(1), S(2), S(3)], [45000, 35000, 25000], 0),
  match(1, 'league', [S(4), S(5), S(6)], [40000, 35000, 30000], 5)
]
// M1 S4,S5,S6 -> S5 out (6th). M2 S3,S4,S6 -> S6 out (5th). M3 S2,S3,S4 -> S2 out (4th). M4 S1,S3,S4 -> S3 champion, S1, S4.
export const LADDER_MATCHES = (played = 4) => [
  match(1, 'ladder', [S(4), S(5), S(6)], [41200, 27800, 36000], 100),
  match(2, 'ladder', [S(3), S(4), S(6)], [38000, 36500, 30500], 150),
  match(3, 'ladder', [S(2), S(3), S(4)], [29000, 40000, 36000], 200),
  match(4, 'ladder', [S(1), S(3), S(4)], [33000, 45000, 27000], 250)
].slice(0, played)
