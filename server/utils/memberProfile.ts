// Public member profile and the owner-only Steam key archive.
// Pure mapping plus small queries over an injected client, so tests can run without Supabase.
// The tables are server-only (RLS on, no anon grants): these functions need the service-role client.

import { discordAvatarUrl, discordBannerUrl } from './discordAvatar.ts'
import { isSnowflake } from './memberSync.ts'
import { fetchAchievements, type Achievement } from './mahjongAchievements.ts'

// Minimal client shape: `from` and `schema` only. Tests pass a fake.
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- the supabase builder types are not worth mirroring
export type MemberDb = { from: (table: string) => any, schema(name: 'mahjong'): any }

const MAX_BIGINT = 9223372036854775807n

/** A snowflake that also fits the bigint column: a longer one would make Postgres fail with "out of range" (a 500). */
export function isMemberId(id: unknown): id is string {
  return isSnowflake(id) && BigInt(id) <= MAX_BIGINT
}

// Explicit column lists, never `*`. IDs come back as text: a bigint above 2^53 rounds in JS.
// No `steam_key` and no `metadata` here, on purpose.
export const USER_COLUMNS = 'discord_id:discord_id::text, username, global_name, server_nick, avatar, banner, guild_banner, created_at, joined_at, in_guild'
export const PROFILE_COLUMNS = 'xp, is_currently_boosting, premium_since, historical_boost_months, forest_coins, nitro_crystals, bond_status, intro'
export const PARTICIPANT_COLUMNS = 'account_id, nickname'
export const KEY_COLUMNS = 'game_name, steam_app_id, steam_key, sent_at, redeemed_at'

export const XP_PER_LEVEL = 20

export interface LevelProgress {
  level: number
  /** Total XP: the sum of the member's awards */
  xp: number
  /** XP earned inside the current level, 0..per_level-1 */
  into_level: number
  per_level: number
}

/** The one place the level rule lives: level = floor(xp / 20) + 1. Computed, never stored. */
export function levelFromXp(xp: number): LevelProgress {
  const total = Number.isFinite(xp) && xp > 0 ? Math.floor(xp) : 0
  return { level: Math.floor(total / XP_PER_LEVEL) + 1, xp: total, into_level: total % XP_PER_LEVEL, per_level: XP_PER_LEVEL }
}

export interface UserRow {
  discord_id: string
  username: string
  global_name: string | null
  server_nick: string | null
  avatar: string | null
  banner: string | null
  guild_banner: string | null
  created_at: string | null
  joined_at: string | null
  in_guild: boolean | null
}

export interface ProfileRow {
  xp?: number | string | null
  is_currently_boosting?: boolean | null
  premium_since?: string | null
  historical_boost_months?: number | string | null
  forest_coins?: number | string | null
  nitro_crystals?: number | string | null
  bond_status?: string | null
  intro?: string | null
}

export interface PublicProfile {
  discord_id: string
  username: string
  global_name: string | null
  server_nick: string | null
  avatar_url: string
  /** Server banner, else the user's own, else null. Hashes stay server-side */
  banner_url: string | null
  account_created_at: string | null
  joined_at: string | null
  in_guild: boolean
  boost: { is_boosting: boolean, since: string | null, historical_months: number }
  wallet: { forest_coins: number, nitro_crystals: number }
  level: LevelProgress
  /** Member-written texts, null when unset */
  bond_status: string | null
  intro: string | null
  /** Linked Mahjong Soul account (mahjong.participants), else null */
  mahjong: { account_id: number, nickname: string | null, achievements: Achievement[] } | null
  /** Cards owned (copies): only used to decide whether the Cards tab shows */
  cards_count: number
  /** A bound Minecraft account has stats: only used to decide whether the Minecraft tab shows */
  has_minecraft: boolean
  /** Linked Twitch / YouTube accounts the member chose to show (show_on_profile). Hidden ones never get here */
  links: PublicLink[]
  /** Channel cards of a creator, shown links only (toPublicChannel). Empty = no Channels tab */
  channels: PublicChannel[]
}

