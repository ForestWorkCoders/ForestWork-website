// Discord avatars and banners: the database stores only the hash (public.discord_users.avatar / banner /
// guild_banner); the URL is built here. The SQL twin for avatars is public.discord_avatar_url(); keep the two identical.
// Pure functions, no imports, so tests can load this file directly.

const IMAGE_HASH = /^(a_)?[0-9a-f]{32}$/

/**
 * An image hash as Discord sends it (avatar or banner), or null when there is none or it has an unexpected shape.
 * The columns have a CHECK on this shape: a malformed value must become null here, or one bad row fails a whole batch.
 */
export function toImageHash(raw: unknown): string | null {
  return typeof raw === 'string' && IMAGE_HASH.test(raw) ? raw : null
}

export const toAvatarHash = toImageHash

/**
 * CDN URL of a user's avatar. A hash gives the custom avatar (.gif when animated, `a_` prefix), null gives
 * Discord's default avatar. The ID stays a string or bigint: Discord IDs are above 2^53, a number would round.
 */
export function discordAvatarUrl(discordId: string | bigint, hash: string | null | undefined): string {
  if (!hash) return `https://cdn.discordapp.com/embed/avatars/${(BigInt(discordId) >> 22n) % 6n}.png`
  return `https://cdn.discordapp.com/avatars/${discordId}/${hash}.${hash.startsWith('a_') ? 'gif' : 'png'}`
}

const isNonEmpty = (v: string | null | undefined): v is string => typeof v === 'string' && v !== ''

/**
 * CDN URL of a member's banner: the server banner when there is one (and a guild ID to build it from), else the
 * user's own banner, else null. `a_` hashes are gifs. IDs stay strings (above 2^53).
 */
export function discordBannerUrl(
  { guildId, userId, guildBanner, userBanner }: { guildId?: string | null, userId: string, guildBanner?: string | null, userBanner?: string | null }
): string | null {
  const ext = (hash: string) => (hash.startsWith('a_') ? 'gif' : 'png')
  if (isNonEmpty(guildBanner) && isNonEmpty(guildId)) {
    return `https://cdn.discordapp.com/guilds/${guildId}/users/${userId}/banners/${guildBanner}.${ext(guildBanner)}?size=1024`
  }
  if (isNonEmpty(userBanner)) return `https://cdn.discordapp.com/banners/${userId}/${userBanner}.${ext(userBanner)}?size=1024`
  return null
}
