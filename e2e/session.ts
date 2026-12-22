// Test sign-in for write specs: mints the same signed `fw_session` cookie the Discord callback would, with the app's own
// sealSessionData (server/utils/session.ts), and the session secret of the server that `pnpm e2e:local` started.
// The server reads it back with getSessionUser. No Discord involved.
import type { BrowserContext } from '@playwright/test'
import { ACTIVITY_TICKET_TTL, SESSION_COOKIE_NAME, WEB_SESSION_TTL, sealSessionData, type UserSession } from '../server/utils/session'
import { assertWriteAllowed } from './writeGuard'

/** Seeded members (supabase/seed/10_members.sql). Ids are the invented 9000000000000000NN range. */
export const MEMBERS = {
  ember: { id: '900000000000000001', username: 'ember_fox', global_name: 'Ember Fox', avatar: null },
  moss: { id: '900000000000000002', username: 'moss_knight', global_name: 'Moss Knight', avatar: null },
  pine: { id: '900000000000000003', username: 'pine_scout', global_name: 'Pine Scout', avatar: null },
  fern: { id: '900000000000000004', username: 'fern_walker', global_name: 'Fern Walker', avatar: null },
  /** Not in the seed and not a guild member for the Discord stub (scripts/e2e-discord-stub.mjs). */
  stranger: { id: '900000000000000099', username: 'not_in_guild', global_name: null, avatar: null },
} as const satisfies Record<string, UserSession>

/** The signed token. `ttl` in seconds: negative gives an already expired one. Throws unless the secret is the local server's. */
export function mintToken(user: UserSession, ttl = WEB_SESSION_TTL, baseURL?: string): string {
  assertWriteAllowed(baseURL)
  process.env.SESSION_SECRET = process.env.E2E_SESSION_SECRET // what getSecretKey() reads
  return sealSessionData(user, ttl)
}

/** Activity ticket: same signing, the lifetime the Activity gets. */
export const mintTicket = (user: UserSession, baseURL?: string) => mintToken(user, ACTIVITY_TICKET_TTL, baseURL)

/** Signs the browser context in as `user`. Pages and `context.request` both send the cookie. */
export async function signInAs(context: BrowserContext, baseURL: string | undefined, user: UserSession) {
  await context.addCookies([{ name: SESSION_COOKIE_NAME, value: mintToken(user, WEB_SESSION_TTL, baseURL), url: baseURL!, httpOnly: true, sameSite: 'Lax' }])
}