/** What the browser gets for a shown link: the display name and the channel URL. The account id appears only inside a YouTube URL. */
export interface PublicLink { provider: 'twitch' | 'youtube', name: string, url: string }

/** Channel URL of a link row. null for a provider we do not know. */
export function publicLinkUrl(provider: string, name: string, accountId: string): string | null {
  if (provider === 'twitch') return `https://twitch.tv/${encodeURIComponent(name)}`
  if (provider === 'youtube') return `https://www.youtube.com/channel/${encodeURIComponent(accountId)}`
  return null
}

/** Rows of member_linked_accounts (only show_on_profile = true ones are queried) -> what the page may see. Built field by field. */
export function toPublicLinks(rows: Record<string, unknown>[]): PublicLink[] {
  const out: PublicLink[] = []
  for (const r of rows) {
    if (r.show_on_profile !== true || typeof r.name !== 'string') continue // belt and braces: the query already filters
    const url = publicLinkUrl(String(r.provider), r.name, String(r.provider_account_id))
    if (url) out.push({ provider: r.provider as PublicLink['provider'], name: r.name, url })
  }
  return out
}

/** Mirrors app/types/channel.ts */
export interface PublicChannel {
  provider: PublicLink['provider']
  name: string
  login: string | null
  avatar_url: string | null
  url: string
  last_active_at: string | null
  /** The daily job's verdict (creatorActivity.ts), which owns the 30-day rule */
  inactive: boolean
  /** Twitch's offline image, description and Partner status, from the same cached channel */
  banner_url: string | null
  description: string | null
  partner: boolean
  /** Newest listed videos the daily job stored, Twitch only (at most 6) */
  videos: PublicVideo[]
}

/** Mirrors app/types/channel.ts */
export interface PublicVideo { url: string, title: string, thumbnail_url: string | null, duration_seconds: number, started_at: string }

const RECENT_VIDEOS = 6

/** Only https images from Twitch's own hosts: anything else in the column never reaches a browser */
function twitchImage(v: unknown): string | null {
  const url = str(v)
  if (!url || !URL.canParse(url)) return null
  const { protocol, hostname } = new URL(url)
  const ours = hostname === 'twitch.tv' || hostname.endsWith('.twitch.tv') || hostname.endsWith('.jtvnw.net')
  return protocol === 'https:' && ours ? url : null
}

/** A creator_videos row -> what the page may see, or null when its id cannot make a video URL. Built field by field. */
export function toPublicVideo(r: Record<string, unknown>): PublicVideo | null {
  const id = str(r.video_id)
  if (!id || !/^\d+$/.test(id)) return null
  return {
    url: `https://www.twitch.tv/videos/${id}`,
    title: str(r.title) ?? '',
    thumbnail_url: twitchImage(r.thumbnail_url),
    duration_seconds: num(r.duration_seconds),
    started_at: str(r.started_at) ?? ''
  }
}

/** Only asked for a link that has a card, so a hidden or switched-off one is never queried. A failed query keeps the card. */
async function videosOrEmpty(db: MemberDb, r: Record<string, unknown>): Promise<PublicVideo[]> {
  if (r.provider !== 'twitch') return []
  const { data, error } = await db.from('creator_videos')
    .select('video_id, title, thumbnail_url, duration_seconds, started_at')
    .eq('provider', 'twitch').eq('provider_account_id', r.provider_account_id).eq('listed', true)
    .order('started_at', { ascending: false }).limit(RECENT_VIDEOS)
  if (error) {
    console.error('[Member Profile] creator videos query failed:', error.message)
    return []
  }
  const rows: Record<string, unknown>[] = data ?? []
  return rows.map(toPublicVideo).filter(v => v !== null)
}

/** A non-empty string, else null: `channel` is jsonb, so nothing in it is taken on trust */
export const str = (v: unknown) => (typeof v === 'string' && v ? v : null)

/** Shown links only; 'off' always wins, else 'on' or an earned creator_since. */
const hasCard = (r: Record<string, unknown>, setting: unknown) =>
  r.show_on_profile === true && setting !== 'off' && (setting === 'on' || !!r.creator_since)

