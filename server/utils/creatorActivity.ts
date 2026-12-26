// Creator activity sync (#500, item 1): once a day, is each linked Twitch channel active, and does its owner count as a creator?
// Pure logic over the #515 Twitch client and an injected database, so the tests run with Twitch stubbed and no Supabase.
// The pages read what this job stored; they never call Twitch.
import type { SupabaseClient } from '@supabase/supabase-js'
import type { TwitchApi } from './twitchWatch.ts'

export const ACTIVE_DAYS = 30
export const CREATOR_THRESHOLD = 10 // videos on the channel, or live days seen by this job
/** Live days count from launch: a VOD of a stream before this Taipei day does not count. */
export const LIVE_DAYS_FROM = '2026-12-26'
const IDS_PER_CALL = 100 // Twitch's limit of ids per /users and /streams call

export interface TrackedLink { id: number, twitchId: string, lastActiveAt: string | null, creatorSince: string | null, liveDays: string[] }
export interface Channel { login: string, display_name: string, avatar_url: string, broadcaster_type: string, live_since: string | null }
/** Everything the job writes. The owner's manual switch is its own table (creator_overrides), which the job never touches. */
export interface ActivityPatch {
  is_active: boolean
  last_active_at: string | null
  creator_since: string | null
  live_days: string[]
  channel: Channel | null
  activity_checked_at: string
}
export interface ActivityDb {
  /** Twitch links, never-checked first, then the longest unchecked: a run cut short is caught up by the next one. */
  listLinks: () => Promise<TrackedLink[]>
  /** False when the row no longer holds that Twitch account (switched or unlinked since it was listed). */
  save: (linkId: number, twitchId: string, patch: ActivityPatch) => Promise<boolean>
}
export interface ActivitySummary { accounts: number, checked: number, active: number, creators: number, gone: number, failed: number, rateLimited: boolean }

type Row = Record<string, unknown>
const str = (v: unknown) => (typeof v === 'string' ? v : '')
const taipeiDay = (iso: string) => new Date(Date.parse(iso) + 8 * 3600_000).toISOString().slice(0, 10)

/** The `data` rows of a Helix answer. Anything but a 200 with a list is a failure: it must never read as "nothing there". */
function dataOf(path: string, res: { status: number, body: unknown }): Row[] {
  const data = (res.body as { data?: unknown } | null)?.data
  if (res.status !== 200 || !Array.isArray(data)) throw new Error(`Twitch ${path}: HTTP ${res.status}`)
  return data as Row[]
}

async function inBatches(api: TwitchApi, path: string, key: string, ids: string[], extra: [string, string][] = []): Promise<Row[]> {
  const out: Row[] = []
  for (let i = 0; i < ids.length; i += IDS_PER_CALL) {
    const params = ids.slice(i, i + IDS_PER_CALL).map(id => [key, id] as [string, string])
    out.push(...dataOf(path, await api.get(path, [...params, ...extra])))
  }
  return out
}

/**
 * What one successful look at a channel means. `user` is undefined when Twitch no longer lists the account
 * (deleted or suspended): it goes inactive, and what it earned before stays.
 */
