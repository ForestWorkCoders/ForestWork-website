// Playing a past Twitch stream in the page.

// The video id of a URL exactly shaped https://www.twitch.tv/videos/<digits>; anything else is not played.
export function twitchVideoId(url: string): string | null {
  return /^https:\/\/www\.twitch\.tv\/videos\/(\d+)$/.exec(url)?.[1] ?? null
}

// Twitch refuses to play unless `parent` names the host of the embedding page.
export function twitchPlayerSrc(videoId: string, host: string): string {
  const query = new URLSearchParams({ video: `v${videoId}`, parent: host, autoplay: 'true' })
  return `https://player.twitch.tv/?${query}`
}