/** A link row + its creator_overrides setting -> a channel card, or null for no card. Built field by field. */
export function toPublicChannel(r: Record<string, unknown>, setting: unknown): PublicChannel | null {
  if (!hasCard(r, setting) || typeof r.name !== 'string') return null
  const checked = !!r.activity_checked_at
  const c = (checked ? r.channel : {}) as Record<string, unknown> | null
  if (!c) return null // checked, and the provider no longer lists the account
  const login = str(c.login)
  const url = publicLinkUrl(String(r.provider), login ?? r.name, String(r.provider_account_id))
  if (!url) return null
  return {
    provider: r.provider as PublicChannel['provider'],
    name: str(c.display_name) ?? r.name,
    login,
    avatar_url: str(c.avatar_url),
    url,
    last_active_at: checked ? str(r.last_active_at) : null,
    inactive: checked && r.is_active === false,
    banner_url: twitchImage(c.offline_image_url),
    description: str(c.description),
    partner: c.broadcaster_type === 'partner',
    videos: [] // filled by channelsOrEmpty
  }
}

const accountKey = (r: Record<string, unknown>) => `${r.provider} ${r.provider_account_id}`

type LinkRow = Record<string, unknown>

/** Each link row with its channel card (null = no card). If the overrides cannot be read there are no cards at all: an 'off' must never be bypassed. */
export async function withCards(db: MemberDb, rows: LinkRow[]): Promise<{ row: LinkRow, card: PublicChannel | null }[]> {
  if (!rows.length) return []
  const { data, error } = await db.from('creator_overrides')
    .select('provider, provider_account_id, setting')
    .in('provider_account_id', rows.map(r => r.provider_account_id))
  if (error) {
    console.error('[Member Profile] creator overrides query failed:', error.message)
    return []
  }
  const overrides: LinkRow[] = data ?? []
  const settings = new Map(overrides.map(o => [accountKey(o), o.setting]))
  return rows.map(row => ({ row, card: toPublicChannel(row, settings.get(accountKey(row))) }))
}

async function channelsOrEmpty(db: MemberDb, rows: LinkRow[]): Promise<PublicChannel[]> {
  const cards = await Promise.all((await withCards(db, rows)).map(async ({ row, card }) =>
    card && { ...card, videos: await videosOrEmpty(db, row) }))
  return cards.filter(c => c !== null)
}

type Linked = Pick<PublicProfile, 'links' | 'channels'>

/** What toPublicLinks and toPublicChannel read from a member_linked_accounts row */
export const LINK_COLUMNS = 'provider, name, show_on_profile, provider_account_id, creator_since, channel, activity_checked_at, last_active_at, is_active'

/** Decoration: a failed query shows no links or channels rather than taking the profile down. */
async function shownLinksOrEmpty(db: MemberDb, id: string): Promise<Linked> {
  const { data, error } = await db.from('member_linked_accounts')
    .select(LINK_COLUMNS)
    .eq('discord_id', id).eq('show_on_profile', true).order('provider')
  if (error) {
    console.error('[Member Profile] linked accounts query failed:', error.message)
    return { links: [], channels: [] }
  }
  return { links: toPublicLinks(data ?? []), channels: await channelsOrEmpty(db, data ?? []) }
}

export const num = (v: unknown): number => {
  const n = Number(v)
  return Number.isFinite(n) ? n : 0
}

/** user row + optional member_profiles row -> public profile. Built field by field: unknown columns never pass through. */
export function toPublicProfile(user: UserRow, profile: ProfileRow | null | undefined, guildId: string | undefined, mahjong: PublicProfile['mahjong'] = null, cardsCount = 0, linked: Linked = { links: [], channels: [] }): Omit<PublicProfile, 'has_minecraft'> {
  const p = profile ?? {}
  return {
    discord_id: user.discord_id,
    username: user.username,
    global_name: user.global_name ?? null,
    server_nick: user.server_nick ?? null,
    avatar_url: discordAvatarUrl(user.discord_id, user.avatar),
    banner_url: discordBannerUrl({ guildId, userId: user.discord_id, guildBanner: user.guild_banner, userBanner: user.banner }),
    account_created_at: user.created_at ?? null,
    joined_at: user.joined_at ?? null,
    in_guild: user.in_guild === true,
    boost: {
      is_boosting: p.is_currently_boosting === true,
      since: p.premium_since ?? null,
      historical_months: num(p.historical_boost_months)
    },
    wallet: {
      forest_coins: num(p.forest_coins),
      nitro_crystals: num(p.nitro_crystals)
    },
    level: levelFromXp(num(p.xp)),
    bond_status: p.bond_status ?? null,
    intro: p.intro ?? null,
    mahjong,
    cards_count: cardsCount,
    links: linked.links,
    channels: linked.channels
  }
}

