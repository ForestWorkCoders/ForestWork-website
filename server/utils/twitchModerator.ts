// One-time authorization of the moderator account (#515). Only the Twitch user id is kept; the user token is dropped at once.
import { createError, getCookie } from 'h3'
import type { H3Event } from 'h3'
import { SESSION_COOKIE_NAME, unsealSessionData } from './session'

export const TWITCH_STATE_COOKIE = 'fw_twitch_state'

/** Site owner only (the same DISCORD_OWNER_ID check as the giveaway wheel). 401 = not signed in, 403 = not the owner. */
export function requireOwner(event: H3Event): void {
  const session = unsealSessionData(getCookie(event, SESSION_COOKIE_NAME))
  if (!session) throw createError({ statusCode: 401, statusMessage: 'Sign in with Discord first' })
  const ownerId = process.env.DISCORD_OWNER_ID?.trim()
  if (!ownerId || String(session.id) !== ownerId) throw createError({ statusCode: 403, statusMessage: 'Owner only' })
}
