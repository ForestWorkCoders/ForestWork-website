// GET /api/members/linked-accounts : the signed-in member's own linked Twitch / YouTube accounts. Owner only.
import { serverSupabaseServiceRole } from '#supabase/server'
import { listLinks } from '../../../utils/linkedAccounts'
import { isMemberId } from '../../../utils/memberProfile'
import { getSessionUser } from '../../../utils/session'

export default defineEventHandler(async (event) => {
  setHeader(event, 'Cache-Control', 'private, no-store')

  // The ID comes from the signed session only, never from the URL or query
  const user = getSessionUser(event)
  if (!user || !isMemberId(user.id)) throw createError({ statusCode: 401, statusMessage: 'Sign in required' })

  try {
    return await listLinks(serverSupabaseServiceRole(event), user.id)
  } catch (err) {
    console.error('[Linked Accounts] list failed:', err instanceof Error ? err.message : 'error')
    throw createError({ statusCode: 500, statusMessage: 'Could not load the linked accounts' })
  }
})
