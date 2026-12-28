// GET /api/members/:id/minecraft : the member's Minecraft accounts with their SMP stats per season.
// Public data, like the profile. No Discord ids in the response.
import { serverSupabaseServiceRole } from '#supabase/server'
import { isMemberId } from '../../../utils/memberProfile'
import { toMinecraftAccounts } from '../../../utils/minecraft'

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id')
  if (!isMemberId(id)) throw createError({ statusCode: 400, statusMessage: 'Invalid member id' })

  const db = serverSupabaseServiceRole(event)
  // The ID stays a string: real IDs are above 2^53 and a number would round. The types say number, PostgREST casts the text.
  const discordId = id as unknown as number
  const [user, accounts] = await Promise.all([
    db.from('discord_users').select('discord_id').eq('discord_id', discordId).maybeSingle(),
    db.rpc('member_minecraft', { p_discord_id: discordId })
  ])
  const error = user.error ?? accounts.error
  if (error) {
    console.error('[Member Minecraft] query failed:', error.message)
    throw createError({ statusCode: 500, statusMessage: 'Could not load the Minecraft stats' })
  }
  if (!user.data) throw createError({ statusCode: 404, statusMessage: 'Member not found' })

  setHeader(event, 'Cache-Control', 'public, max-age=30, s-maxage=60, stale-while-revalidate=120')
  return { accounts: toMinecraftAccounts(accounts.data) }
})
