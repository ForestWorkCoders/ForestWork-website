import { serverSupabaseServiceRole } from '#supabase/server'
import { withDiscordIds } from '~~/server/utils/mahjongPlayer'

export default defineEventHandler(async (event) => {
  const tournamentId = getRouterParam(event, 'id')
  if (!tournamentId) {
    throw createError({ statusCode: 400, statusMessage: 'Missing tournament ID' })
  }
  // Not a UUID: nothing can match, so skip the RPC instead of a 500
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(tournamentId)) return []

  // Optional ?phase=<group_tag>[,<group_tag>...]: only the matches of those tags (a phase's tables)
  const phase = phaseQuery(event)

  const client = serverSupabaseServiceRole(event)

  const { data, error } = await client
    .schema('mahjong')
    .rpc('get_tournament_yakuman', {
      t_id: tournamentId,
      ...(phase ? { p_phase: phase } : {})
    })

  if (error) {
    console.error('Supabase RPC Error:', error)
    throw createError({ statusCode: 500, statusMessage: 'Failed to fetch yakuman' })
  }

  return (await withDiscordIds(data, client)) as typeof data
})
