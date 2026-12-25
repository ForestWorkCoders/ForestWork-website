// Twitch / YouTube accounts a member links through the Discord `connections` scope (#498, WL39b).
// Pure parsing plus small queries over an injected service-role client, so tests run without Supabase.
// The table is server-only (RLS on, no anon grants). The Discord access token is never stored.
import type { MemberDb } from './memberProfile.ts'

export const PROVIDERS = ['twitch', 'youtube'] as const
export type Provider = typeof PROVIDERS[number]
export const isProvider = (v: unknown): v is Provider => PROVIDERS.includes(v as Provider)

export interface Link { provider: Provider, id: string, name: string }
/** The only fields a client ever sees. */
export interface OwnLink { provider: Provider, name: string, show_on_profile: boolean, linked_at: string }

const text = (v: unknown): v is string => typeof v === 'string' && v.trim() !== ''

/**
 * Verified, non-revoked Twitch / YouTube entries of a Discord connections response, one per provider (first wins).
 * Hidden ones (visibility 0) count: the member asked to link. Anything that is not the expected shape is ignored.
 */
export function pickLinkable(connections: unknown): Link[] {
  if (!Array.isArray(connections)) return []
  const found = new Map<Provider, Link>()
  for (const c of connections) {
    if (!c || typeof c !== 'object') continue
    const { type, id, name, verified, revoked } = c as Record<string, unknown>
    if (!isProvider(type) || found.has(type) || verified !== true || revoked === true || !text(id) || !text(name)) continue
    found.set(type, { provider: type, id: id.trim(), name: name.trim() })
  }
  return [...found.values()]
}

// --- OAuth state cookie: `state.returnTo(base64url)[.link]`; the third field is new and optional ---

/** returnTo is the decoded value as saved by login.ts; the callback still runs it through sanitizeRedirect. */
export interface OAuthState { state: string, returnTo: string, link: boolean }

export function parseOAuthState(cookie: string): OAuthState {
  const [state = '', ret = '', mode = ''] = cookie.split('.')
  return { state, returnTo: Buffer.from(ret, 'base64url').toString('utf-8'), link: mode === 'link' }
}

export const formatOAuthState = (state: string, returnTo: string, link: boolean) =>
  `${state}.${Buffer.from(returnTo).toString('base64url')}${link ? '.link' : ''}`

/** `path` with one query flag set, for the page to read after the callback. */
export function withFlag(path: string, key: string, value: string): string {
  const url = new URL(path, 'http://local.invalid')
  url.searchParams.set(key, value)
  return url.pathname + url.search + url.hash
}

// --- queries ---

const COLUMNS = 'provider, name, show_on_profile, linked_at'
const TABLE = 'member_linked_accounts'

export async function listLinks(db: MemberDb, discordId: string): Promise<OwnLink[]> {
  const { data, error } = await db.from(TABLE).select(COLUMNS).eq('discord_id', discordId).order('provider')
  if (error) throw new Error(error.message)
  return data ?? []
}

const UNIQUE_VIOLATION = '23505'
const FK_VIOLATION = '23503'

/**
 * Saves the links, one row per (member, provider). show_on_profile is kept while the account stays the same and reset
 * when the member's account of that provider changes. An account that already belongs to another member is never taken
 * over: it is skipped and returned in `taken`.
 *
 * Every write is one statement that the database's two unique constraints guard: (provider, provider_account_id) keeps
 * an account with one member, (discord_id, provider) keeps one account per provider per member. So there is no
 * check-then-write window: if member B gets the account first, A's write fails with 23505 and A's old row is untouched.
 */
export async function upsertLinks(db: MemberDb, discordId: string, links: Link[]): Promise<Record<Outcome, Provider[]>> {
  const out: Record<Outcome, Provider[]> = { linked: [], taken: [], noprofile: [] }
  for (const l of links) out[await saveLink(db, discordId, l)].push(l.provider)
  return out
}

/** linked = saved, taken = the account belongs to another member, noprofile = the member has no member_profiles row yet (FK). */
type Outcome = 'linked' | 'taken' | 'noprofile'

/** Everything that describes one provider account (creatorActivity.ts): a new account must not inherit it. */
const UNCHECKED = { is_active: null, last_active_at: null, creator_override: 'auto', creator_since: null, live_days: [], channel: null, activity_checked_at: null }

async function saveLink(db: MemberDb, discordId: string, l: Link): Promise<Outcome> {
  const now = new Date().toISOString()
  const where = (q: any) => q.eq('discord_id', discordId).eq('provider', l.provider) // eslint-disable-line @typescript-eslint/no-explicit-any
  // 1. The same account again: refresh the name (display text only, it may change or be non-ASCII); the id is the key
  const same = await where(db.from(TABLE).update({ name: l.name, last_checked_at: now })).eq('provider_account_id', l.id).select('id')
  if (same.error) throw new Error(same.error.message)
  if (same.data.length) return 'linked'
  // 2. The member's account of this provider changed: the row moves to the new one, hidden until they opt in again
  const moved = await where(db.from(TABLE).update({ provider_account_id: l.id, name: l.name, show_on_profile: false, last_checked_at: now, ...UNCHECKED })).select('id')
  if (moved.error) return failed(moved.error)
  if (moved.data.length) return 'linked'
  // 3. First link of this provider
  const ins = await db.from(TABLE).insert({ discord_id: discordId, provider: l.provider, provider_account_id: l.id, name: l.name, last_checked_at: now })
  return ins.error ? failed(ins.error) : 'linked'
}

/** A unique violation means another member holds the account, a foreign-key violation a member without a profile row; anything else is a real error. */
function failed(error: { code?: string, message: string }): 'taken' | 'noprofile' {
  if (error.code === UNIQUE_VIOLATION) return 'taken'
  if (error.code === FK_VIOLATION) return 'noprofile'
  throw new Error(error.message)
}

/** True when a row was removed. */
export async function deleteLink(db: MemberDb, discordId: string, provider: Provider): Promise<boolean> {
  const { data, error } = await db.from(TABLE).delete().eq('discord_id', discordId).eq('provider', provider).select('id')
  if (error) throw new Error(error.message)
  return data.length > 0
}

/** True when a row was updated. */
export async function setShowOnProfile(db: MemberDb, discordId: string, provider: Provider, show: boolean): Promise<boolean> {
  const { data, error } = await db.from(TABLE).update({ show_on_profile: show }).eq('discord_id', discordId).eq('provider', provider).select('id')
  if (error) throw new Error(error.message)
  return data.length > 0
}
