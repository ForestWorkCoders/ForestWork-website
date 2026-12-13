// Same shape as server/utils/mahjongAchievements.ts (the app does not import from server/).
export interface Achievement {
  title: string
  tournamentId: string
  tournamentTitle: string
  date: string
  iconUrl: string | null
}
