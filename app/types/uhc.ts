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
  id: string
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
  /** Display names and the names played under, for the search */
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
  videos: { url: string, title: string }[]
  /** Raw Markdown: render it through a sanitizer */
  content_md: string | null
  /** Who drew the tournament's logo */
  logo_credit: string | null
  poll: UhcPoll | null
  /** By round, then placement (none last). The winners of a round are its teams with placement 1 */
  teams: UhcTeam[]
  awards: UhcAward[]
}

export interface UhcTeam {
  id: string
  round: number
  name: string | null
  colour: string | null
  placement: number | null
  disqualified: boolean
  players: UhcPlayer[]
}

export interface UhcPlayer {
  id: string
  name: string
  /** Current Minecraft name */
  minecraft_name: string | null
  /** The name used in this tournament */
  played_as: string | null
  survival_points: number | null
  kills: number | null
  /** null = ordinary player */
  role: 'captain' | 'spy' | null
}

export interface UhcAward {
  award: string
  player_id: string
  player_name: string
  amount: number | null
  detail: string | null
}
