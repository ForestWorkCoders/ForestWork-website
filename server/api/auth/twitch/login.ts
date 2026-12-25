// server/api/auth/twitch/login.ts
// One-time, owner only: the bot account signs in here and authorizes moderator:read:chatters (#515).
import { randomBytes } from 'node:crypto'
import { requireOwner, TWITCH_STATE_COOKIE } from '../../../utils/twitchModerator'
import { TWITCH_SCOPE, twitchRedirectUri } from '../../../utils/twitchWatch'

export default defineEventHandler((event) => {
  requireOwner(event)
  const clientId = process.env.TWITCH_CLIENT_ID
  if (!clientId) throw createError({ statusCode: 500, statusMessage: 'OAuth configuration missing.' })

  const state = randomBytes(16).toString('hex')
  setCookie(event, TWITCH_STATE_COOKIE, state, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: 60 * 10,
    path: '/api/auth/twitch'
  })

  const url = new URL('https://id.twitch.tv/oauth2/authorize')
  url.searchParams.set('client_id', clientId)
  url.searchParams.set('redirect_uri', twitchRedirectUri())
  url.searchParams.set('response_type', 'code')
  url.searchParams.set('scope', TWITCH_SCOPE)
  url.searchParams.set('state', state)
  url.searchParams.set('force_verify', 'true') // always show the consent screen: the bot account may not be the one signed in to Twitch
  return sendRedirect(event, url.toString())
})