export function judge(link: TrackedLink, user: Row | undefined, liveSince: string | null, videos: Row[], nowMs: number): ActivityPatch {
  const now = new Date(nowMs).toISOString()
  // A highlight is a new cut of an old stream, not activity. It still counts towards the 10 videos below
  const videoTimes = videos.filter(v => v.type !== 'highlight').map(v => Date.parse(str(v.created_at))).filter(t => !Number.isNaN(t))
  // Only moves forward: a deleted or expired VOD does not erase what was already seen
  const seen = [link.lastActiveAt ? Date.parse(link.lastActiveAt) : 0, liveSince ? nowMs : 0, ...videoTimes]
  const last = Math.max(...seen)

  // A stream and its archive start on the same day, so seeing both counts it once
  const streamStarts = videos.filter(v => v.type === 'archive').map(v => str(v.created_at))
  if (liveSince) streamStarts.push(liveSince)
  const days = streamStarts.filter(s => !Number.isNaN(Date.parse(s))).map(taipeiDay).filter(d => d >= LIVE_DAYS_FROM)
  const liveDays = [...new Set([...link.liveDays, ...days])].sort().slice(0, CREATOR_THRESHOLD) // more would not change anything

  const type = str(user?.broadcaster_type)
  const qualifies = type === 'affiliate' || type === 'partner' || videos.length >= CREATOR_THRESHOLD || liveDays.length >= CREATOR_THRESHOLD

  return {
    is_active: !!user && last > 0 && nowMs - last <= ACTIVE_DAYS * 86_400_000,
    last_active_at: last > 0 ? new Date(last).toISOString() : null,
    creator_since: link.creatorSince ?? (qualifies ? now : null),
    live_days: liveDays,
    channel: user
      ? { login: str(user.login), display_name: str(user.display_name), avatar_url: str(user.profile_image_url), broadcaster_type: type, live_since: liveSince }
      : null,
    activity_checked_at: now
  }
}

/**
 * One run. /users and /streams cover everyone in batches, so if either fails the run throws and nothing is written.
 * /videos is one call per account: a failure there leaves that account's row as it was and the others carry on.
 */
export async function syncActivity(api: TwitchApi, db: ActivityDb, nowMs: number, log: (msg: string) => void = () => {}): Promise<ActivitySummary> {
  const all = await db.listLinks()
  const links = all.filter(l => /^\d+$/.test(l.twitchId)) // one malformed id would get its whole batch refused (400)
  const summary: ActivitySummary = { accounts: all.length, checked: 0, active: 0, creators: 0, gone: 0, failed: all.length - links.length, rateLimited: false }
  if (summary.failed) log(`${summary.failed} link(s) with a malformed Twitch id, skipped`)
  if (!links.length) return summary

  const ids = links.map(l => l.twitchId)
  const users = new Map((await inBatches(api, '/users', 'id', ids)).map(u => [str(u.id), u]))
  const live = new Map((await inBatches(api, '/streams', 'user_id', ids, [['first', '100']])).filter(s => s.type === 'live').map(s => [str(s.user_id), str(s.started_at)]))

  for (const link of links) {
    const user = users.get(link.twitchId)
    try {
      let videos: Row[] = []
      if (user) {
        const res = await api.get('/videos', [['user_id', link.twitchId], ['first', '100'], ['sort', 'time']])
        if (res.status === 429) { // the rest would be refused too; they are first in line next run
          summary.rateLimited = true
          log('Twitch rate limit reached, stopping this run')
          break
        }
        videos = dataOf('/videos', res)
      }
      const patch = judge(link, user, live.get(link.twitchId) ?? null, videos, nowMs)
      if (!await db.save(link.id, link.twitchId, patch)) continue
      summary.checked++
      if (!user) summary.gone++
      if (patch.is_active) summary.active++
      if (patch.creator_since) summary.creators++
    } catch (err) {
      summary.failed++
      log(`link ${link.id}: ${err instanceof Error ? err.message : 'error'}`) // the row id only: links may be hidden
    }
  }
  return summary
}

// --- the Supabase side ---

const TABLE = 'member_linked_accounts'

export function supabaseActivityDb(db: SupabaseClient): ActivityDb {
  return {
    async listLinks() {
      const { data, error } = await db.from(TABLE)
        .select('id, provider_account_id, last_active_at, creator_since, live_days')
        .eq('provider', 'twitch')
        .order('activity_checked_at', { ascending: true, nullsFirst: true })
      if (error) throw new Error(error.message)
      return (data ?? []).map(r => ({ id: r.id, twitchId: r.provider_account_id, lastActiveAt: r.last_active_at, creatorSince: r.creator_since, liveDays: r.live_days ?? [] }))
    },
    async save(linkId, twitchId, patch) {
      const { data, error } = await db.from(TABLE).update(patch).eq('id', linkId).eq('provider_account_id', twitchId).select('id')
      if (error) throw new Error(error.message)
      return data.length > 0
    }
  }
}
