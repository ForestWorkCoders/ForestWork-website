// Mahjong achievements (WL5): one column list, one row mapping and one query, shared by the sanma stats route and the member profile.
// Pure over an injected client, so tests run without Supabase.

export interface Achievement {
  title: string
  tournamentId: string
  tournamentTitle: string
  date: string
  iconUrl: string | null
}

export const ACHIEVEMENT_COLUMNS = 'title, achieved_on, icon_url, tournament_id, tournament:tournaments(title)'

export interface AchievementRow {
  title: string
  achieved_on: string
  icon_url: string | null
  tournament_id: string
  tournament?: { title: string } | null
}

export function toAchievement(row: AchievementRow): Achievement {
  return {
    title: row.title,
    tournamentId: row.tournament_id,
    tournamentTitle: row.tournament?.title ?? '',
    date: row.achieved_on,
    iconUrl: row.icon_url
  }
}

/** Newest first. Throws on a database error: callers decide whether that is fatal. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- the supabase builder types are not worth mirroring
export async function fetchAchievements(db: { schema(name: 'mahjong'): any }, accountId: number): Promise<Achievement[]> {
  const { data, error } = await db.schema('mahjong').from('achievements')
    .select(ACHIEVEMENT_COLUMNS)
    .eq('account_id', accountId)
    .order('achieved_on', { ascending: false })
    .order('id', { ascending: false })
  if (error) throw error
  return (data ?? []).map(toAchievement)
}
