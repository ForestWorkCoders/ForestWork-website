// Pure tie-break helpers for Mahjong standings. No alias imports so `node --test` can load this file.

// scores in seat order E,S,W,(N) -> 1-based rank per seat; equal scores: earlier seat ranks higher.
export function seatRanks(scores: (number | null)[]): number[] {
  const order = scores.map((s, seat) => ({ s: s ?? 0, seat })).sort((a, b) => b.s - a.s || a.seat - b.seat)
  const ranks: number[] = []
  order.forEach((o, i) => {
    ranks[o.seat] = i + 1
  })
  return ranks
}

export type TieKey = 'games_played' | 'avg_rank' | 'head_to_head_avg' | 'head_to_head_last' | 'last_game_rank'
export type TieGame = { id: string, time: number, tag: number, rank: number, table: number[] }
export type TiePlayer = { id: number, total: number, games: TieGame[] }

// Regular tournaments; a later feature can pass its own list of keys.
export const REGULAR_TIE_CHAIN: TieKey[] = ['games_played', 'avg_rank', 'head_to_head_avg', 'head_to_head_last', 'last_game_rank']

const PAIR_KEYS: TieKey[] = ['head_to_head_avg', 'head_to_head_last']

// more recent = bigger
const recency = (a: TieGame, b: TieGame) => a.time - b.time || a.tag - b.tag || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
const latest = (games: TieGame[]) => games.reduce<TieGame | undefined>((m, g) => (!m || recency(g, m) > 0 ? g : m), undefined)
const rankSum = (p: TiePlayer) => p.games.reduce((s, g) => s + g.rank, 0)

// Games where both sat at the same table, as [a's rank, b's rank].
function sharedGames(a: TiePlayer, b: TiePlayer) {
  const theirs = new Map(b.games.map(g => [g.id, g]))
  return a.games.flatMap(g => (theirs.has(g.id) ? [{ game: g, mine: g.rank, other: theirs.get(g.id)!.rank }] : []))
}

// negative: a ranks higher. 0: level for this key.
const COMPARE: Record<TieKey, (a: TiePlayer, b: TiePlayer) => number> = {
  games_played: (a, b) => b.games.length - a.games.length,
  avg_rank: (a, b) => rankSum(a) * b.games.length - rankSum(b) * a.games.length,
  head_to_head_avg: (a, b) => {
    const s = sharedGames(a, b)
    return s.reduce((n, g) => n + g.mine, 0) - s.reduce((n, g) => n + g.other, 0)
  },
  head_to_head_last: (a, b) => {
    const s = sharedGames(a, b)
    const last = latest(s.map(g => g.game))
    const g = s.find(x => x.game === last)
    return g ? g.mine - g.other : 0
  },
  last_game_rank: (a, b) => (latest(a.games)?.rank ?? 0) - (latest(b.games)?.rank ?? 0)
}

function refine(group: TiePlayer[], key: TieKey): TiePlayer[][] {
  if (group.length < 2 || (PAIR_KEYS.includes(key) && group.length !== 2)) return [group]
  const cmp = COMPARE[key]
  const sorted = [...group].sort(cmp)
  const out: TiePlayer[][] = [[sorted[0]!]]
  for (const p of sorted.slice(1)) {
    const cur = out[out.length - 1]!
    if (cmp(cur[0]!, p) === 0) cur.push(p)
    else out.push([p])
  }
  return out
}

// Ordered groups; players inside one group are fully level and share a rank.
export function orderByChain(players: TiePlayer[], chain: TieKey[]): TiePlayer[][] {
  const fix = (t: number) => Number(t.toFixed(2)) // SQL rounds the sum to 2 decimals
  const sorted = [...players].sort((a, b) => fix(b.total) - fix(a.total))
  let groups: TiePlayer[][] = []
  for (const p of sorted) {
    const cur = groups[groups.length - 1]
    if (cur && fix(cur[0]!.total) === fix(p.total)) cur.push(p)
    else groups.push([p])
  }
  for (const key of chain) groups = groups.flatMap(g => refine(g, key))
  return groups
}
