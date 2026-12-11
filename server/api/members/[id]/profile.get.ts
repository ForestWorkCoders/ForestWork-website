// GET /api/members/:id/profile : public member profile (no Steam keys, no metadata)
import { serverSupabaseServiceRole } from '#supabase/server'
import { fetchPublicProfile, isMemberId } from '../../../utils/memberProfile'

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id')
  if (!isMemberId(id)) throw createError({ statusCode: 400, statusMessage: 'Invalid member id' })

  let profile
  try {
    profile = await fetchPublicProfile(serverSupabaseServiceRole(event), id, process.env.DISCORD_GUILD_ID)
  } catch (err) {
    console.error('[Member Profile] query failed:', err instanceof Error ? err.message : 'error')
    throw createError({ statusCode: 500, statusMessage: 'Could not load the profile' })
  }
  if (!profile) throw createError({ statusCode: 404, statusMessage: 'Member not found' })

  // Public data, so a short shared cache is fine
  setHeader(event, 'Cache-Control', 'public, max-age=30, s-maxage=60, stale-while-revalidate=120')
  return profile
})
