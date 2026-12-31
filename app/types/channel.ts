/** One card of the profile's Channels tab, as server/utils/memberProfile.ts sends it. */
export interface Channel {
  provider: 'twitch' | 'youtube'
  name: string
  login: string | null
  avatar_url: string | null
  url: string
  last_active_at: string | null
  inactive: boolean
  banner_url: string | null
  description: string | null
  partner: boolean
  videos: ChannelVideo[]
}

/** GET /api/members/:id/live, as server/utils/twitchLive.ts sends it. */
export interface LiveStatus {
  live: boolean
  title: string | null
  started_at: string | null
}

export interface ChannelVideo {
  url: string
  title: string
  thumbnail_url: string | null
  duration_seconds: number
  started_at: string
}
