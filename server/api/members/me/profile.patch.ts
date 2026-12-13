// PATCH /api/members/me/profile : the signed-in member edits their own bond_status and intro. Owner only.
import { serverSupabaseServiceRole } from '#supabase/server'
import { patchOwnProfile } from '../../../utils/memberProfileEdit'
import { getSessionUser } from '../../../utils/session'

export default defineEventHandler(async (event) => {
  setHeader(event, 'Cache-Control', 'private, no-store')

  try {
    return await patchOwnProfile({
      userId: getSessionUser(event)?.id,
      secFetchSite: getHeader(event, 'sec-fetch-site'),
      origin: getHeader(event, 'origin'),
      host: getRequestHost(event),
      body: await readBody(event).catch(() => undefined)
    }, serverSupabaseServiceRole(event))
  } catch (err) {
    if (err instanceof Error && 'statusCode' in err) throw createError({ statusCode: Number(err.statusCode), statusMessage: err.message })
    // Message only: the texts must never reach the logs
    console.error('[Member Profile] save failed:', err instanceof Error ? err.message : 'error')
    throw createError({ statusCode: 500, statusMessage: 'Could not save the profile' })
  }
})
