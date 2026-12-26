// Daily (pg_cron fw-creator-activity, 20261225140100_creator_activity_schedule.sql): which linked Twitch channels are
// active, and which count as creators (#500). Safe to run again: live days are a set of dates, the rest is overwritten.
import { createClient } from '@supabase/supabase-js'
import { createTwitchApi } from '../../utils/twitchWatch'
import { supabaseActivityDb, syncActivity } from '../../utils/creatorActivity'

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

  const db = supabaseActivityDb(createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } }))
  try {
    const api = createTwitchApi({ clientId: TWITCH_CLIENT_ID, clientSecret: TWITCH_CLIENT_SECRET })
    const summary = await syncActivity(api, db, Date.now(), msg => console.warn(`[Creator Activity] ${msg}`))
    console.log(`[Creator Activity] ${JSON.stringify(summary)}`)
    return summary
  } catch (err) {
    console.error('[Creator Activity] sync failed:', err instanceof Error ? err.message : 'error')
    throw createError({ statusCode: 500, statusMessage: 'Creator activity sync failed' })
  }
})
