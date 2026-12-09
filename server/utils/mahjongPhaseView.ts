// Mahjong engine output -> the shared Phase shape (WL2f). Relative imports only so `node --test` can load this file.
import type { Column, Phase, Round, Row } from '../../app/types/phases.ts'
import type { GroupData, PhaseData } from './mahjongPhaseEngine.ts'

const row = ({ rank, account_id, team_id, name, avatar, last_score, ...stats }: any): Row => ({
    rank,
    entrant: { id: String(account_id ?? team_id), name, avatar: avatar ?? null },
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
                seat: p.seat, entrant: { name: p.name }, score: p.score, points: p.pts, winner: p.score === top
            }))
        })
    }
    return [...byGame.values()]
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
        const seats = new Set(groups.flatMap(g => g.matches.flatMap((m: any) => m.players.map((s: any) => s.seat)))).size

        return {
            id: p.id,
            title: p.title,
            subtitle: p.subtitle,
            stage: 'league',
            sides: seats || 4,
            entrant,
            final: !!p.is_final,
            columns: phaseColumns(p, config.columns),
            promotedRanks: p.promoted_ranks ?? [],
            disqualifiedRanks: p.disqualified_ranks ?? [],
            groups: groups.map(g => ({ id: g.id, title: g.title, standings: g.leaderboard.map(row), rounds: rounds(g.matches) }))
        }
    })
}
