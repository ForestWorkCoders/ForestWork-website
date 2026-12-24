// Discord's CDN serves avatars at 1024 px unless asked otherwise; lists show them at 20-48 px.
// `size` must be a power of two from 16 to 4096. Other hosts, missing URLs and URLs that already have a query pass through.
export function discordAvatarSized(url: string | null | undefined, size = 64): string | undefined {
  if (!url) return undefined
  if (!url.startsWith('https://cdn.discordapp.com/') || url.includes('?')) return url
  return `${url}?size=${size}`
}
