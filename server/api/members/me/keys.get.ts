// GET /api/members/me/keys : the signed-in member's own Steam key archive. Owner only.
import { serverSupabaseServiceRole } from '#supabase/server'
import { fetchOwnKeys, isMemberId } from '../../../utils/memberProfile'
import { getSessionUser } from '../../../utils/session'

export default defineEventHandler(async (event) => {
  // Set first: this holds secrets, and error responses must not be cached either
  setHeader(event, 'Cache-Control', 'private, no-store')

  // The ID comes from the signed session only, never from the URL or query
  const user = getSessionUser(event)
  if (!user || !isMemberId(user.id)) throw createError({ statusCode: 401, statusMessage: 'Sign in required' })

  try {
    return await fetchOwnKeys(serverSupabaseServiceRole(event), user.id)
  } catch (err) {
    console.error('[Member Keys] query failed:', err instanceof Error ? err.message : 'error')
    throw createError({ statusCode: 500, statusMessage: 'Could not load the keys' })
  }
})
