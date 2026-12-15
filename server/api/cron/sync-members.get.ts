// server/api/cron/sync-members.get.ts
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import {
  BANNER_USERS_MAX_PER_RUN,
  LEFT_PASS_BUDGET_MS,
  LEFT_USERS_MAX_PER_RUN,
  MEMBERS_PAGE_SIZE,
  chunk,
  collectMembers,
  countGuildBanners,
  countChannelName,
  countRole,
  isSnowflake,
  needsRename,
  planBoostSync,
  refreshLeftUser,
  runBannerPass,
  retryWaitMs,
  toUserRow,
  type BannerPassSummary,
  type BannerUpdate,
  type BoostProfile,
  type GuildMember,
  type LeftUserResponse,
  type MemberPage
} from '../../utils/memberSync'

const DISCORD_API = 'https://discord.com/api/v10'
const UPSERT_CHUNK = 500
const FETCH_TIMEOUT_MS = 8000
const PROFILES_PAGE = 1000 // PostgREST returns at most 1000 rows per request

// One Discord call with a timeout. On a 429 it waits `retry_after` (capped) and tries once more.
// Returns null when the request itself fails (network error or timeout).
async function discordRequest(url: string, botToken: string, init: RequestInit = {}): Promise<Response | null> {
  const send = () => fetch(url, {
    ...init,
    headers: { ...(init.headers as Record<string, string> | undefined), Authorization: `Bot ${botToken}` },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)
  })

  try {
    let res = await send()
    if (res.status === 429) {
      const body = await res.json().catch(() => null)
      const wait = retryWaitMs(body?.retry_after ?? res.headers.get('retry-after'))
      await new Promise(resolve => setTimeout(resolve, wait))
      res = await send()
    }
    return res
  } catch (err) {
    console.error('[Member Sync] Discord request failed:', err instanceof Error ? err.name : 'error')
    return null
  }
}

interface LeftPassSummary { checked: number, updated: number, notFound: number, failed: number, skipped: number }

const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms))

// GET /users/{id} for one departed user. null when the request itself fails.
async function fetchDiscordUser(id: string, botToken: string): Promise<LeftUserResponse | null> {
  try {
    const res = await fetch(`${DISCORD_API}/users/${id}`, {
      headers: { Authorization: `Bot ${botToken}` },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)
    })
    return { status: res.status, body: await res.json().catch(() => null), retryAfter: res.headers.get('retry-after') }
  } catch {
    return null
  }
}

// Refreshes name and avatar of rows with in_guild=false. Never-synced rows go first so the cap rotates fairly.
async function refreshLeftMembers(supabase: SupabaseClient, botToken: string): Promise<LeftPassSummary> {
  const summary: LeftPassSummary = { checked: 0, updated: 0, notFound: 0, failed: 0, skipped: 0 }
  const { data, error } = await supabase
    .from('discord_users')
    .select('discord_id::text') // bigint: read as text, a JS number would round IDs above 2^53
    .eq('in_guild', false)
    .order('synced_at', { ascending: true, nullsFirst: true })
    .limit(LEFT_USERS_MAX_PER_RUN)
  if (error) {
    console.error('[Member Sync] Left list failed:', error.message)
    return summary
  }

  const syncedAt = new Date().toISOString()
  const start = Date.now()
  const ids = (data ?? []).map(r => r.discord_id as unknown)
  for (const [i, id] of ids.entries()) {
    if (Date.now() - start > LEFT_PASS_BUDGET_MS) {
      summary.skipped = ids.length - i
      break
    }
    if (!isSnowflake(id)) {
      summary.failed++
      continue
    }
    summary.checked++
    const result = await refreshLeftUser(id, uid => fetchDiscordUser(uid, botToken), syncedAt, sleep)
    if (result.kind === 'notFound') summary.notFound++
    else if (result.kind === 'failed') summary.failed++
    else {
      // in_guild guard: someone who just rejoined must not be touched
      const { error: updateError } = await supabase
        .from('discord_users').update(result.update).eq('discord_id', id).eq('in_guild', false)
      if (updateError) {
        console.error('[Member Sync] Left update failed:', updateError.message)
        summary.failed++
      } else {
        summary.updated++
      }
    }
    await sleep(50)
  }
  console.log(`[Member Sync] Left pass: ${JSON.stringify(summary)}`)
  return summary
}

