// The uhc functions' jsonb -> what the page may see. Built field by field: unknown keys never pass through.
import type { UhcAward, UhcEvent, UhcImage, UhcPerson, UhcPlayer, UhcPoll, UhcSeries, UhcTeam, UhcTournament, UhcTournamentList, UhcTournamentListItem, UhcTournamentSummary, UhcVideo } from '../../app/types/uhc.ts'
import { num, str } from './memberProfile.ts'

type Row = Record<string, unknown>

const rows = (v: unknown): Row[] => (Array.isArray(v) ? v.filter(r => !!r && typeof r === 'object') : [])
const optional = (v: unknown) => (v === null || v === undefined ? null : num(v))

export const isTournamentId = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v)

/** The public bucket `minecraft-uhc`. No trailing slash. */
export const uhcImagesBaseUrl = (supabaseUrl: string | undefined) =>
  `${(supabaseUrl ?? '').replace(/\/+$/, '')}/storage/v1/object/public/minecraft-uhc`

/** A path in the bucket -> its public URL; null for no path */
const toFileUrl = (v: unknown, base: string) => {
  const path = str(v)
  return path ? `${base}/${path.split('/').map(encodeURIComponent).join('/')}` : null
}

const toImages = (v: unknown, base: string): UhcImage[] => rows(v).flatMap((i) => {
  const url = toFileUrl(i.path, base)
  return url ? [{ url, alt: str(i.alt) ?? '' }] : []
})

/** http(s) links only */
const httpUrl = (v: unknown) => {
  const url = str(v)
  return url && /^https?:\/\//i.test(url) ? url : null
}

const VIDEO_KINDS: UhcVideo['kind'][] = ['intro', 'stream', 'archive', 'montage']

const toVideos = (v: unknown): UhcVideo[] => rows(v).flatMap((r) => {
  const url = httpUrl(r.url)
  const kind = VIDEO_KINDS.find(k => k === r.kind) ?? 'stream'
  return url ? [{ url, title: str(r.title) ?? '', kind, embed: r.embed === true }] : []
})

const toSeries = (r: Row): UhcSeries => ({ id: str(r.id) ?? '', name: str(r.name) ?? '', description: str(r.description) })

const toSummary = (r: Row, base: string): UhcTournamentSummary => ({
  id: str(r.id) ?? '',
  code: str(r.code) ?? '',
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

const toPerson = (r: Row): UhcPerson => ({
  player_uuid: str(r.player_uuid) ?? '',
  name: str(r.name) ?? '',
  minecraft_name: str(r.minecraft_name),
  profile_id: str(r.profile_id)
})

const toPlayer = (r: Row): UhcPlayer => ({
  ...toPerson(r),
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
  survival_points: optional(r.survival_points),
  players: rows(r.players).map(toPlayer)
})

const toAward = (r: Row): UhcAward => ({
  ...toPerson(r),
  award: str(r.award) ?? '',
  amount: optional(r.amount),
  detail: str(r.detail)
})

const EVENT_TYPES: UhcEvent['type'][] = ['death', 'border_start', 'mobs_cleared', 'glowing', 'connection_lost']

const toPersonOrNull = (v: unknown) => (v && typeof v === 'object' ? toPerson(v as Row) : null)

const toEvents = (v: unknown): UhcEvent[] => rows(v).flatMap((r) => {
  const type = EVENT_TYPES.find(t => t === r.type)
  if (!type) return []
  return [{
    round: num(r.round),
    position: num(r.position),
    type,
    clock_s: optional(r.clock_s),
    clock_approx: r.clock_approx === true,
    victim: toPersonOrNull(r.victim),
    killer: toPersonOrNull(r.killer),
    cause: str(r.cause),
    video_url: httpUrl(r.video_url),
    video_s: optional(r.video_s)
  }]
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
    videos: toVideos(t.videos),
    banner: toFileUrl(t.banner, base),
    banner_360: t.banner_360 === true,
    mvp_image: toFileUrl(t.mvp_image, base),
    content_md: str(t.content_md),
    logo_credit: str(t.logo_credit),
    map_seed: str(t.map_seed),
    poll: toPoll(t.poll),
    teams: rows(t.teams).map(toTeam),
    awards: rows(t.awards).map(toAward),
    events: toEvents(t.events)
  }
}
