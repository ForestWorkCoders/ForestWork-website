// How the UHC pages write what /api/uhc sends.
import type { UhcTeam, UhcTournamentSummary } from '../types/uhc.ts'

const SERIES: Record<string, { prefix: string, organiser: string }> = {
  muhc: { prefix: 'MUHC', organiser: '鷹の紫科技 · 特殊UHC' },
  linjian: { prefix: '林間UHC', organiser: '林間小鎮 ForestWork' },
  xingta: { prefix: '星塔盃UHC', organiser: 'EA團、GMC' }
}

export const uhcOrganiser = (seriesId: string) => SERIES[seriesId]?.organiser ?? ''

type Named = Pick<UhcTournamentSummary, 'series_id' | 'title' | 'theme'>

/** The mode as the titles write it, without the "Ultra Hardcore" every stored theme carries */
const uhcTheme = (theme: string | null) => (theme ?? '')
  .replace(/[()（）]/g, '')
  .replace(/\s*ultra hardcore/i, '')
  .replace(/^Modificated Poll/, 'Modificated · Poll')
  .trim()

export function uhcName(t: Named) {
  const prefix = SERIES[t.series_id]?.prefix ?? ''
  if (t.series_id === 'xingta') return prefix
  const short = t.title.replace(/\s*超[极極]限生存[竞競][赛賽]/, '').replace(/^林間UHC\s*/, '')
  const theme = uhcTheme(t.theme)
  return `${prefix} ${short}${theme ? ` · ${theme}` : ''}`
}

export const uhcInitials = (t: Named) => (uhcTheme(t.theme) || t.title).slice(0, 2).toUpperCase()

/** Series in their order, each one's latest season first. `tournaments` come oldest first, as /api/uhc sends them */
export const uhcNewestFirst = <T extends Pick<UhcTournamentSummary, 'series_id'>>(series: { id: string }[], tournaments: T[]) =>
  series.flatMap(s => tournaments.filter(t => t.series_id === s.id).reverse())

/** yyyy-mm-dd, or yyyy-mm when the day is a placeholder */
export const uhcDate = (t: Pick<UhcTournamentSummary, 'played_on' | 'played_on_month_only'>) =>
  (t.played_on_month_only ? t.played_on?.slice(0, 7) : t.played_on) ?? ''

/** A webp in the public bucket `minecraft-uhc`: logo/<tournament code> or awards/award-<award> */
export const uhcLogoUrl = (supabaseUrl: string, path: string) =>
  `${supabaseUrl.replace(/\/+$/, '')}/storage/v1/object/public/minecraft-uhc/${path}.webp`

const COLOURS: Record<string, { label: string, hex: string }> = {
  red: { label: '红队 · Red', hex: '#ef4444' },
  blue: { label: '蓝队 · Blue', hex: '#3b82f6' },
  green: { label: '绿队 · Green', hex: '#22c55e' },
  yellow: { label: '黄队 · Yellow', hex: '#eab308' },
  orange: { label: '橙队 · Orange', hex: '#f97316' },
  purple: { label: '紫队 · Purple', hex: '#a855f7' },
  aqua: { label: '青队 · Aqua', hex: '#06b6d4' },
  gray: { label: '灰队 · Gray', hex: '#9ca3af' }
}

export const uhcTeamColour = (team: Pick<UhcTeam, 'colour'>) => COLOURS[team.colour ?? '']?.hex ?? '#94a3b8'

/** A team without a name goes by its colour, else by its players */
export const uhcTeamLabel = (team: Pick<UhcTeam, 'name' | 'colour' | 'players'>) =>
  team.name ?? COLOURS[team.colour ?? '']?.label ?? team.players.map(p => p.name).join('、')

/** A solo round: every team is one player and has no name */
export const uhcIsSolo = (teams: Pick<UhcTeam, 'name' | 'players'>[]) =>
  teams.every(t => !t.name && t.players.length === 1)

/** A solo round lists players, so a team colour does not stand in for the name */
export const uhcResultLabel = (team: Parameters<typeof uhcTeamLabel>[0], solo: boolean) =>
  solo ? team.players[0]!.name : uhcTeamLabel(team)
