// Mahjong Soul account -> Discord member, for linking a player's name to their profile (WL35).
// Relative imports only (no Nuxt auto-imports) so `node --test` can load this file.
import type { SupabaseClient } from '@supabase/supabase-js'

/**
 * Discord IDs (as text: snowflakes exceed JS number precision) of Mahjong Soul accounts.
 * Pass a service-role client: the browser roles get no grant for the Discord link.
 * An account that is unknown, not linked, or linked to a Discord ID with no discord_users row is missing from the map
 * (there is no profile to link to). A database error throws.
 */
export async function lookupDiscordIds(admin: SupabaseClient<any, any>, accountIds: Iterable<number>): Promise<Map<number, string>> {
  const ids = Array.from(new Set(accountIds))
  if (ids.length === 0) return new Map()
  const { data, error } = await admin
    .schema('mahjong')
    .from('participants')
    .select('account_id, discord_id_str:discord_id::text')
    .in('account_id', ids)
  if (error) throw new Error(error.message)
  const linked = ((data ?? []) as any[]).filter(p => p.discord_id_str)
  if (linked.length === 0) return new Map()
  const { data: users, error: usersError } = await admin
    .schema('public')
    .from('discord_users')
    .select('discord_id_str:discord_id::text')
    .in('discord_id', linked.map(p => p.discord_id_str))
  if (usersError) throw new Error(usersError.message)
  const known = new Set(((users ?? []) as any[]).map(u => u.discord_id_str))
  return new Map(linked.filter(p => known.has(p.discord_id_str)).map(p => [p.account_id, p.discord_id_str]))
}

export const MAHJONG_HOME = '/games/mahjongsoul'

/**
 * Where the retired sanma page's `?player=<account id>` goes: the member's profile (Mahjong tab) when the id names a
 * linked player (301, permanent); the Mahjong home page otherwise (302: the id may be linked later, so a browser must
 * not remember the answer). A failed lookup is the same 302.
 */
export async function sanmaRedirect(raw: string, lookup: (accountId: number) => Promise<Map<number, string>>): Promise<{ to: string, status: 301 | 302 }> {
  // Account ids are plain integers in a 32-bit column
  const accountId = /^\d{1,10}$/.test(raw) ? Number(raw) : null
  if (accountId === null || accountId > 2147483647) return { to: MAHJONG_HOME, status: 302 }
  try {
    const discordId = (await lookup(accountId)).get(accountId)
    return discordId ? { to: `/profiles/${encodeURIComponent(discordId)}?tab=mahjong`, status: 301 } : { to: MAHJONG_HOME, status: 302 }
  } catch {
    return { to: MAHJONG_HOME, status: 302 }
  }
}
