// Pure helpers for the Discord member sync (server/api/cron/sync-members.get.ts).
// Nothing here touches the network or the database, so tests can import this file directly.

import { toImageHash } from './discordAvatar.ts'

export const MEMBERS_PAGE_SIZE = 1000
export const MAX_RETRY_WAIT_MS = 10_000

export interface GuildMember {
  user: {
    id: string
    username?: string | null
    global_name?: string | null
    avatar?: string | null
  }
  nick?: string | null
  /** Server banner hash */
  banner?: string | null
  roles?: string[]
  /** ISO timestamp of when the member (last) joined the server */
  joined_at?: string | null
  /** ISO timestamp of when the member started boosting the server, null/absent when not boosting */
  premium_since?: string | null
}

export interface DiscordUserRow {
  discord_id: string
  username: string
  global_name: string | null
  server_nick: string | null
  /** Avatar hash, null = default avatar */
  avatar: string | null
  // No `banner` key: the member list's user objects never carry the user's own banner, so writing it hourly
  // would wipe what the banner batch stored. See refreshUserBanner / runBannerPass.
  /** Server banner hash, null = none. Always written */
  guild_banner: string | null
  in_guild: true
  synced_at: string
  /** Left out when Discord does not send it, so an existing value is kept */
  joined_at?: string
}

// vercel.json/nuxt.config set no maxDuration, so the function time limit is unknown:
// the cap and the time budget keep the left-members pass bounded.
export const LEFT_USERS_MAX_PER_RUN = 200
export const LEFT_PASS_BUDGET_MS = 40_000

/** Profile fields only: a user who left keeps server_nick, joined_at and in_guild as they are. */
export interface LeftUserUpdate {
  username: string
  global_name: string | null
  avatar: string | null
  banner: string | null
  /** A per-server banner no longer applies once the member has left */
  guild_banner: null
  synced_at: string
}

export type LeftUserResult = { kind: 'updated', update: LeftUserUpdate } | { kind: 'notFound' } | { kind: 'failed' }

export interface LeftUserResponse {
  status: number
  body: unknown
  retryAfter?: unknown
}

export type MemberPage = { ok: true, members: GuildMember[] } | { ok: false }

export function toUserRow(member: GuildMember, syncedAt: string): DiscordUserRow {
  const { user } = member
  const row: DiscordUserRow = {
    discord_id: String(user.id),
    username: String(user.username || '').trim().toLowerCase(),
    global_name: user.global_name ? String(user.global_name).trim() : null,
    server_nick: member.nick ? String(member.nick).trim() : null,
    avatar: toImageHash(user.avatar),
    guild_banner: toImageHash(member.banner),
    in_guild: true,
    synced_at: syncedAt
  }
  if (member.joined_at) row.joined_at = member.joined_at
  return row
}

export function toLeftUserUpdate(
  user: { id: string, username?: string | null, global_name?: string | null, avatar?: string | null, banner?: string | null },
  syncedAt: string
): LeftUserUpdate {
  return {
    username: String(user.username || '').trim().toLowerCase(),
    global_name: user.global_name ? String(user.global_name).trim() : null,
    avatar: toImageHash(user.avatar),
    banner: toImageHash(user.banner),
    guild_banner: null,
    synced_at: syncedAt
  }
}

/** Only valid IDs may be put into a Discord URL. */
export function isSnowflake(id: unknown): id is string {
  return typeof id === 'string' && /^\d{15,25}$/.test(id)
}

type UserLookup = { kind: 'user', user: { id: string, username?: string | null, global_name?: string | null, avatar?: string | null, banner?: string | null } } | { kind: 'notFound' } | { kind: 'failed' }

/** GET /users/{id} once. A 429 is retried once. Never throws. */
async function lookupUser(
  id: string,
  send: (id: string) => Promise<LeftUserResponse | null>,
  sleep: (ms: number) => Promise<void>
): Promise<UserLookup> {
  try {
    let res = await send(id)
    if (res?.status === 429) {
      const body = res.body as { retry_after?: unknown } | null
      await sleep(retryWaitMs(body?.retry_after ?? res.retryAfter))
      res = await send(id)
    }
    if (!res) return { kind: 'failed' }
    if (res.status === 404) return { kind: 'notFound' }
    const user = res.body as { id?: unknown } | null
    if (res.status !== 200 || !user || typeof user !== 'object' || user.id !== id) return { kind: 'failed' }
    return { kind: 'user', user: user as { id: string } }
  } catch {
    return { kind: 'failed' }
  }
}

/** Looks one departed user up by ID. A 429 is retried once. Never throws. */
export async function refreshLeftUser(
  id: string,
  send: (id: string) => Promise<LeftUserResponse | null>,
  syncedAt: string,
  sleep: (ms: number) => Promise<void>
): Promise<LeftUserResult> {
  const found = await lookupUser(id, send, sleep)
  return found.kind === 'user' ? { kind: 'updated', update: toLeftUserUpdate(found.user, syncedAt) } : found
}

// ---- Members' own banners (every sync run) ----