// Members' own banners: in-guild members without a server banner, oldest check first (never checked first).
// Daily only (?left=1): GET /users/{id} is one request per member.
async function refreshMemberBanners(supabase: SupabaseClient, botToken: string): Promise<BannerPassSummary> {
  const { data, error } = await supabase
    .from('discord_users')
    .select('discord_id::text') // bigint: read as text, a JS number would round IDs above 2^53
    .eq('in_guild', true)
    .is('guild_banner', null)
    .order('banner_checked_at', { ascending: true, nullsFirst: true })
    .limit(BANNER_USERS_MAX_PER_RUN)
  if (error) {
    console.error('[Member Sync] Banner list failed:', error.message)
    return { checked: 0, updated: 0, notFound: 0, failed: 0, skipped: 0 }
  }
  const summary = await runBannerPass((data ?? []).map(r => r.discord_id as unknown), {
    send: id => fetchDiscordUser(id, botToken),
    save: async (id, update: BannerUpdate) => {
      // in_guild guard: someone who just left must not be touched
      const { error: updateError } = await supabase
        .from('discord_users').update(update).eq('discord_id', id).eq('in_guild', true)
      if (updateError) console.error('[Member Sync] Banner update failed:', updateError.message)
      return !updateError
    },
    sleep,
    now: Date.now
  })
  console.log(`[Member Sync] Banner pass: ${JSON.stringify(summary)}`)
  return summary
}

interface BoostSummary { started: number, ended: number, restarted: number, profilesCreated: number, failed: number }

// Keeps is_currently_boosting / premium_since / historical_boost_months in step with Discord, in bulk.
// The profile ids are read as text (bigint above 2^53 would round as a JS number).
async function syncBoosts(supabase: SupabaseClient, members: GuildMember[], listComplete: boolean): Promise<BoostSummary> {
  const summary: BoostSummary = { started: 0, ended: 0, restarted: 0, profilesCreated: 0, failed: 0 }

  const profiles: BoostProfile[] = []
  for (let from = 0; ; from += PROFILES_PAGE) {
    const { data, error } = await supabase
      .from('member_profiles')
      .select('discord_id::text, is_currently_boosting, premium_since, historical_boost_months')
      .order('discord_id')
      .range(from, from + PROFILES_PAGE - 1)
    if (error) throw new Error(error.message)
    profiles.push(...(data as unknown as BoostProfile[]))
    if (data.length < PROFILES_PAGE) break
  }

  const plan = planBoostSync(members, profiles, new Date(), listComplete)

  for (const batch of chunk(plan.writes, UPSERT_CHUNK)) {
    const { error } = await supabase.from('member_profiles').upsert(batch.map(w => w.row), { onConflict: 'discord_id' })
    if (error) {
      console.error('[Member Sync] Boost write failed:', error.message)
      summary.failed += batch.length
      continue
    }
    for (const w of batch) {
      summary[w.kind]++
      if (w.created) summary.profilesCreated++
    }
  }
  for (const batch of chunk(plan.defaults, UPSERT_CHUNK)) {
    const { error } = await supabase.from('member_profiles').upsert(batch, { onConflict: 'discord_id', ignoreDuplicates: true })
    if (error) {
      console.error('[Member Sync] Profile create failed:', error.message)
      summary.failed += batch.length
    } else {
      summary.profilesCreated += batch.length
    }
  }
  console.log(`[Member Sync] Boosts: ${JSON.stringify(summary)}`)
  return summary
}

