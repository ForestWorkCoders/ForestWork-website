import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database, Tables } from '~/types/database.types'

// PB2 tournament results: the league weeks and the playoff bracket.
// Mapped to the shared phase shape by /api/plazmaburst/tournaments/[id]/phases.

type Team = Pick<Tables<{ schema: 'plazmaburst' }, 'teams'>, 'id' | 'name' | 'logo' | 'short_sign' | 'colour'>
type Standing = Team & { pld: number, w: number, d: number, l: number, pts: number, diff: number, rank: number }
type ScheduleMatch = { id: string, teamA?: string, teamB?: string, colorA?: string, colorB?: string, scoreA: number | null, scoreB: number | null, status: string }
type BracketMatch = { id: string, phaseTag: string | null, teamA: string | null, teamB: string | null, colourA: string | null, colourB: string | null, scoreA: number | null, scoreB: number | null, winner: 'A' | 'B' | null, _matchNum: number, nextMatchId: string | null, nextLoserMatchId: string | null }
type BracketDict = Record<string, BracketMatch[]>

export async function pb2GroupStage(supabase: SupabaseClient<Database>, tournamentId: string) {
  // 1. 獲取所有小組賽 (假設 phase_tag 以 'Week' 或 'Group' 開頭)
  const { data: matches, error } = await supabase
    .schema('plazmaburst')
    .from('matches')
    .select(`
            id,
            phase_tag,
            status,
            red_team_score,
            blue_team_score,
            scheduled_at,
            red_team:teams!matches_red_team_id_fkey(id, name, logo, short_sign, colour),
            blue_team:teams!matches_blue_team_id_fkey(id, name, logo, short_sign, colour)
        `)
    .eq('tournament_id', tournamentId)
    .is('bracket_position', null)
    .order('scheduled_at', { ascending: true })

  if (error) throw createError({ statusCode: 500, statusMessage: error.message })

  // 2. 初始化積分榜字典 (確保所有參賽隊伍都在榜單上，即使還沒打過比賽)
  const standingsMap: Record<string, Standing> = {}

  // 初始化輔助函數
  const initTeam = (team: Team | null) => {
    if (!team || standingsMap[team.id]) return
    standingsMap[team.id] = {
      id: team.id, name: team.name, short_sign: team.short_sign, colour: team.colour, logo: team.logo,
      pld: 0, w: 0, d: 0, l: 0, pts: 0, diff: 0, rank: 0
    }
  }

  // 3. 處理賽程分組與積分計算 (The Engine)
  const roundsMap: Record<string, ScheduleMatch[]> = {}

  for (const match of matches || []) {
    // --- 處理賽程列表 (Rounds) ---
    const phase = match.phase_tag || 'Uncategorized'

    if (!roundsMap[phase]) {
      roundsMap[phase] = []
    }

    roundsMap[phase].push({
      // ... 裡面保持原樣
      id: match.id,
      teamA: match.red_team?.short_sign || match.red_team?.name,
      teamB: match.blue_team?.short_sign || match.blue_team?.name,
      colorA: match.red_team?.colour,
      colorB: match.blue_team?.colour,
      scoreA: match.red_team_score,
      scoreB: match.blue_team_score,
      status: match.status
    })

    // --- 處理積分榜 (Standings) ---
    initTeam(match.red_team)
    initTeam(match.blue_team)

    // A match without a team throws here, as it always has
    const tRed = standingsMap[match.red_team!.id]!
    const tBlue = standingsMap[match.blue_team!.id]!

    // 只有已完賽或棄權的比賽才計入積分榜
    if (match.status === 'Completed' || match.status === 'Draw') {
      tRed.pld++
      tBlue.pld++
      const diffRed = (match.red_team_score || 0) - (match.blue_team_score || 0)
      const diffBlue = (match.blue_team_score || 0) - (match.red_team_score || 0)

      tRed.diff += diffRed
      tBlue.diff += diffBlue

      if (diffRed > 0) {
        tRed.w++
        tRed.pts += 3
        tBlue.l++
      } else if (diffBlue > 0) {
        tBlue.w++
        tBlue.pts += 3
        tRed.l++
      } else {
        tRed.d++
        tBlue.d++
        tRed.pts += 1
        tBlue.pts += 1
      }
    } else if (match.status === 'Walkover_Red') {
      tRed.pld++
      tBlue.pld++
      tRed.w++
      tRed.pts += 3 // 紅隊不戰而勝
      tBlue.l++
    } else if (match.status === 'Walkover_Blue') {
      tRed.pld++
      tBlue.pld++
      tBlue.w++
      tBlue.pts += 3 // 藍隊不戰而勝
      tRed.l++
    }
  }

  // 4. 將字典轉為陣列，並按 積分 > 淨勝分 > 勝場 進行排序
  const standings = Object.values(standingsMap).sort((a, b) => {
    if (b.pts !== a.pts) return b.pts - a.pts
    if (b.diff !== a.diff) return b.diff - a.diff
    return b.w - a.w
  })

  standings.forEach((team, index) => {
    team.rank = index + 1
  })

  // 格式化賽程為陣列
  const rounds = Object.entries(roundsMap).map(([roundName, matches]) => ({ roundName, matches }))

  return { standings, rounds }
}

