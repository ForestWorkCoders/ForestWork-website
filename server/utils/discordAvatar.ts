// Discord avatars: the database stores only the hash (public.discord_users.avatar); the URL is built here.
// The SQL twin is public.discord_avatar_url(); keep the two rules identical.
// Pure functions, no imports, so tests can load this file directly.

const AVATAR_HASH = /^(a_)?[0-9a-f]{32}$/

/**
 * The hash as Discord sends it (`user.avatar`), or null when there is none or it has an unexpected shape.
 * The column has a CHECK on this shape: a malformed value must become null here, or one bad row fails a whole batch.
 */
export function toAvatarHash(raw: unknown): string | null {
  return typeof raw === 'string' && AVATAR_HASH.test(raw) ? raw : null
}

/**
 * CDN URL of a user's avatar. A hash gives the custom avatar (.gif when animated, `a_` prefix), null gives
 * Discord's default avatar. The ID stays a string or bigint: Discord IDs are above 2^53, a number would round.
 */
export function discordAvatarUrl(discordId: string | bigint, hash: string | null | undefined): string {
  if (!hash) return `https://cdn.discordapp.com/embed/avatars/${(BigInt(discordId) >> 22n) % 6n}.png`
  return `https://cdn.discordapp.com/avatars/${discordId}/${hash}.${hash.startsWith('a_') ? 'gif' : 'png'}`
}