// The member list does not carry a user's own banner, so it is looked up by ID, never-checked first, then oldest check.
// Every run (hourly and daily) does one small batch with its own time slice, independent of the left pass:
// 25 members x (~0.2 s lookup + 50 ms pause) is ~6 s, the 15 s slice leaves room for a 429 wait.
// 24 runs/day x 25 = 600 lookups/day, so ~1,300 members are all checked in about 2.2 days.
export const BANNER_USERS_MAX_PER_RUN = 25
export const BANNER_PASS_BUDGET_MS = 15_000

/** The slice of the Supabase query builder the batch selection uses (lets tests record the calls). */
export interface BannerBatchQuery {
  select: (columns: string) => BannerBatchQuery
  eq: (column: string, value: boolean) => BannerBatchQuery
  is: (column: string, value: null) => BannerBatchQuery
  order: (column: string, opts: { ascending: boolean, nullsFirst: boolean }) => BannerBatchQuery
  limit: (n: number) => PromiseLike<{ data: { discord_id: unknown }[] | null, error: { message: string } | null }>
}

/** In-guild members without a server banner, never-checked first, then oldest banner_checked_at. */
export function selectBannerBatch(q: BannerBatchQuery, max = BANNER_USERS_MAX_PER_RUN) {
  return q.select('discord_id::text') // bigint: read as text, a JS number would round IDs above 2^53
    .eq('in_guild', true)
    .is('guild_banner', null)
    .order('banner_checked_at', { ascending: true, nullsFirst: true })
    .limit(max)
}

/** `banner` null clears a removed banner. A 404 only stamps banner_checked_at. */
export interface BannerUpdate { banner?: string | null, banner_checked_at: string }

export interface BannerPassSummary { checked: number, updated: number, notFound: number, failed: number, skipped: number }

export function toBannerUpdate(user: { banner?: string | null }, checkedAt: string): BannerUpdate {
  return { banner: toImageHash(user.banner), banner_checked_at: checkedAt }
}

export interface BannerPassDeps {
  send: (id: string) => Promise<LeftUserResponse | null>
  /** Writes one update guarded by in_guild = true. true = stored. */
  save: (id: string, update: BannerUpdate) => Promise<boolean>
  sleep: (ms: number) => Promise<void>
  now: () => number
  max?: number
  budgetMs?: number
}

/**
 * Looks up `ids` in order until the cap or the time budget is hit. Every member actually looked up is stamped
 * (banner_checked_at), a failed lookup included, with no `banner` key so a stored banner survives a failure:
 * a member that always fails goes to the back of the queue instead of pinning the head of the batch.
 * Members skipped by the budget (or with an invalid id) were not looked up and stay unstamped.
 */
export async function runBannerPass(ids: unknown[], deps: BannerPassDeps): Promise<BannerPassSummary> {
  const summary: BannerPassSummary = { checked: 0, updated: 0, notFound: 0, failed: 0, skipped: 0 }
  const batch = ids.slice(0, deps.max ?? BANNER_USERS_MAX_PER_RUN)
  const checkedAt = new Date(deps.now()).toISOString()
  const start = deps.now()
  for (const [i, id] of batch.entries()) {
    if (deps.now() - start > (deps.budgetMs ?? BANNER_PASS_BUDGET_MS)) {
      summary.skipped = batch.length - i
      break
    }
    if (!isSnowflake(id)) {
      summary.failed++
      continue
    }
    summary.checked++
    const found = await lookupUser(id, deps.send, deps.sleep)
    const update = found.kind === 'user' ? toBannerUpdate(found.user, checkedAt) : { banner_checked_at: checkedAt }
    const stored = await deps.save(id, update)
    if (found.kind === 'failed' || !stored) summary.failed++
    else if (found.kind === 'user') summary.updated++
    else summary.notFound++
    await deps.sleep(50)
  }
  return summary
}

/**
 * Reads the whole member list, page by page, `after` the last user ID of the previous page.
 * A short page is the last one. A failed page, or an empty first page, makes the list
 * incomplete: the caller must then not conclude that anyone left.
 */
export async function collectMembers(
  fetchPage: (after: string) => Promise<MemberPage>
): Promise<{ members: GuildMember[], complete: boolean }> {
  const members: GuildMember[] = []
  let after = '0'
  for (;;) {
    const page = await fetchPage(after)
    if (!page.ok) return { members, complete: false }
    members.push(...page.members)
    if (page.members.length < MEMBERS_PAGE_SIZE) {
      return { members, complete: members.length > 0 }
    }
    after = String(page.members[page.members.length - 1]!.user.id)
  }
}

export function countRole(members: GuildMember[], roleId: string): number {
  return members.reduce((n, m) => n + (Array.isArray(m.roles) && m.roles.includes(roleId) ? 1 : 0), 0)
}

/** Members with a valid server banner hash. The own banner is not in the member list, see runBannerPass. */
export function countGuildBanners(members: GuildMember[]): number {
  return members.filter(m => toImageHash(m.banner)).length
}

export function countChannelName(count: number): string {
  return `📜 居民数量 : ${count}`
}