export default defineEventHandler(async (event) => {
  // Same guard as the other cron endpoints: no secret configured = nobody may run it
  const authHeader = getHeader(event, 'authorization')
  const cronSecret = process.env.CRON_SECRET
  if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
    throw createError({ statusCode: 401, statusMessage: 'Unauthorized' })
  }

  const botToken = process.env.DISCORD_BOT_TOKEN
  const guildId = process.env.DISCORD_GUILD_ID
  const supabaseUrl = process.env.SUPABASE_URL
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY

  if (!botToken || !guildId || !supabaseUrl || !supabaseKey) {
    throw createError({ statusCode: 500, statusMessage: 'Missing essential environment variables' })
  }

  const supabase = createClient(supabaseUrl, supabaseKey, { auth: { persistSession: false } })
  const runStart = new Date().toISOString()

  // 1. Read the whole member list, 1000 per page
  const { members, complete: listComplete } = await collectMembers(async (after): Promise<MemberPage> => {
    const url = new URL(`${DISCORD_API}/guilds/${guildId}/members`)
    url.searchParams.set('limit', String(MEMBERS_PAGE_SIZE))
    if (after !== '0') url.searchParams.set('after', after)

    const res = await discordRequest(url.toString(), botToken)
    if (!res || !res.ok) {
      if (res) console.error(`[Member Sync] Member list failed: HTTP ${res.status}`)
      return { ok: false }
    }
    const page = await res.json().catch(() => null)
    return Array.isArray(page) ? { ok: true, members: page } : { ok: false }
  })

  // 2. Upsert everyone we saw. joined_at is only sent when Discord gave it. A batch must not mix rows
  //    with and without the key (missing keys would be written as null), so the two kinds go in separate batches.
  let complete = listComplete
  let upserted = 0
  const allRows = members.map(m => toUserRow(m, runStart))
  const batches = [allRows.filter(r => r.joined_at), allRows.filter(r => !r.joined_at)]
  const chunks = batches.flatMap(rows =>
    Array.from({ length: Math.ceil(rows.length / UPSERT_CHUNK) }, (_, i) => rows.slice(i * UPSERT_CHUNK, (i + 1) * UPSERT_CHUNK)))
  for (const chunk of chunks) {
    const { error } = await supabase.from('discord_users').upsert(chunk, { onConflict: 'discord_id' })
    if (error) {
      console.error('[Member Sync] Upsert failed:', error.message)
      complete = false
      break
    }
    upserted += chunk.length
  }

  // 2b. Boost state. Needs every member row to exist (foreign key), so only after a fully successful upsert.
  //     A streak is ended for an absent member only when the list was read completely.
  let boosts: BoostSummary | null = null
  if (upserted === allRows.length) {
    try {
      boosts = await syncBoosts(supabase, members, listComplete)
    } catch (err) {
      console.error('[Member Sync] Boost sync failed:', err instanceof Error ? err.message : 'error')
    }
  }

  // 3. Whoever this run did not see has left. Only conclude that from a complete list. Rows are never deleted.
  let markedLeft = 0
  if (complete) {
    const { error, count } = await supabase
      .from('discord_users')
      .update({ in_guild: false }, { count: 'exact' })
      .eq('in_guild', true)
      .lt('synced_at', runStart)
    if (error) {
      console.error('[Member Sync] Mark-left failed:', error.message)
      complete = false
    } else {
      markedLeft = count ?? 0
    }
  }

  // 4. Member count channel: only from a complete list, and only when both IDs are configured
  let roleCount: number | null = null
  let renamed = false
  const countRoleId = process.env.COUNT_ROLE_ID
  const countChannelId = process.env.COUNT_CHANNEL_ID
  if (complete && countRoleId && countChannelId) {
    roleCount = countRole(members, countRoleId)
    const target = countChannelName(roleCount)

    const current = await discordRequest(`${DISCORD_API}/channels/${countChannelId}`, botToken)
    if (current?.ok) {
      const channel = await current.json().catch(() => null)
      if (channel && needsRename(channel.name, target)) {
        const patch = await discordRequest(`${DISCORD_API}/channels/${countChannelId}`, botToken, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: target })
        })
        renamed = !!patch?.ok
        if (!renamed) console.error(`[Member Sync] Rename failed: ${patch ? `HTTP ${patch.status}` : 'no response'}`)
      }
    } else {
      console.error(`[Member Sync] Channel read failed: ${current ? `HTTP ${current.status}` : 'no response'}`)
    }
  }

  // 5. Optional (?left=1, the daily run): refresh members who left, then members' own banners, by user ID. Last, so it never delays the steps above.
  let left: LeftPassSummary | null = null
  let banners: BannerPassSummary | null = null
  if (getQuery(event).left === '1') {
    try {
      left = await refreshLeftMembers(supabase, botToken)
    } catch {
      console.error('[Member Sync] Left pass crashed')
      left = { checked: 0, updated: 0, notFound: 0, failed: 0, skipped: 0 }
    }
    // Own banners, after the left pass. Same daily run, its own failure never fails the sync.
    try {
      banners = await refreshMemberBanners(supabase, botToken)
    } catch {
      console.error('[Member Sync] Banner pass crashed')
      banners = { checked: 0, updated: 0, notFound: 0, failed: 0, skipped: 0 }
    }
  }

  return { members: members.length, guildBanners: countGuildBanners(members), upserted, markedLeft, roleCount, renamed, complete, boosts, left, banners }
})
