// Mahjong Soul account -> Discord member, for linking a player's name to their profile (WL35).
// Relative imports only (no Nuxt auto-imports) so `node --test` can load this file.
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '../../app/types/database.types.ts'

/**
 * Discord IDs (as text: snowflakes exceed JS number precision) of Mahjong Soul accounts.
 * Pass a service-role client: the browser roles get no grant for the Discord link.
 * An account that is unknown or not linked is missing from the map. A database error throws.
 */
export async function lookupDiscordIds(admin: SupabaseClient<Database>, accountIds: Iterable<number>): Promise<Map<number, string>> {
  const ids = Array.from(new Set(accountIds))
  if (ids.length === 0) return new Map()
  const { data, error } = await admin
    .schema('mahjong')
    .from('participants')
    .select('account_id, discord_id_str:discord_id::text')
    .in('account_id', ids)
  if (error) throw new Error(error.message)
  const out = new Map<number, string>()
  for (const p of data ?? []) if (p.discord_id_str) out.set(p.account_id, p.discord_id_str)
  return out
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
