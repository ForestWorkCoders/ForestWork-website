/** GET /api/uhc/tournaments and /api/uhc/tournaments/:id, as server/utils/uhc.ts sends them. */
export interface UhcSeries {
  id: string
  name: string
  description: string | null
}

export interface UhcImage {
  url: string
  alt: string
}

export interface UhcTournamentSummary {
  /** uuid */
  id: string
  /** Readable id, e.g. for logo/<code>.webp */
  code: string
  series_id: string
  season: number | null
  title: string
  theme: string | null
  /** yyyy-mm-dd */
  played_on: string | null
  /** true: only year and month are known, the day in played_on is a placeholder (01) */
  played_on_month_only: boolean
  mc_version: string | null
  terrain: string | null
  map_size: string | null
  /** As the report states it, e.g. "12(+?)" */
  player_count: string | null
  team_format: string | null
  /** The first one is the cover */
  images: UhcImage[]
}

export interface UhcTournamentListItem extends UhcTournamentSummary {
  /** Display names, shown member names and the names played under, for the search */
  player_names: string[]
}

/** Series in display order; tournaments by series, then season */
export interface UhcTournamentList {
  series: UhcSeries[]
  tournaments: UhcTournamentListItem[]
}

/** The mode vote held before a tournament */
export interface UhcPoll {
  /** yyyy-mm-dd */
  posted_on: string | null
  question: string
  intro: string | null
  max_choices: number | null
  options: { label: string, text: string | null, votes: number, won: boolean }[]
}

export interface UhcTournament extends UhcTournamentSummary {
  series: UhcSeries
  rules: { name: string, note: string }[]
  /** http(s) links only */
  videos: UhcVideo[]
  /** Public URL */
  banner: string | null
  /** true: banner is an equirectangular 360 photo (2:1) */
  banner_360: boolean
  /** Public URL */
  mvp_image: string | null
  /** Raw Markdown: render it through a sanitizer */
  content_md: string | null
  /** Who drew the tournament's logo */
  logo_credit: string | null
  /** Minecraft world seed. Digits as text: 64-bit, never a number */
  map_seed: string | null
  poll: UhcPoll | null
  /** By round, then placement (none last). The winners of a round are its teams with placement 1 */
  teams: UhcTeam[]
  awards: UhcAward[]
  /** By round, then position */
  events: UhcEvent[]
}

export interface UhcVideo {
  url: string
  title: string
  kind: 'intro' | 'stream' | 'archive' | 'montage'
  /** true: YouTube allows embedding */
  embed: boolean
}

export interface UhcPerson {
  player_uuid: string
  /** Member's server nickname or global name, else the stored display name */
  name: string
  /** Current Minecraft name */
  minecraft_name: string | null
  /** Discord ID of a member, for /profiles/<id>; null = not a member */
  profile_id: string | null
}

export interface UhcTeam {
  id: string
  round: number
  name: string | null
  colour: string | null
  placement: number | null
  disqualified: boolean
  /** The team's own survival points; null = the sum of its players' */
  survival_points: number | null
  players: UhcPlayer[]
}

export interface UhcPlayer extends UhcPerson {
  /** The name used in this tournament */
  played_as: string | null
  survival_points: number | null
  kills: number | null
  /** null = ordinary player */
  role: 'captain' | 'spy' | null
}

export interface UhcAward extends UhcPerson {
  award: string
  amount: number | null
  detail: string | null
}

export interface UhcEvent {
  round: number
  position: number
  type: 'death' | 'border_start' | 'mobs_cleared' | 'glowing' | 'connection_lost'
  /** Match clock in seconds; null = unknown */
  clock_s: number | null
  /** true: clock_s is only a rough time */
  clock_approx: boolean
  /** Set exactly for a death */
  victim: UhcPerson | null
  killer: UhcPerson | null
  cause: string | null
  video_url: string | null
  /** Seconds into video_url */
  video_s: number | null
}
