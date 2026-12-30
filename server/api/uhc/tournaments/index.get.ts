// GET /api/uhc/tournaments : every UHC series and tournament, the same for every visitor.
import { serverSupabaseServiceRole } from '#supabase/server'
import { toTournamentList, uhcImagesBaseUrl } from '../../../utils/uhc'

export default defineEventHandler(async (event) => {
  const { data, error } = await serverSupabaseServiceRole(event).rpc('uhc_tournaments')
  if (error) {
    console.error('[UHC Tournaments] query failed:', error.message)
    throw createError({ statusCode: 500, statusMessage: 'Could not load the tournaments' })
  }

  setHeader(event, 'Cache-Control', 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800')
  return toTournamentList(data, uhcImagesBaseUrl(process.env.SUPABASE_URL))
})
