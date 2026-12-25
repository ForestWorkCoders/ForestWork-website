// server/api/auth/twitch/callback.ts
// Stores the moderator's Twitch user id and nothing else: the access token is used once to read the id, then dropped (#515).
import { createClient } from '@supabase/supabase-js'
import { requireOwner, TWITCH_STATE_COOKIE } from '../../../utils/twitchModerator'
import { twitchRedirectUri } from '../../../utils/twitchWatch'

export default defineEventHandler(async (event) => {
  requireOwner(event)
  const query = getQuery(event)
  const saved = getCookie(event, TWITCH_STATE_COOKIE) || ''
  deleteCookie(event, TWITCH_STATE_COOKIE, { path: '/api/auth/twitch' })
  if (!saved || saved !== String(query.state || '')) {
    throw createError({ statusCode: 400, statusMessage: 'State mismatch: start again at /api/auth/twitch/login' })
  }
  const code = String(query.code || '').trim()
  if (!code) throw createError({ statusCode: 400, statusMessage: 'Twitch did not return a code (access denied?)' })

  const { TWITCH_CLIENT_ID: clientId, TWITCH_CLIENT_SECRET: clientSecret, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env
  if (!clientId || !clientSecret || !SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    throw createError({ statusCode: 500, statusMessage: 'Missing essential environment variables' })
  }

  const tokenRes = await fetch('https://id.twitch.tv/oauth2/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, code, grant_type: 'authorization_code', redirect_uri: twitchRedirectUri() }),
    signal: AbortSignal.timeout(8000)
  })
  if (!tokenRes.ok) throw createError({ statusCode: 502, statusMessage: `Twitch refused the code (HTTP ${tokenRes.status})` })
  const { access_token: accessToken } = await tokenRes.json() as { access_token?: string }
  if (!accessToken) throw createError({ statusCode: 502, statusMessage: 'Twitch returned no token' })

  const userRes = await fetch('https://api.twitch.tv/helix/users', {
    headers: { 'Authorization': `Bearer ${accessToken}`, 'Client-Id': clientId },
    signal: AbortSignal.timeout(8000)
  })
  const user = (await userRes.json().catch(() => null) as { data?: { id?: string, login?: string }[] } | null)?.data?.[0]
  if (!userRes.ok || !user?.id) throw createError({ statusCode: 502, statusMessage: 'Could not read the Twitch account' })

  const db = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
  const { error } = await db.from('twitch_moderator').upsert({ singleton: true, twitch_user_id: user.id, authorized_at: new Date().toISOString() }, { onConflict: 'singleton' })
  if (error) {
    console.error('[Twitch auth] saving the moderator failed:', error.message)
    throw createError({ statusCode: 500, statusMessage: 'Could not save the moderator' })
  }
  setResponseHeader(event, 'content-type', 'text/plain; charset=utf-8')
  return `Authorized: ${user.login ?? user.id}. The Twitch watch poll will use this moderator. You can close this tab.`
})
