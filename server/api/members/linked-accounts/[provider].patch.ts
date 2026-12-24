// PATCH /api/members/linked-accounts/:provider  body {show_on_profile: boolean} : the signed-in member shows or hides one of their own accounts.
import { serverSupabaseServiceRole } from '#supabase/server'
import { isProvider, setShowOnProfile } from '../../../utils/linkedAccounts'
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
  const body = await readBody(event).catch(() => undefined)
  const show = body && typeof body === 'object' ? (body as Record<string, unknown>).show_on_profile : undefined
  if (typeof show !== 'boolean') throw createError({ statusCode: 400, statusMessage: 'show_on_profile must be true or false' })

  try {
    if (!await setShowOnProfile(serverSupabaseServiceRole(event), user.id, provider, show)) {
      throw createError({ statusCode: 404, statusMessage: 'Account not linked' })
    }
    return { provider, show_on_profile: show }
  } catch (err) {
    if (err instanceof Error && 'statusCode' in err) throw err
    console.error('[Linked Accounts] update failed:', err instanceof Error ? err.message : 'error')
    throw createError({ statusCode: 500, statusMessage: 'Could not update the account' })
  }
})