// Qualified = the team appears in a bracket match. No bracket at all (league only / in progress): nobody is qualified.
export function markQualified<T extends { id: string }>(standings: T[], bracketTeamIds: string[]) {
  const ids = new Set(bracketTeamIds)
  return standings.map(t => ({ ...t, qualified: ids.has(t.id) }))
}

export async function pb2Bracket(supabase: SupabaseClient<Database>, tournamentId: string) {
  const { data: matches, error } = await supabase
    .schema('plazmaburst')
    .from('matches')
    .select(`
            id,
            phase_tag,
            bracket_position,
            red_team_score,
            blue_team_score,
            red_team:teams!matches_red_team_id_fkey(id, short_sign, colour),
            blue_team:teams!matches_blue_team_id_fkey(id, short_sign, colour),
            next_match_id,
            next_loser_match_id
        `)
    .eq('tournament_id', tournamentId)
    .not('bracket_position', 'is', null)

  if (error) throw createError({ statusCode: 500, statusMessage: error.message })

  // 🛡️ 防禦 1：資料集為空或 null 的優雅降級 (Early Return)
  if (!matches || matches.length === 0) {
    return {
      upperBracket: [],
      lowerBracket: [],
      teamIds: [] as string[]
    }
  }

  // 明確告訴 TS 這是兩個合法字典，而不是空物件 {}
  const brackets: { upper: BracketDict, lower: BracketDict } = {
    upper: {},
    lower: {}
  }

  matches.forEach((m) => {
    // 🛡️ 防禦 2：極端防禦，哪怕 Supabase 的過濾器漏了，這裡也不能報錯
    if (!m.bracket_position || typeof m.bracket_position !== 'string') return

    const parts = m.bracket_position.split('_')

    // 1. 使用解構賦值，將陣列元素拔出來
    const [type, roundStr, matchStr] = parts

    // 2. 嚴格型別守衛：確保這三個變數不僅存在，而且有值。
    // 這行會徹底消除 TS 的 "possibly undefined" 恐懼
    if (!type || !roundStr || !matchStr) return

    // 3. 安全操作
    const roundNum = roundStr.replace('R', '')

    // 🛡️ 防禦 3：安全的分數比較 (防禦 null 或 undefined)
    // 確保兩邊都有分數才判定勝負，如果還沒打完 (null)，winner 保持為 null
    let winner: BracketMatch['winner'] = null
    if (m.red_team_score !== null && m.blue_team_score !== null) {
      if (m.red_team_score > m.blue_team_score) winner = 'A'
      else if (m.blue_team_score > m.red_team_score) winner = 'B'
    }

    const formattedMatch = {
      id: m.id,
      phaseTag: m.phase_tag,
      teamA: m.red_team?.short_sign || null,
      teamB: m.blue_team?.short_sign || null,
      colourA: m.red_team?.colour || null,
      colourB: m.blue_team?.colour || null,
      scoreA: m.red_team_score,
      scoreB: m.blue_team_score,
      winner: winner,
      // 這裡也換成安全的 matchStr
      _matchNum: parseInt(matchStr.replace('M', '')),

      nextMatchId: m.next_match_id,
      nextLoserMatchId: m.next_loser_match_id
    }

    const targetBracket = type === 'UB' ? brackets.upper : brackets.lower
    if (!targetBracket[roundNum]) targetBracket[roundNum] = []
    targetBracket[roundNum].push(formattedMatch)
  })

  const formatBracket = (bracketDict: BracketDict) => {
    return Object.keys(bracketDict)
      .sort((a, b) => parseInt(a) - parseInt(b))
      .map((roundKey) => {
        const matchesInRound = bracketDict[roundKey]!
        matchesInRound.sort((a, b) => a._matchNum - b._matchNum)

        const dynamicTitle = matchesInRound[0]?.phaseTag || `Round ${roundKey}`

        return {
          title: dynamicTitle,
          matches: matchesInRound
        }
      })
  }

  return {
    upperBracket: formatBracket(brackets.upper),
    lowerBracket: formatBracket(brackets.lower),
    teamIds: matches.flatMap(m => [m.red_team?.id, m.blue_team?.id]).filter((id): id is string => !!id)
  }
}
