// Mahjong engine output -> the shared Phase shape (WL2f). Relative imports only so `node --test` can load this file.
import type { Column, Group, Match, Phase, Round, Row, Side } from '../../app/types/phases.ts'
import type { GroupData, PhaseData } from './mahjongPhaseEngine.ts'
import { seatRanks } from './mahjongTieBreak.ts'

const row = ({ rank, account_id, team_id, name, avatar, discordId, last_score, ...stats }: any): Row => ({
    rank,
    entrant: { id: String(account_id ?? team_id), name, avatar: avatar ?? null, discordId: discordId ?? null },
    stats
})

// Matches come as "Game N"; one round per game, in the engine's order
// (player phases newest game first, relay phases in game order, as the site has always shown them)
function rounds(matches: any[]): Round[] {
    const byGame = new Map<number, Round>()
    for (const m of matches) {
        const n = Number(m.round.replace('Game ', ''))
        const top = Math.max(...m.players.map((p: any) => p.score))
        if (!byGame.has(n)) byGame.set(n, { id: `game_${n}`, title: m.round, matches: [] })
        byGame.get(n)!.matches.push({
            id: m.id,
            title: m.round,
            time: m.time,
            url: m.paipu_url,
            sides: m.players.map((p: any) => ({
                seat: p.seat, entrant: { name: p.name, discordId: p.discordId ?? null }, score: p.score, points: p.pts, winner: p.score === top
            }))
        })
    }
    return [...byGame.values()]
}

// Bubble ladder (gauntlet): one 3-player table per card, Game k = Match k. 3rd place is out (except in the last match),
// the last match's table decides 1st-3rd. Seeds shown on a card come from M and k only.
// shortcut: assumes sanma tables and 1-6 placings (M + 2 players), not a general gauntlet.
function gauntlet(phaseId: string, matches: any[], M: number) {
    const games = [...matches].sort((a, b) => Number(a.round.replace('Game ', '')) - Number(b.round.replace('Game ', '')))
    const ids = Array.from({ length: M }, (_, i) => games[i]?.id ?? `${phaseId}_m${i + 1}`)
    const placings: Row[] = []
    const cards: Match[] = ids.map((id, i) => {
        const k = i + 1
        const g = games[i]
        const label = k === 1 ? `種子 ${M}、${M + 1}、${M + 2} 加入 · Seeds ${M}, ${M + 1}, ${M + 2} enter` : `種子 ${M + 1 - k} 加入 · Seed ${M + 1 - k} enters`
        const ranks = g ? seatRanks(g.players.map((p: any) => p.score)) : []
        const ranked = g ? g.players.map((p: any, s: number) => ({ p, rank: ranks[s]! })).sort((a: any, b: any) => a.rank - b.rank) : []
        for (const { p, rank } of ranked) {
            if (k === M || rank === 3) placings.push({ rank: k === M ? rank : M + 3 - k, entrant: { name: p.name, discordId: p.discordId ?? null }, stats: { out: k } })
        }
        const sides: Side[] = g
            ? ranked.map(({ p, rank }: any) => ({
                seat: p.seat, entrant: { name: p.name, discordId: p.discordId ?? null }, score: p.score, points: p.pts,
                ...(k === M ? { winner: rank === 1 } : { out: rank === 3 })
            }))
            : Array.from({ length: 3 }, () => ({ entrant: null, score: null }))
        return { id, title: `Match ${k}`, time: g?.time, url: g?.paipu_url, label, sides, next: ids[i + 1] }
    })
    return { cards, placings: placings.sort((a, b) => Number(a.rank) - Number(b.rank)) }
}

// Game columns of a phase: its own `columns` (a game count, or a list of {key, label}), else the tournament's shared list.
// The total column always comes first.
export function phaseColumns(phase: any, shared: any[] = []): Column[] {
    const games = Number.isInteger(phase.columns) && phase.columns > 0
        ? Array.from({ length: phase.columns }, (_, i) => ({ key: `game_${i + 1}`, label: `G${i + 1}` }))
        : Array.isArray(phase.columns) ? phase.columns : shared
    return [{ key: 'total', label: 'TOTAL', main: true }, ...games.map((c: any) => ({ ...c, signed: true }))]
}

export function buildPhases(format: string, config: any, data: Record<string, PhaseData>): Phase[] {
    // An event is information only: no results
    if (format === 'event') return []

    const entrant = config.entity_type === 'team' || format === 'relay' ? 'team' : 'player'

    return config.phases.map((p: any): Phase => {
        const groups: GroupData[] = data[p.id]?.groups ?? [{ id: p.id, leaderboard: [], matches: [] }]
        // 4 seats, or 3 if every table of the phase was sanma
        const ladder = p.stage === 'gauntlet'
        const seats = new Set(groups.flatMap(g => g.matches.flatMap((m: any) => m.players.map((s: any) => s.seat)))).size

        return {
            id: p.id,
            title: p.title,
            subtitle: p.subtitle,
            stage: ladder ? 'gauntlet' : 'league',
            sides: seats || 4,
            entrant,
            final: !!p.is_final,
            columns: ladder ? [{ key: 'out', label: 'MATCH', main: true }] : phaseColumns(p, config.columns),
            promotedRanks: p.promoted_ranks ?? [],
            disqualifiedRanks: p.disqualified_ranks ?? [],
            groups: groups.map((g): Group => {
                if (!ladder) return { id: g.id, title: g.title, standings: g.leaderboard.map(row), rounds: rounds(g.matches) }
                const { cards, placings } = gauntlet(p.id, g.matches, p.matches ?? 4)
                const lane = cards.map((c, i) => ({ id: `match_${i + 1}`, title: c.title!, matches: [c] }))
                return { id: g.id, title: g.title, rounds: rounds(g.matches), placings, sections: [{ id: 'ladder', title: '淘汰階梯 · Bubble ladder', rounds: lane }] }
            })
        }
    })
}