/** Channel renames are tightly rate limited, so only rename when the name really differs. */
export function needsRename(currentName: unknown, targetName: string): boolean {
  return currentName !== targetName
}

/** Milliseconds to wait after a 429: Discord's `retry_after` (seconds), capped. Unknown values wait the cap. */
export function retryWaitMs(retryAfterSeconds: unknown): number {
  if (retryAfterSeconds == null || retryAfterSeconds === '') return MAX_RETRY_WAIT_MS
  const seconds = Number(retryAfterSeconds)
  if (!Number.isFinite(seconds) || seconds < 0) return MAX_RETRY_WAIT_MS
  return Math.min(Math.ceil(seconds * 1000), MAX_RETRY_WAIT_MS)
}

export function chunk<T>(items: T[], size: number): T[][] {
  return Array.from({ length: Math.ceil(items.length / size) }, (_, i) => items.slice(i * size, (i + 1) * size))
}

// ---- Nitro boost state (member_profiles) ----

/** The boost columns of a member_profiles row. discord_id must be read as text (bigint above 2^53). */
export interface BoostProfile {
  discord_id: string
  is_currently_boosting: boolean
  premium_since: string | null
  historical_boost_months: number
}

/** Every write has this exact shape, so a batch never mixes key sets (missing keys would be written as null). */
export interface BoostRow extends BoostProfile { updated_at: string }

export type BoostKind = 'started' | 'restarted' | 'ended'
export interface BoostWrite { kind: BoostKind, created: boolean, row: BoostRow }

export interface BoostPlan {
  writes: BoostWrite[]
  /** Current members without a profile row and not boosting: insert-if-missing, all columns default */
  defaults: { discord_id: string, updated_at: string }[]
}

/**
 * Whole calendar months from `since` to `until` (UTC), minimum 1. Unlike EXTRACT(MONTH FROM AGE()),
 * the years are counted: 14 months is 14, not 2. An unparsable or future start still counts 1.
 */
export function boostMonths(since: string | null, until: Date): number {
  const a = since ? new Date(since) : null
  if (!a || Number.isNaN(a.getTime())) return 1
  let months = (until.getUTCFullYear() - a.getUTCFullYear()) * 12 + until.getUTCMonth() - a.getUTCMonth()
  const rest = (d: Date) => [d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds(), d.getUTCMilliseconds()]
  const [x, y] = [rest(until), rest(a)]
  const i = x.findIndex((v, k) => v !== y[k])
  if (i >= 0 && x[i]! < y[i]!) months--
  return Math.max(1, months)
}

const sameInstant = (a: string | null, b: string | null) =>
  a === b || (a !== null && b !== null && Date.parse(a) === Date.parse(b))

/**
 * Decides every boost write of one sync run, from the members Discord returned and the stored profiles.
 * - seen boosting, profile not boosting or missing: start
 * - seen boosting, other premium_since than stored: the old streak ended between runs, bank it, start the new one
 * - profile boosting, seen without premium_since: end, bank
 * - profile boosting, member not in the list: left the server, end the same way. Only if `listComplete`.
 * Banking happens in the same row write that flips the flag, so a rerun finds nothing to bank again.
 */
export function planBoostSync(
  members: GuildMember[],
  profiles: BoostProfile[],
  now: Date,
  listComplete: boolean
): BoostPlan {
  const stamp = now.toISOString()
  const byId = new Map(profiles.map(p => [p.discord_id, p]))
  const seen = new Set<string>()
  const plan: BoostPlan = { writes: [], defaults: [] }
  const push = (kind: BoostKind, created: boolean, row: Omit<BoostRow, 'updated_at'>) =>
    plan.writes.push({ kind, created, row: { ...row, updated_at: stamp } })

  for (const m of members) {
    const id = String(m.user.id)
    if (seen.has(id)) continue
    seen.add(id)
    const p = byId.get(id)
    const since = m.premium_since || null
    const banked = p?.historical_boost_months ?? 0

    if (since && !p?.is_currently_boosting) {
      push('started', !p, { discord_id: id, is_currently_boosting: true, premium_since: since, historical_boost_months: banked })
    } else if (since && p && !sameInstant(p.premium_since, since)) {
      // the old streak ran until the new one began, so that is where its months stop
      const months = banked + boostMonths(p.premium_since, new Date(since))
      push('restarted', false, { discord_id: id, is_currently_boosting: true, premium_since: since, historical_boost_months: months })
    } else if (!since && p?.is_currently_boosting) {
      push('ended', false, { discord_id: id, is_currently_boosting: false, premium_since: null, historical_boost_months: banked + boostMonths(p.premium_since, now) })
    } else if (!p) {
      plan.defaults.push({ discord_id: id, updated_at: stamp })
    }
  }

  if (listComplete) {
    for (const p of profiles) {
      if (!p.is_currently_boosting || seen.has(p.discord_id)) continue
      push('ended', false, { discord_id: p.discord_id, is_currently_boosting: false, premium_since: null, historical_boost_months: p.historical_boost_months + boostMonths(p.premium_since, now) })
    }
  }
  return plan
}
