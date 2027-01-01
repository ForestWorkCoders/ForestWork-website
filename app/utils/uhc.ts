// How the UHC pages write what /api/uhc sends.
import type { Column, Phase, Row } from '../types/phases.ts'
import type { Person, TimelineItem } from '../types/timeline.ts'
import type { UhcAward, UhcEvent, UhcPerson, UhcTeam, UhcTournamentSummary } from '../types/uhc.ts'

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

/** A webp in the public bucket `minecraft-uhc`, e.g. logo/<tournament code> */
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

const DEFAULT_HEAD = '/images/404/default-avatar.webp'
// Stored for players without a Minecraft account: mc-heads is not asked for them
const NO_ACCOUNT = /^00000000-(0001-0001-0001|0000-4000-8000)-/

export const uhcHeadUrl = (uuid: string) => (NO_ACCOUNT.test(uuid) ? DEFAULT_HEAD : `https://mc-heads.net/avatar/${uuid}/64`)

export const uhcPerson = (p: UhcPerson): Person => ({
  name: p.name,
  to: p.profile_id ? `/profiles/${p.profile_id}` : null,
  avatar: uhcHeadUrl(p.player_uuid),
  fallback: DEFAULT_HEAD
})

const STATS: Column[] = [
  { key: 'survival', label: '生存 · Survival' },
  { key: 'kills', label: '擊殺 · Kills' },
  { key: 'total', label: '總分 · Total', main: true }
]

/** null when there is no number at all */
function sum(values: (number | null)[]) {
  const numbers = values.filter(v => v !== null)
  return numbers.length ? numbers.reduce((a, b) => a + b, 0) : null
}

function teamRow(team: UhcTeam, solo: boolean): Row {
  const survival = team.survival_points ?? sum(team.players.map(p => p.survival_points))
  const kills = sum(team.players.map(p => p.kills))
  return {
    rank: team.disqualified ? 'DQ' : team.placement ?? '-',
    entrant: { id: team.id, name: uhcResultLabel(team, solo), colour: uhcTeamColour(team) },
    // Half a total would only repeat the other column
    stats: { survival, kills, total: survival === null || kills === null ? null : survival + kills }
  }
}

/** One round for <TournamentStandings>; a column nobody has a number for is left out */
export function uhcStandings(teams: UhcTeam[]): { phase: Phase, rows: Row[] } {
  const solo = uhcIsSolo(teams)
  const rows = teams.map(t => teamRow(t, solo))
  const columns = STATS.filter(c => rows.some(r => r.stats[c.key] !== null))
  const phase: Phase = { id: 'result', title: '最終結果 · Final Result', stage: 'simple', sides: teams.length, entrant: solo ? 'player' : 'team', final: true, columns, groups: [] }
  return { phase, rows }
}

/** Match clock as m:ss, minutes unbounded */
const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

/** The video 10 seconds before the moment */
function videoAt(url: string | null, seconds: number | null) {
  if (!url || seconds === null) return undefined
  try {
    const at = new URL(url)
    at.searchParams.set('t', `${Math.max(0, seconds - 10)}s`)
    return at.href
  } catch {
    return undefined
  }
}

type Line = Pick<TimelineItem, 'icon' | 'text'>

const MATCH_EVENTS: Record<Exclude<UhcEvent['type'], 'death'>, Line> = {
  border_start: { icon: 'i-lucide-shrink', text: '邊界開始收縮 · The border starts to shrink' },
  mobs_cleared: { icon: 'i-lucide-ghost', text: '怪物清除 · Mobs are cleared' },
  glowing: { icon: 'i-lucide-sparkles', text: '玩家開始發光，時間暫停 · Players start to glow, time stops' },
  connection_lost: { icon: 'i-lucide-wifi-off', text: '連線中斷 · Lost connection' }
}

const CAUSES: Record<string, Line> = {
  lava: { icon: 'i-lucide-flame', text: '死於岩漿 · Died in lava' },
  border: { icon: 'i-lucide-fence', text: '被邊界壓死 · Crushed by the border' },
  skeleton: { icon: 'i-lucide-bow-arrow', text: '被骷髏射殺 · Shot by a skeleton' }
}

