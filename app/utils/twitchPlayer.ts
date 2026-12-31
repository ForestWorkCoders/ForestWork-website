// Playing Twitch in the page: a past stream, or a live channel.

// The video id of a URL exactly shaped https://www.twitch.tv/videos/<digits>; anything else is not played.
export function twitchVideoId(url: string): string | null {
  return /^https:\/\/www\.twitch\.tv\/videos\/(\d+)$/.exec(url)?.[1] ?? null
}

// The login, else the last path segment of the channel URL; null when neither can be a Twitch channel name.
export function twitchChannelName(channel: { login: string | null, url: string }): string | null {
  const name = channel.login ?? channel.url.split('/').pop() ?? ''
  return /^\w{1,25}$/.test(name) ? name : null
}

export type TwitchSource = { video: string } | { channel: string }

// Twitch refuses to play unless `parent` names the host of the embedding page.
export function twitchPlayerSrc(source: TwitchSource, host: string): string {
  const what: Record<string, string> = 'video' in source ? { video: `v${source.video}` } : { channel: source.channel }
  const query = new URLSearchParams({ ...what, parent: host, autoplay: 'true' })
  return `https://player.twitch.tv/?${query}`
}
