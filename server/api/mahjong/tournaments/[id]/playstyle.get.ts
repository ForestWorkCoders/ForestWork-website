import { serverSupabaseServiceRole } from '#supabase/server'
import { withDiscordIds } from '~~/server/utils/mahjongPlayer'

export default defineEventHandler(async (event) => {
  const tournamentId = getRouterParam(event, 'id')
  if (!tournamentId) {
    throw createError({ statusCode: 400, statusMessage: 'Missing tournament ID' })
  }

  // Optional ?phase=<group_tag>[,<group_tag>...]: only the matches of those tags (a phase's tables)
  const phase = phaseQuery(event)

  const client = serverSupabaseServiceRole(event)

  const { data, error } = await client
    .schema('mahjong')
    .rpc('get_tournament_playstyle_stats', {
      t_id: tournamentId,
      ...(phase ? { p_phase: phase } : {})
    })

  if (error) {
    console.error('Supabase RPC Error:', error)
    throw createError({ statusCode: 500, statusMessage: 'Failed to fetch playstyle stats' })
  }

  return (await withDiscordIds(data, client)) as typeof data
})
