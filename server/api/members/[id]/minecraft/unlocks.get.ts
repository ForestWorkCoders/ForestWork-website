// GET /api/members/:id/minecraft/unlocks?uuid=&season= : what one of the member's accounts earned in a season.
// Public data, like the profile. No Discord ids in the response.
import { serverSupabaseServiceRole } from '#supabase/server'
import { isMemberId } from '../../../../utils/memberProfile'
import { isUuid, toSeasonNumber, toUnlocks } from '../../../../utils/minecraft'

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id')
  const { uuid, season: rawSeason } = getQuery(event)
  const season = toSeasonNumber(rawSeason)
  if (!isMemberId(id) || !isUuid(uuid) || !season) throw createError({ statusCode: 400, statusMessage: 'Invalid member id, account or season' })

  // The ID stays a string, as in minecraft.get.ts
  const { data, error } = await serverSupabaseServiceRole(event)
    .rpc('member_smp_unlocks', { p_discord_id: id as unknown as number, p_uuid: uuid, p_season: season })
  if (error) {
    console.error('[Member Minecraft] unlocks query failed:', error.message)
    throw createError({ statusCode: 500, statusMessage: 'Could not load the advancements' })
  }
  if (data === null) throw createError({ statusCode: 404, statusMessage: 'Account not found' })

  setHeader(event, 'Cache-Control', 'public, max-age=30, s-maxage=60, stale-while-revalidate=120')
  return { unlocks: toUnlocks(data) }
})
