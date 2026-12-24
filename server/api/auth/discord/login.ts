// server/api/auth/discord/login.get.ts
import { randomBytes } from 'node:crypto'
import { formatOAuthState } from '../../../utils/linkedAccounts'
import { OAUTH_STATE_COOKIE, sanitizeRedirect } from '../../../utils/session'

export default defineEventHandler((event) => {
  const clientId = process.env.DISCORD_APPLICATION_ID
  const redirectUri = process.env.DISCORD_REDIRECT_URI

  if (!clientId || !redirectUri) {
    throw createError({ statusCode: 500, statusMessage: 'OAuth configuration missing.' })
  }

  // Where to go after login: ?redirect= (every login link passes it), else /
  const returnTo = sanitizeRedirect(getQuery(event).redirect)

  const authUrl = new URL('https://discord.com/oauth2/authorize')
  authUrl.searchParams.set('client_id', clientId)
  authUrl.searchParams.set('redirect_uri', redirectUri)
  authUrl.searchParams.set('response_type', 'code')
  // ?link=1 is the separate "link accounts" sign-in that also reads Twitch / YouTube; ?refresh=1 skips the consent screen
  const query = getQuery(event)
  const link = query.link === '1'
  authUrl.searchParams.set('scope', link ? 'identify connections' : 'identify')
  if (link && query.refresh === '1') authUrl.searchParams.set('prompt', 'none')

  // Random state, kept with the return path (and the link mode) in a short-lived cookie; the callback must see the same value
  const state = randomBytes(16).toString('hex')
  setCookie(event, OAUTH_STATE_COOKIE, formatOAuthState(state, returnTo, link), {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: 60 * 10,
    path: '/api/auth/discord'
  })
  authUrl.searchParams.set('state', state)

  return sendRedirect(event, authUrl.toString())
})
