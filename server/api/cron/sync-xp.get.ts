// server/api/cron/sync-xp.get.ts
// Hourly (GitHub Actions "Cron" workflow): writes the automatic XP awards (regular Mahjong Soul tournaments,
// CTF solves). All logic lives in public.sync_xp_awards(); it is idempotent, so a repeated or overlapping call is harmless.
import { createClient } from '@supabase/supabase-js'

export default defineEventHandler(async (event) => {
  // Same guard as the other cron endpoints: no secret configured = nobody may run it
  const authHeader = getHeader(event, 'authorization')
  const cronSecret = process.env.CRON_SECRET
  if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
    throw createError({ statusCode: 401, statusMessage: 'Unauthorized' })
  }

  const supabaseUrl = process.env.SUPABASE_URL
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!supabaseUrl || !supabaseKey) {
    throw createError({ statusCode: 500, statusMessage: 'Missing essential environment variables' })
  }

  const supabase = createClient(supabaseUrl, supabaseKey, { auth: { persistSession: false } })
  const { data, error } = await supabase.rpc('sync_xp_awards')
  if (error) {
    console.error('[XP Sync] sync_xp_awards failed:', error.message)
    throw createError({ statusCode: 500, statusMessage: 'XP sync failed' })
  }
  console.log(`[XP Sync] ${JSON.stringify(data)}`)
  return data
})