function eventLine(e: UhcEvent): Line {
  if (e.type !== 'death') return MATCH_EVENTS[e.type]
  if (e.killer) return { icon: 'i-lucide-swords', text: '被擊殺 · Killed by' }
  return CAUSES[e.cause ?? ''] ?? { icon: 'i-lucide-skull', text: e.cause ?? '死亡 · Died' }
}

/** A rough time is written in whole minutes, so it never looks exact */
function eventTime({ clock_s, clock_approx }: UhcEvent) {
  if (clock_s === null) return undefined
  return clock_approx ? `~${Math.floor(clock_s / 60)} min` : clock(clock_s)
}

const eventItem = (e: UhcEvent): TimelineItem => ({
  ...eventLine(e),
  time: eventTime(e),
  rough: e.clock_approx,
  href: videoAt(e.video_url, e.video_s),
  people: e.victim ? [uhcPerson(e.victim)] : [],
  by: e.killer ? uhcPerson(e.killer) : undefined
})

/** The winners' line, at the time of the last death; none without a death or a single winning team, or after a lost connection */
function trophy(events: UhcEvent[], teams: UhcTeam[]): TimelineItem[] {
  const last = events.findLast(e => e.type === 'death')
  const winners = teams.filter(t => t.placement === 1 && !t.disqualified)
  if (!last || winners.length !== 1 || events.some(e => e.type === 'connection_lost')) return []
  const { time, rough, href } = eventItem(last)
  return [{ icon: 'i-lucide-trophy', text: '獲勝 · Won', time, rough, href, people: winners[0]!.players.map(uhcPerson), highlight: true }]
}

/** One round's events for <TournamentTimeline>; `teams` are that round's */
export function uhcTimeline(events: UhcEvent[], teams: UhcTeam[], round: number) {
  const picked = events.filter(e => e.round === round)
  return [...picked.map(eventItem), ...trophy(picked, teams)]
}

// In the order the page lists them
const AWARDS: Record<string, { label: string, icon: string }> = {
  pvp_god: { label: 'PvP戰神', icon: 'i-lucide-swords' },
  mob_slayer: { label: '殺怪王', icon: 'i-lucide-skull' },
  rich: { label: '大富豪', icon: 'i-lucide-gem' },
  gapple: { label: '金蘋果消耗王', icon: 'i-lucide-apple' },
  arrow: { label: '弓箭神射手', icon: 'i-lucide-bow-arrow' },
  blocker: { label: '坦克', icon: 'i-lucide-shield' },
  miner: { label: '礦工', icon: 'i-lucide-pickaxe' },
  first_blood: { label: '第一滴血', icon: 'i-lucide-droplet' },
  first_streamer: { label: '第一主播', icon: 'i-lucide-radio' },
  thunder_god: { label: '雷神', icon: 'i-lucide-zap' }
}

const AWARD_KEYS = Object.keys(AWARDS)
const awardOrder = (award: string) => (AWARD_KEYS.includes(award) ? AWARD_KEYS.indexOf(award) : AWARD_KEYS.length)

function awardGroup(award: string, winners: UhcAward[]) {
  return {
    award,
    ...(AWARDS[award] ?? { label: award, icon: 'i-lucide-award' }),
    winners: winners
      .sort((a, b) => a.name.localeCompare(b.name, 'en'))
      .map(a => ({ person: uhcPerson(a), details: [a.amount, a.detail].filter(v => v !== null).join(' · ') }))
  }
}

/** One group per award, its players by name; unknown awards last */
export function uhcAwardGroups(awards: UhcAward[]) {
  // Not Map.groupBy: Safari has it only from 17.4
  const byAward = new Map<string, UhcAward[]>()
  for (const a of awards) byAward.set(a.award, [...byAward.get(a.award) ?? [], a])
  return [...byAward]
    .sort(([a], [b]) => awardOrder(a) - awardOrder(b))
    .map(([award, winners]) => awardGroup(award, winners))
}
