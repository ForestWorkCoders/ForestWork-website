// POST /api/members/me/streamelements-claim : the signed-in member claims their old StreamElements coins, once. Owner only, no body.
// 200 {status: claimed | already_claimed, coins, balance}; 403 no linked Twitch account; 404 nothing to claim.
// A second call is 200 already_claimed and credits nothing (the database decides, in one transaction).
import { serverSupabaseServiceRole } from '#supabase/server'
import { isMemberId } from '../../../utils/memberProfile'
import { isSameOrigin } from '../../../utils/memberProfileEdit'
import { getSessionUser } from '../../../utils/session'
import { asClaimDb, claimHttpStatus, claimPoints } from '../../../utils/streamelementsClaim'

export default defineEventHandler(async (event) => {
  setHeader(event, 'Cache-Control', 'private, no-store')

  const user = getSessionUser(event)
  if (!user || !isMemberId(user.id)) throw createError({ statusCode: 401, statusMessage: 'Sign in required' })
  const origin = { secFetchSite: getHeader(event, 'sec-fetch-site'), origin: getHeader(event, 'origin'), host: getRequestHost(event) }
  if (!isSameOrigin(origin)) throw createError({ statusCode: 403, statusMessage: 'Cross-site request refused' })

  let result
  try {
    result = await claimPoints(asClaimDb(serverSupabaseServiceRole(event)), user.id)
  } catch (err) {
    console.error('[SE Claim] claim failed:', err instanceof Error ? err.message : 'error')
    throw createError({ statusCode: 500, statusMessage: 'Could not claim the old points' })
  }
  const code = claimHttpStatus(result.status)
  if (code === 200) return result
  throw createError({ statusCode: code, statusMessage: result.status === 'no_link' ? 'Link a Twitch account first' : 'No old points found', data: result })
})
