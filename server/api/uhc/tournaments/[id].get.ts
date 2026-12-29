// GET /api/uhc/tournaments/:id : one tournament with its teams, players and awards.
import { serverSupabaseServiceRole } from '#supabase/server'
import { isTournamentId, toTournament, uhcImagesBaseUrl } from '../../../utils/uhc'

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id')
  if (!isTournamentId(id)) throw createError({ statusCode: 404, statusMessage: 'Tournament not found' })

  const { data, error } = await serverSupabaseServiceRole(event).rpc('uhc_tournament', { p_id: id })
  if (error) {
    console.error('[UHC Tournament] query failed:', error.message)
    throw createError({ statusCode: 500, statusMessage: 'Could not load the tournament' })
  }
  const tournament = toTournament(data, uhcImagesBaseUrl(process.env.SUPABASE_URL))
  if (!tournament) throw createError({ statusCode: 404, statusMessage: 'Tournament not found' })

  setHeader(event, 'Cache-Control', 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800')
  return tournament
})
