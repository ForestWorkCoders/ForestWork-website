// GET /api/members/me/streamelements-claim : can the signed-in member claim old StreamElements coins, and how many? Owner only.
// Always 200 for a signed-in member: {status: claimable | already_claimed | no_link | no_match | conflict, coins, balance}. Nothing is written.
import { serverSupabaseServiceRole } from '#supabase/server'
import { isMemberId } from '../../../utils/memberProfile'
import { getSessionUser } from '../../../utils/session'
import { asClaimDb, getClaimStatus } from '../../../utils/streamelementsClaim'

export default defineEventHandler(async (event) => {
  setHeader(event, 'Cache-Control', 'private, no-store')

  // The ID comes from the signed session only, never from the URL or query
  const user = getSessionUser(event)
  if (!user || !isMemberId(user.id)) throw createError({ statusCode: 401, statusMessage: 'Sign in required' })

  try {
    return await getClaimStatus(asClaimDb(serverSupabaseServiceRole(event)), user.id)
  } catch (err) {
    console.error('[SE Claim] status failed:', err instanceof Error ? err.message : 'error')
    throw createError({ statusCode: 500, statusMessage: 'Could not check the old points' })
  }
})
