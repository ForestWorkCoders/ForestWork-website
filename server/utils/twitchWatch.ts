import type { SupabaseClient } from '@supabase/supabase-js'

// Earn 林間幣 by being in a live partner's Twitch chat (#515, WL42).
// Pure logic over injected pieces (fetch, clock, database), so the tests run with Twitch stubbed and no Supabase.
// Twitch: an APP access token (client credentials) is enough for GET /helix/chat/chatters when the moderator in
// `moderator_id` has authorized the app with moderator:read:chatters. No user token is ever stored.

export const TWITCH_SCOPE = 'moderator:read:chatters'

/** The registered redirect URLs: production, and localhost:3000 outside production. TWITCH_REDIRECT_URI overrides both. */
export function twitchRedirectUri(env: NodeJS.ProcessEnv = process.env): string {
  if (env.TWITCH_REDIRECT_URI) return env.TWITCH_REDIRECT_URI.trim()
  const origin = env.NODE_ENV === 'production' ? 'https://forestwork.vercel.app' : 'http://localhost:3000'
  return `${origin}/api/auth/twitch/callback`
}

/** The poll interval. The pg_cron schedule (20261225130100_twitch_watch_schedule.sql) must fire every this many minutes. */
export const POLL_MINUTES = 5
const MAX_CHATTER_PAGES = 50 // 50 000 chatters: far beyond any partner, but a stuck cursor must not loop forever
const STREAMS_PER_CALL = 100 // Twitch's limit of user_id values per /streams call

/** One number per poll: every retry of the same 5-minute slot gets the same run id, so the database counts it once. */
export const runSlot = (nowMs: number) => Math.floor(nowMs / (POLL_MINUTES * 60_000))

type Fetch = typeof fetch
export interface TwitchApiOptions { clientId: string, clientSecret: string, fetchFn?: Fetch, now?: () => number }
export interface ApiResult { status: number, body: unknown, resetAt?: number }
export interface TwitchApi { get: (path: string, params: [string, string][]) => Promise<ApiResult> }

/** Twitch Helix client with a cached app access token (refreshed a minute before it expires, and once on a 401). */
export function createTwitchApi({ clientId, clientSecret, fetchFn = fetch, now = Date.now }: TwitchApiOptions): TwitchApi {
  let token = ''
  let expiresAt = 0

  async function ensureToken(force: boolean) {
    if (!force && token && now() < expiresAt - 60_000) return
    const res = await fetchFn('https://id.twitch.tv/oauth2/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, grant_type: 'client_credentials' }),
      signal: AbortSignal.timeout(8000)
    })
    if (!res.ok) throw new Error(`Twitch token request failed: HTTP ${res.status}`)
    const data = await res.json() as { access_token?: string, expires_in?: number }
    if (!data.access_token) throw new Error('Twitch token response had no access_token')
    token = data.access_token
    expiresAt = now() + (data.expires_in ?? 3600) * 1000
  }

  async function call(path: string, params: [string, string][]) {
    const url = new URL(`https://api.twitch.tv/helix${path}`)
    for (const [k, v] of params) url.searchParams.append(k, v)
    return fetchFn(url, { headers: { 'Authorization': `Bearer ${token}`, 'Client-Id': clientId }, signal: AbortSignal.timeout(8000) })
  }

  return {
    async get(path, params) {
      await ensureToken(false)
      let res = await call(path, params)
      if (res.status === 401) { // the token was revoked or expired early: one fresh token, one retry
        await ensureToken(true)
        res = await call(path, params)
      }
      const reset = Number(res.headers.get('ratelimit-reset'))
      return { status: res.status, body: await res.json().catch(() => null), resetAt: reset > 0 ? reset * 1000 : undefined }
    }
  }
}

const rows = (body: unknown): Record<string, unknown>[] => {
  const data = (body as { data?: unknown } | null)?.data
  return Array.isArray(data) ? data as Record<string, unknown>[] : []
}

/** Which of these broadcasters are live right now. Throws on an API failure: no streams list means no poll. */
export async function liveBroadcasters(api: TwitchApi, ids: string[]): Promise<Set<string>> {
  const live = new Set<string>()
  for (let i = 0; i < ids.length; i += STREAMS_PER_CALL) {
    const res = await api.get('/streams', [...ids.slice(i, i + STREAMS_PER_CALL).map(id => ['user_id', id] as [string, string]), ['first', '100']])
    if (res.status !== 200) throw new Error(`Twitch /streams: HTTP ${res.status}`)
    for (const s of rows(res.body)) if (s.type === 'live' && typeof s.user_id === 'string') live.add(s.user_id)
  }
  return live
}

