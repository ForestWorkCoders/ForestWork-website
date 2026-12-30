// One video of the tournament VODs tab (<TournamentVods>).
export interface TournamentVideo {
  url: string
  title: string
  /** intro, stream, archive or montage; anything else counts as archive */
  kind?: string
  /** true: intro and montage videos from YouTube play in the page */
  embed?: boolean
}
