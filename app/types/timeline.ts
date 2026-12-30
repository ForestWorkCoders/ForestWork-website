// Shapes of <TournamentPerson> and <TournamentTimeline>.

export interface Person {
  name: string
  /** The name is a link when set */
  to?: string | null
  avatar: string
  /** Shown when `avatar` fails to load */
  fallback?: string
}

export interface TimelineItem {
  time?: string
  /** The time links to the video at this moment */
  href?: string
  icon: string
  text: string
  /** Shown before the text */
  people: Person[]
  /** Shown after the text */
  by?: Person
  highlight?: boolean
}
