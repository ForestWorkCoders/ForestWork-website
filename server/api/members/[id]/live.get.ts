// GET /api/members/:id/live : is the member's shown Twitch channel streaming now. Never carries an account id.
import { serverSupabaseServiceRole } from '#supabase/server'
import { isMemberId } from '../../../utils/memberProfile'
import { memberLiveStatus, NOT_LIVE, streamStatus } from '../../../utils/twitchLive'
import { createTwitchApi, type TwitchApi } from '../../../utils/twitchWatch'

let api: TwitchApi | undefined // one per server instance, so its app token is reused

async function askTwitch(accountId: string) {
  const { TWITCH_CLIENT_ID: clientId, TWITCH_CLIENT_SECRET: clientSecret } = process.env
  if (!clientId || !clientSecret) {
    console.error('[Twitch Live] TWITCH_CLIENT_ID / TWITCH_CLIENT_SECRET are not set')
    return NOT_LIVE
  }
  api ??= createTwitchApi({ clientId, clientSecret })
  return streamStatus(api, accountId)
}

// Failures come back as "not live" and are kept like any answer: no retry storm. swr off: never serve an expired one.
const cachedStream = defineCachedFunction(askTwitch, { name: 'twitch-live', maxAge: 60, swr: false, getKey: (accountId: string) => accountId })

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id')
  if (!isMemberId(id)) throw createError({ statusCode: 400, statusMessage: 'Invalid member id' })

  // The visibility check is not cached, so hiding a channel takes effect at once on the server
  const status = await memberLiveStatus(serverSupabaseServiceRole(event), id, cachedStream)
  setHeader(event, 'Cache-Control', 'public, max-age=0, s-maxage=60')
  return status
})
