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

/**
 * Saves the links, one row per provider; show_on_profile is kept while the account stays the same. An account that already belongs to another member is
 * never taken over: it is skipped and returned in `taken`.
 */
export async function upsertLinks(db: MemberDb, discordId: string, links: Link[]): Promise<{ linked: Provider[], taken: Provider[] }> {
  const linked: Provider[] = []
  const taken: Provider[] = []
  for (const l of links) {
    // A conflict must never change discord_id: insert only if the account is new (DO NOTHING), refresh the name only
    // on a row that is already this member's, then read the owner back. Keyed on the account id; the name is display
    // text only and may change or be non-ASCII.
    const now = new Date().toISOString()
    const ins = await db.from(TABLE).upsert(
      { discord_id: discordId, provider: l.provider, provider_account_id: l.id, name: l.name, last_checked_at: now },
      { onConflict: 'provider,provider_account_id', ignoreDuplicates: true }
    )
    if (ins.error) throw new Error(ins.error.message)
    const upd = await db.from(TABLE).update({ name: l.name, last_checked_at: now })
      .eq('provider', l.provider).eq('provider_account_id', l.id).eq('discord_id', discordId)
    if (upd.error) throw new Error(upd.error.message)
    const owner = await db.from(TABLE).select('owner:discord_id::text').eq('provider', l.provider).eq('provider_account_id', l.id).maybeSingle()
    if (owner.error) throw new Error(owner.error.message)
    if (owner.data?.owner !== discordId) {
      taken.push(l.provider)
      continue
    }
    // Ownership confirmed. The member's account of this provider changed: the new row replaces the old one
    const stale = await db.from(TABLE).delete().eq('discord_id', discordId).eq('provider', l.provider).neq('provider_account_id', l.id)
    if (stale.error) throw new Error(stale.error.message)
    linked.push(l.provider)
  }
  return { linked, taken }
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
