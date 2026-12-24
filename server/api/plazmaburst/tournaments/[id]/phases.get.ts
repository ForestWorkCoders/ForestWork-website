import { serverSupabaseClient } from '#supabase/server'
import type { Database } from '~/types/database.types'
import type { Match, Phase, Section } from '~/types/phases'
import { markQualified, pb2Bracket, pb2GroupStage } from '~~/server/utils/pb2Results'

// PB2 results as phases: a duel league (the weeks), then the playoff bracket.
// A phase with no matches is left out.

const COLUMNS = [
  { key: 'pld', label: 'P' }, { key: 'w', label: 'W' }, { key: 'd', label: 'D' },
  { key: 'l', label: 'L' }, { key: 'diff', label: '+/-', signed: true }, { key: 'pts', label: 'Pts', main: true }
]

// League matches carry a status; bracket matches already carry `winner`
const WALKOVER: Record<string, 'A' | 'B'> = { Walkover_Red: 'A', Walkover_Blue: 'B' }

// A league match (colorA/B) or a bracket match (colourA/B, next ids): both name the sides A (red) and B (blue)
type DuelSource = {
  id: string
  status?: string | null
  scoreA: number | null
  scoreB: number | null
  teamA?: string | null
  teamB?: string | null
  colorA?: string
  colorB?: string
  colourA?: string | null
  colourB?: string | null
  nextMatchId?: string | null
  nextLoserMatchId?: string | null
}

function leagueWinner(m: DuelSource): 'A' | 'B' | null {
  const walkover = WALKOVER[m.status ?? '']
  if (walkover) return walkover
  if (m.status !== 'Completed' || m.scoreA === m.scoreB) return null
  return (m.scoreA ?? 0) > (m.scoreB ?? 0) ? 'A' : 'B'
}

export default defineEventHandler(async (event): Promise<Phase[]> => {
  const tournamentId = getRouterParam(event, 'id')
  if (!tournamentId) throw createError({ statusCode: 400, statusMessage: 'Tournament ID required' })

  // Both old shapes name the sides A (red) and B (blue)
  const duel = (m: DuelSource, winner: 'A' | 'B' | null): Match => ({
    id: m.id,
    status: m.status ?? null,
    label: WALKOVER[m.status ?? ''] ? 'W/O' : undefined,
    url: `/games/plazmaburst/tournaments/${tournamentId}/matches/${m.id}`,
    next: m.nextMatchId ?? null,
    nextLoser: m.nextLoserMatchId ?? null,
    sides: (['A', 'B'] as const).map((s) => {
      const name = m[`team${s}`]
      return {
        entrant: name ? { name, colour: m[`colour${s}`] ?? m[`color${s}`] ?? null } : null,
        score: m[`score${s}`] ?? null,
        winner: winner === s
      }
    })
  })

  const supabase = await serverSupabaseClient<Database>(event)
  const [league, bracket] = await Promise.all([pb2GroupStage(supabase, tournamentId), pb2Bracket(supabase, tournamentId)])
  const standings = markQualified(league.standings, bracket.teamIds)
  const phases: Phase[] = []

  if (league.rounds.length) phases.push({
    id: 'group',
    title: '小組賽 · Group Stage',
    stage: 'league',
    sides: 2,
    entrant: 'team',
    columns: COLUMNS,
    promotedRanks: standings.filter(t => t.qualified).map(t => t.rank),
    groups: [{
      id: 'group',
      standings: standings.map(({ rank, id, name, short_sign, colour, logo, pld, w, d, l, diff, pts }) => ({
        rank,
        entrant: { id: String(id), name, short: short_sign, colour, avatar: logo },
        stats: { pld, w, d, l, diff, pts }
      })),
      rounds: league.rounds.map(r => ({
        id: r.roundName, title: r.roundName, matches: r.matches.map(m => duel(m, leagueWinner(m)))
      }))
    }]
  })

  const sections: Section[] = [
    { id: 'upper', title: '勝部 · Upper Bracket', rounds: bracket.upperBracket },
    { id: 'lower', title: '敗部 · Lower Bracket', rounds: bracket.lowerBracket }
  ]
    .filter(s => s.rounds.length)
    .map(s => ({
      ...s,
      rounds: s.rounds.map((r, i) => ({
        id: `${s.id}_${i + 1}`, title: r.title, matches: r.matches.map(m => duel(m, m.winner))
      }))
    }))

  if (sections.length) phases.push({
    id: 'playoffs',
    title: '季後賽 · Playoffs',
    stage: bracket.lowerBracket.length ? 'double_elim' : 'single_elim',
    sides: 2,
    entrant: 'team',
    columns: [],
    groups: [{ id: 'playoffs', rounds: [], sections }]
  })

  return phases
})