export type Chatters = { ok: true, ids: string[] } | { ok: false, status: number, rateLimited: boolean }

/** Every chatter's Twitch user id, page by page. A 401/403 (moderator not authorized, or not a moderator there) is a result, not an error. */
export async function chatterIds(api: TwitchApi, broadcasterId: string, moderatorId: string): Promise<Chatters> {
  const ids: string[] = []
  let after = ''
  for (let page = 0; page < MAX_CHATTER_PAGES; page++) {
    const params: [string, string][] = [['broadcaster_id', broadcasterId], ['moderator_id', moderatorId], ['first', '1000']]
    if (after) params.push(['after', after])
    const res = await api.get('/chat/chatters', params)
    if (res.status !== 200) return { ok: false, status: res.status, rateLimited: res.status === 429 }
    for (const c of rows(res.body)) if (typeof c.user_id === 'string') ids.push(c.user_id)
    after = (res.body as { pagination?: { cursor?: string } }).pagination?.cursor ?? ''
    if (!after) break
  }
  return { ok: true, ids }
}

export interface Partner { broadcaster_id: string, login: string }
export interface WatchDb {
  listPartners: () => Promise<Partner[]>
  moderatorId: () => Promise<string | null>
  record: (runId: number, minutes: number, broadcasterId: string, twitchIds: string[]) => Promise<{ members: number, coins: number }>
}
export interface PollSummary { partners: number, live: number, members: number, coins: number, skipped: string[] }

/** One poll: live partners -> their chatters -> record_twitch_watch. Never throws for a single partner's trouble. */
export async function pollPartners(api: TwitchApi, db: WatchDb, nowMs: number, log: (msg: string) => void = () => {}): Promise<PollSummary> {
  const summary: PollSummary = { partners: 0, live: 0, members: 0, coins: 0, skipped: [] }
  const partners = await db.listPartners()
  summary.partners = partners.length
  if (!partners.length) return summary

  const moderator = await db.moderatorId()
  if (!moderator) {
    log('no moderator authorized yet: open /api/auth/twitch/login as the site owner')
    summary.skipped.push('no-moderator')
    return summary
  }

  const live = await liveBroadcasters(api, partners.map(p => p.broadcaster_id))
  summary.live = live.size
  const run = runSlot(nowMs)
  for (const p of partners.filter(x => live.has(x.broadcaster_id))) {
    const chatters = await chatterIds(api, p.broadcaster_id, moderator)
    if (!chatters.ok) {
      log(`chatters of ${p.login}: HTTP ${chatters.status}, skipped`) // 401/403: not authorized or not a moderator there
      summary.skipped.push(`${p.login}:${chatters.status}`)
      if (chatters.rateLimited) break // the next partners would only be refused as well; the next poll tries again
      continue
    }
    try {
      const done = await db.record(run, POLL_MINUTES, p.broadcaster_id, chatters.ids)
      summary.members += done.members
      summary.coins += done.coins
    } catch (err) {
      log(`recording ${p.login} failed: ${err instanceof Error ? err.message : 'error'}`) // the same slot can be retried: the run id makes it safe
      summary.skipped.push(`${p.login}:db`)
    }
  }
  return summary
}

// --- the Supabase side ---

export function supabaseWatchDb(db: SupabaseClient): WatchDb {
  return {
    async listPartners() {
      const { data, error } = await db.from('twitch_partners').select('broadcaster_id, login').eq('enabled', true)
      if (error) throw new Error(error.message)
      return (data ?? []) as Partner[]
    },
    async moderatorId() {
      const { data, error } = await db.from('twitch_moderator').select('twitch_user_id')
      if (error) throw new Error(error.message)
      return ((data as { twitch_user_id: string }[] | null)?.[0]?.twitch_user_id) ?? null
    },
    async record(runId, minutes, broadcasterId, twitchIds) {
      const { data, error } = await db.rpc('record_twitch_watch', { p_run_id: runId, p_minutes: minutes, p_broadcaster_id: broadcasterId, p_twitch_ids: twitchIds })
      if (error) throw new Error(error.message)
      const row = (data as { members: number, coins: number }[] | null)?.[0]
      return { members: row?.members ?? 0, coins: row?.coins ?? 0 }
    }
  }
}
