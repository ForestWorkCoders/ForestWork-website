// DELETE /api/members/linked-accounts/:provider : the signed-in member unlinks one of their own accounts.
import { serverSupabaseServiceRole } from '#supabase/server'
import { deleteLink, isProvider } from '../../../utils/linkedAccounts'
import { isMemberId } from '../../../utils/memberProfile'
import { isSameOrigin } from '../../../utils/memberProfileEdit'
import { getSessionUser } from '../../../utils/session'

export default defineEventHandler(async (event) => {
  setHeader(event, 'Cache-Control', 'private, no-store')

  const user = getSessionUser(event)
  if (!user || !isMemberId(user.id)) throw createError({ statusCode: 401, statusMessage: 'Sign in required' })
  const origin = { secFetchSite: getHeader(event, 'sec-fetch-site'), origin: getHeader(event, 'origin'), host: getRequestHost(event) }
  if (!isSameOrigin(origin)) throw createError({ statusCode: 403, statusMessage: 'Cross-site request refused' })
  const provider = getRouterParam(event, 'provider')
  if (!isProvider(provider)) throw createError({ statusCode: 400, statusMessage: 'Unknown provider' })

  try {
    return { removed: await deleteLink(serverSupabaseServiceRole(event), user.id, provider) }
  } catch (err) {
    console.error('[Linked Accounts] unlink failed:', err instanceof Error ? err.message : 'error')
    throw createError({ statusCode: 500, statusMessage: 'Could not unlink the account' })
  }
})
