// The uhc functions' jsonb -> what the page may see. Built field by field: unknown keys never pass through.
import type { UhcAward, UhcImage, UhcPlayer, UhcPoll, UhcSeries, UhcTeam, UhcTournament, UhcTournamentList, UhcTournamentListItem, UhcTournamentSummary } from '../../app/types/uhc.ts'
import { num, str } from './memberProfile.ts'

type Row = Record<string, unknown>

const rows = (v: unknown): Row[] => (Array.isArray(v) ? v.filter(r => !!r && typeof r === 'object') : [])
const optional = (v: unknown) => (v === null || v === undefined ? null : num(v))

export const isTournamentId = (v: unknown): v is string => typeof v === 'string' && /^[a-z0-9-]{1,64}$/.test(v)

/** The public bucket `minecraft-uhc`. No trailing slash. */
export const uhcImagesBaseUrl = (supabaseUrl: string | undefined) =>
  `${(supabaseUrl ?? '').replace(/\/+$/, '')}/storage/v1/object/public/minecraft-uhc`

const toImages = (v: unknown, base: string): UhcImage[] => rows(v).flatMap((i) => {
  const path = str(i.path)
  return path ? [{ url: `${base}/${path.split('/').map(encodeURIComponent).join('/')}`, alt: str(i.alt) ?? '' }] : []
})

const toSeries = (r: Row): UhcSeries => ({ id: str(r.id) ?? '', name: str(r.name) ?? '', description: str(r.description) })

const toSummary = (r: Row, base: string): UhcTournamentSummary => ({
  id: str(r.id) ?? '',
  series_id: str(r.series_id) ?? '',
  season: optional(r.season),
  title: str(r.title) ?? '',
  theme: str(r.theme),
  played_on: str(r.played_on),
  played_on_month_only: r.played_on_month_only === true,
  mc_version: str(r.mc_version),
  terrain: str(r.terrain),
  map_size: str(r.map_size),
  player_count: str(r.player_count),
  team_format: str(r.team_format),
  images: toImages(r.images, base)
})

const toListItem = (r: Row, base: string): UhcTournamentListItem => ({
  ...toSummary(r, base),
  player_names: Array.isArray(r.player_names) ? r.player_names.flatMap(n => str(n) ?? []) : []
})

const toPlayer = (r: Row): UhcPlayer => ({
  id: str(r.id) ?? '',
  name: str(r.name) ?? '',
  minecraft_name: str(r.minecraft_name),
  played_as: str(r.played_as),
  survival_points: optional(r.survival_points),
  kills: optional(r.kills),
  role: r.role === 'captain' || r.role === 'spy' ? r.role : null
})

const toTeam = (r: Row): UhcTeam => ({
  id: str(r.id) ?? '',
  round: num(r.round),
  name: str(r.name),
  colour: str(r.colour),
  placement: optional(r.placement),
  disqualified: r.disqualified === true,
  players: rows(r.players).map(toPlayer)
})

const toAward = (r: Row): UhcAward => ({
  award: str(r.award) ?? '',
  player_id: str(r.player_id) ?? '',
  player_name: str(r.player_name) ?? '',
  amount: optional(r.amount),
  detail: str(r.detail)
})

const toPoll = (v: unknown): UhcPoll | null => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null
  const p = v as Row
  return {
    posted_on: str(p.posted_on),
    question: str(p.question) ?? '',
    intro: str(p.intro),
    max_choices: optional(p.max_choices),
    options: rows(p.options).map(o => ({ label: str(o.label) ?? '', text: str(o.text), votes: num(o.votes), won: o.won === true }))
  }
}

/** public.uhc_tournaments() jsonb */
export function toTournamentList(data: unknown, base: string): UhcTournamentList {
  const list = (data ?? {}) as Row
  return { series: rows(list.series).map(toSeries), tournaments: rows(list.tournaments).map(t => toListItem(t, base)) }
}

/** Sitemap entries for every tournament. Never throws: a database without the UHC function must not cost the sitemap its other URLs. */
export async function uhcSitemapUrls(query: () => PromiseLike<{ data: unknown, error: { message: string } | null }>) {
  try {
    const { data, error } = await query()
    if (error) throw new Error(error.message)
    return toTournamentList(data, '').tournaments.map(t => ({ loc: `/games/minecraftuhc/tournaments/${t.id}` }))
  } catch (e) {
    console.error('[Sitemap] UHC query failed:', e)
    return []
  }
}

/** public.uhc_tournament() jsonb; null for an unknown id */
export function toTournament(data: unknown, base: string): UhcTournament | null {
  if (!data || typeof data !== 'object') return null
  const t = data as Row
  return {
    ...toSummary(t, base),
    series: toSeries((t.series ?? {}) as Row),
    rules: rows(t.rules).map(r => ({ name: str(r.name) ?? '', note: str(r.note) ?? '' })),
    videos: rows(t.videos).flatMap((v) => {
      const url = str(v.url)
      return url && /^https?:\/\//i.test(url) ? [{ url, title: str(v.title) ?? '' }] : []
    }),
    content_md: str(t.content_md),
    logo_credit: str(t.logo_credit),
    poll: toPoll(t.poll),
    teams: rows(t.teams).map(toTeam),
    awards: rows(t.awards).map(toAward)
  }
}