export interface OwnKey {
  game_name: string
  steam_app_id: number | null
  steam_key: string
  sent_at: string | null
  redeemed_at: string | null
}

/** Whitelist: `created_at` and anything else the row carries stays behind. */
export function toOwnKey(row: Record<string, unknown>): OwnKey {
  return {
    game_name: row.game_name as string,
    steam_app_id: (row.steam_app_id as number | null) ?? null,
    steam_key: row.steam_key as string,
    sent_at: (row.sent_at as string | null) ?? null,
    redeemed_at: (row.redeemed_at as string | null) ?? null
  }
}

/** Achievements are decoration: a failed query must not take the whole profile down (the sanma route degrades the same way). */
async function achievementsOrEmpty(db: MemberDb, accountId: number): Promise<Achievement[]> {
  try {
    return await fetchAchievements(db, accountId)
  } catch (err) {
    console.error('[Member Profile] achievements query failed:', err instanceof Error ? err.message : 'error')
    return []
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- the ID is a string (bigint), the generated types say number
type ProfileDb = MemberDb & { rpc(fn: 'member_has_minecraft', args: { p_discord_id: any }): any }

/** Only shows or hides a tab: a failed call hides it rather than taking the profile down. */
async function hasMinecraft(db: ProfileDb, id: string): Promise<boolean> {
  const { data, error } = await db.rpc('member_has_minecraft', { p_discord_id: id })
  if (error) console.error('[Member Profile] minecraft query failed:', error.message)
  return !error && data === true
}

/** null = no such member. Left members are still returned (in_guild false). Throws on a database error. */
export async function fetchPublicProfile(db: ProfileDb, id: string, guildId: string | undefined): Promise<PublicProfile | null> {
  const [user, profile, participant, cards, linked, minecraft] = await Promise.all([
    db.from('discord_users').select(USER_COLUMNS).eq('discord_id', id).maybeSingle(),
    db.from('member_profiles').select(PROFILE_COLUMNS).eq('discord_id', id).maybeSingle(),
    db.schema('mahjong').from('participants').select(PARTICIPANT_COLUMNS).eq('discord_id', id).maybeSingle(),
    db.from('card_awards').select('id', { count: 'exact', head: true }).eq('discord_id', id),
    shownLinksOrEmpty(db, id),
    hasMinecraft(db, id)
  ])
  if (user.error) throw user.error
  if (profile.error) throw profile.error
  if (participant.error) throw participant.error
  if (!user.data) return null
  const accountId = participant.data?.account_id
  const mahjong = accountId == null
    ? null
    : { account_id: accountId as number, nickname: (participant.data.nickname as string | null) ?? null, achievements: await achievementsOrEmpty(db, accountId) }
  // The count only hides or shows a tab: a failed query hides it rather than taking the profile down
  const base = toPublicProfile(user.data, profile.data, guildId, mahjong, cards.error ? 0 : cards.count ?? 0, linked)
  return { ...base, has_minecraft: minecraft }
}

/** Only ever filters by the ID it is given: the route passes the session's ID and nothing from the request. */
export async function fetchOwnKeys(db: MemberDb, ownerId: string): Promise<OwnKey[]> {
  const { data, error } = await db.from('member_key_redemptions')
    .select(KEY_COLUMNS)
    .eq('discord_id', ownerId)
    .order('sent_at', { ascending: false })
  if (error) throw error
  return (data ?? []).map(toOwnKey)
}
