import type { SupabaseClient } from '@supabase/supabase-js'
import { getSupabase } from '~~/server/utils/supabase'
import { lookupDiscordIds } from '~~/server/utils/mahjongDiscordLink'
import { discordAvatarUrl } from '~~/server/utils/discordAvatar'

export interface MahjongPlayerProfile {
  name: string
  avatar: string | null
  /** The member's Discord ID as text (snowflakes exceed JS number precision); null when the player is not linked. */
  discordId: string | null
}

export interface PlayerDictOptions {
  /** Service-role client for public.discord_users. Defaults to the shared server client. */
  admin?: SupabaseClient<any, any>
  /** Name shown as `<prefix>_<account id>` when nothing else is known. */
  fallbackPrefix?: string
}

/**
 * 跨 Schema 批量撈取玩家暱稱與 Discord 頭像
 * Name order: mahjong nickname, server nickname, Discord display name, Discord handle, fallback.
 */
export async function fetchPlayerDict(
  supabase: SupabaseClient<any, any>,
  accountIds: Set<number> | number[],
  { admin = getSupabase(), fallbackPrefix = 'Unknown' }: PlayerDictOptions = {}
): Promise<Map<number, MahjongPlayerProfile>> {
  const idsArray = Array.from(accountIds)
  if (idsArray.length === 0) return new Map()

  // 1. 撈取麻將參賽者基本資訊與文字化 Discord ID
  const { data: participants } = await supabase
    .schema('mahjong')
    .from('participants')
    .select('account_id, nickname, discord_id_str:discord_id::text')
    .in('account_id', idsArray)

  const discordIdsStr = participants?.map((p: any) => p.discord_id_str).filter(Boolean) as string[]

  // 2. 跨 Schema 撈取 Discord 頭像與用戶名
  const { data: profiles } = await admin
    .schema('public')
    .from('discord_users')
    .select('discord_id_str:discord_id::text, username, global_name, server_nick, avatar')
    .in('discord_id', discordIdsStr as unknown as number[])

  // 3. 組裝為高效查詢字典
  const playerDict = new Map<number, MahjongPlayerProfile>()
  participants?.forEach((p: any) => {
    const profile = profiles?.find((pr: any) => pr.discord_id_str === p.discord_id_str)
    playerDict.set(p.account_id, {
      name: p.nickname || profile?.server_nick || profile?.global_name || profile?.username || `${fallbackPrefix}_${p.account_id}`,
      // A member without a custom avatar gets Discord's default one; an unknown member has no avatar
      avatar: profile ? discordAvatarUrl(profile.discord_id_str, profile.avatar) : null,
      // Link only to a member who has a profile (a discord_users row); otherwise the name stays plain text
      discordId: profile ? p.discord_id_str : null
    })
  })

  return playerDict
}

/** Discord IDs (as text) of Mahjong Soul accounts; see lookupDiscordIds (throws on a database error). Defaults to the shared service-role client. */
export const fetchDiscordIds = (accountIds: Iterable<number>, admin: SupabaseClient<any, any> = getSupabase()) =>
  lookupDiscordIds(admin, accountIds)

/** Same, for a page that only decorates names with links: a failed lookup is logged and the names stay plain text. */
export async function fetchDiscordIdsOrEmpty(accountIds: Iterable<number>, admin?: SupabaseClient<any, any>): Promise<Map<number, string>> {
  try {
    return await fetchDiscordIds(accountIds, admin)
  } catch (err: any) {
    console.error('[discord ids]', err?.message)
    return new Map()
  }
}

/**
 * Rows of a stats RPC (each has `player_id`) with `discordId` added. Returns `any`: callers cast the result back to
 * the type the endpoint returned before (`as typeof data`). An endpoint that returns plain `any` instead makes
 * vue-tsc mis-infer an unrelated page (garticphone/[id].vue: its v-for index became string | number).
 */
export async function withDiscordIds(rows: any[] | null, admin?: SupabaseClient<any, any>): Promise<any> {
  const list = rows ?? []
  const ids = await fetchDiscordIdsOrEmpty(list.map(r => r.player_id), admin)
  return list.map(r => ({ ...r, discordId: ids.get(r.player_id) ?? null }))
}
