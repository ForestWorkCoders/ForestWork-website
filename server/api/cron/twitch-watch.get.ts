// server/api/cron/twitch-watch.get.ts
// Every 5 minutes (pg_cron fw-twitch-watch, 20261225130100_twitch_watch_schedule.sql): who is in a live partner's chat gets 林間幣 (#515).
// Idempotent per 5-minute slot (see record_twitch_watch), so a retry or an overlapping call is harmless.
import { createClient } from '@supabase/supabase-js'
import { createTwitchApi, pollPartners, supabaseWatchDb } from '../../utils/twitchWatch'

export default defineEventHandler(async (event) => {
  // Same guard as the other cron endpoints: no secret configured = nobody may run it
  const cronSecret = process.env.CRON_SECRET
  if (!cronSecret || getHeader(event, 'authorization') !== `Bearer ${cronSecret}`) {
    throw createError({ statusCode: 401, statusMessage: 'Unauthorized' })
  }

  const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, TWITCH_CLIENT_ID, TWITCH_CLIENT_SECRET } = process.env
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY || !TWITCH_CLIENT_ID || !TWITCH_CLIENT_SECRET) {
    throw createError({ statusCode: 500, statusMessage: 'Missing essential environment variables' })
  }

  const db = supabaseWatchDb(createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } }))
  try {
    const summary = await pollPartners(createTwitchApi({ clientId: TWITCH_CLIENT_ID, clientSecret: TWITCH_CLIENT_SECRET }), db, Date.now(), msg => console.warn(`[Twitch Watch] ${msg}`))
    console.log(`[Twitch Watch] ${JSON.stringify(summary)}`)
    return summary
  } catch (err) {
    console.error('[Twitch Watch] poll failed:', err instanceof Error ? err.message : 'error')
    throw createError({ statusCode: 500, statusMessage: 'Twitch watch poll failed' })
  }
})
