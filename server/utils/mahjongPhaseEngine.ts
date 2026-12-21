// Standings engine for player tournaments (standard and phased), one table per group.
// Relative imports only so `node --test` can load this file.
import { calculateMahjongPoints } from './mahjongScoreEngine.ts'
import { orderByChain, seatRanks } from './mahjongTieBreak.ts'
import type { TieKey } from './mahjongTieBreak.ts'

// One group = the matches with one `group_tag`, ranked on their own. Players level on points share a rank.
export type GroupData = { id: string, title?: string, leaderboard: any[], matches: any[] }
export type PhaseData = { groups: GroupData[] }

// What a phase config may ask for. The regular tournament's chain is passed in by the caller and wins.
const OPT_IN_KEYS: TieKey[] = ['avg_rank', 'last_game_rank']

export function configuredTiebreak(phase: any, config: any): TieKey[] {
    const list = phase.tiebreak ?? config.tiebreak
    return Array.isArray(list) ? list.filter((k: TieKey) => OPT_IN_KEYS.includes(k)) : []
}

// The tables of a phase. A phase without `groups` is one table tagged like the phase (the old rule).
export function phaseGroups(phase: any): { id: string, title?: string }[] {
    if (!Array.isArray(phase.groups) || phase.groups.length === 0) return [{ id: phase.id }]
    return phase.groups.map((g: any) => ({ id: String(g.id), title: g.title ?? String(g.id) }))
}

export function formatDate(dateString: string) {
    const d = new Date(dateString)
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

type Ctx = { ruleData: any, playerDict: Map<number, any>, dnfThreshold: number, excluded: Set<number>, tieChain: TieKey[] }

// Standings and matches of one set of matches. `isMain`: the made-up whole-tournament phase, games numbered by tag.
function processGroup(phaseMatches: any[], isMain: boolean, { ruleData, playerDict, dnfThreshold, excluded, tieChain }: Ctx) {
    if (phaseMatches.length === 0) return { leaderboard: [], matches: [] }

    const uniqueTags = [...new Set(phaseMatches.map(m => m.tag))].sort((a, b) => a - b)
    const statsMap = new Map()

    const formattedMatches: any[] = []

    phaseMatches.sort((a, b) => a.tag - b.tag).forEach(m => {
        const gameIndex = isMain ? m.tag : (uniqueTags.indexOf(m.tag) + 1)
        const isSanma = m.north_id === null

        const rawPlayers = [
            { seat: '東', id: m.east_id, score: m.east_score },
            { seat: '南', id: m.south_id, score: m.south_score },
            { seat: '西', id: m.west_id, score: m.west_score }
        ]
        if (!isSanma && m.north_id) rawPlayers.push({ seat: '北', id: m.north_id, score: m.north_score })

        const ranks = seatRanks(rawPlayers.map(p => p.score))
        const table = rawPlayers.map(p => p.id).filter(Boolean) as number[]

        const matchPlayersDetails: any[] = []

        rawPlayers.forEach((p, seatIdx) => {
            if (!p.id || p.score === null) return

            const rank = ranks[seatIdx]!
            const pts = calculateMahjongPoints(p.score, rank, isSanma, ruleData)

            const playerName = playerDict.get(p.id)?.name || `Unknown_${p.id}`

            matchPlayersDetails.push({ seat: p.seat, name: playerName, discordId: playerDict.get(p.id)?.discordId, score: p.score, pts: pts })

            if (p.id !== 1) {
                if (!statsMap.has(p.id)) {
                    statsMap.set(p.id, {
                        account_id: p.id,
                        name: playerName,
                        avatar: playerDict.get(p.id)?.avatar,
                        discordId: playerDict.get(p.id)?.discordId,
                        total: 0, played: 0, games: {}, tieGames: []
                    })
                }
                const pStat = statsMap.get(p.id)!
                pStat.total += pts
                pStat.played += 1
                if (tieChain.length) pStat.tieGames.push({ id: m.uuid, time: Date.parse(m.start_time), tag: m.tag, rank, table })
                pStat.games[`game_${gameIndex}`] = pts
            }
        })

        formattedMatches.push({
            id: m.uuid,
            round: `Game ${gameIndex}`,
            time: formatDate(m.end_time),
            paipu_url: `https://game.maj-soul.com/1/?paipu=${m.uuid}`,
            players: matchPlayersDetails
        })
    })

    let rows = Array.from(statsMap.values()).sort((a, b) => b.total - a.total)

    // DNF 處理邏輯 (僅當賽事有設定 dnfThreshold 且大於 0 時生效)；取消優先於 DNF，兩者都不佔名次
    const isDNF = (p: any) => dnfThreshold > 0 && p.played < dnfThreshold
    const isOut = (p: any) => excluded.has(p.account_id) || isDNF(p)

    // 同分決勝：只排有名次的選手，同組共享名次 (1,1,3)
    const sharedRank = new Map<number, number>()
    if (tieChain.length) {
        const byId = new Map(rows.map(p => [p.account_id, p]))
        const eligible = rows.filter(p => !isOut(p)).map(p => ({ id: p.account_id, total: p.total, games: p.tieGames }))
        let before = 0
        const ordered: any[] = []
        orderByChain(eligible, tieChain).forEach(g => {
            g.forEach(t => { sharedRank.set(t.id, before + 1); ordered.push(byId.get(t.id)) })
            before += g.length
        })
        rows = [...ordered, ...rows.filter(isOut)]
    }

    let rankCounter = 1
    const tier = (rank: number | string) => rank === '取消' ? 2 : rank === 'DNF' ? 1 : 0
    const leaderboard = rows.map(p => {
        const finalRank = excluded.has(p.account_id) ? '取消' : isDNF(p) ? 'DNF' : sharedRank.get(p.account_id) ?? rankCounter++
        const result = { ...p, ...p.games, rank: finalRank, total: Number(p.total.toFixed(1)) }
        delete result.games
        delete result.tieGames
        return result
    }).sort((a, b) => tier(a.rank) - tier(b.rank))

    return {
        leaderboard,
        matches: formattedMatches.reverse() // 新對局在最上面
    }
}

// 策略 A: 標準賽 & 階段賽 (Standard & Playoffs 共用引擎)
// excluded: 被懲處取消當月成績的帳號，名次標為 '取消'
// tieChain: the regular tournament's chain. Empty = use the phase config's opt-in `tiebreak`, if any.
export async function processPlayerMatches(matches: any[], ruleData: any, config: any, playerDict: Map<number, any>, dnfThreshold: number, excluded: Set<number> = new Set(), tieChain: TieKey[] = []) {
    const data: Record<string, PhaseData> = {}

    config.phases.forEach((phase: any) => {
        const ctx: Ctx = { ruleData, playerDict, dnfThreshold, excluded, tieChain: tieChain.length ? tieChain : configuredTiebreak(phase, config) }
        const isMain = phase.id === 'MAIN'
        data[phase.id] = {
            groups: phaseGroups(phase).map(g => {
                // 常規賽(MAIN)拿所有對局；其餘按 group_tag 過濾 (group 沒列出時 group id = phase id)
                const groupMatches = isMain ? matches : matches.filter(m => m.group_tag === g.id)
                return { id: g.id, title: g.title, ...processGroup(groupMatches, isMain, ctx) }
            })
        }
    })

    return data
}
