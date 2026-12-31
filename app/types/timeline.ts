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
  /** `time` is only approximate, and longer than an exact one */
  rough?: boolean
  /** Link to the video at this moment, on the time or else on a play icon */
  href?: string
  icon: string
  text: string
  /** Shown before the text */
  people: Person[]
  /** Shown after the text */
  by?: Person
  highlight?: boolean
}
