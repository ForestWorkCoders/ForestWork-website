// server/utils/supabase.ts
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '~/types/database.types'

let cachedClient: SupabaseClient<Database> | null = null

/**
 * 斯巴達式後端全權 Supabase 客戶端 (零依賴 event，零 Cookie 負擔)
 */
export function getSupabase(): SupabaseClient<Database> {
  if (!cachedClient) {
    cachedClient = createClient<Database>(
      process.env.SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
      { auth: { persistSession: false } }
    )
  }
  return cachedClient
}
