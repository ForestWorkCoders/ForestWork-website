import { serverSupabaseServiceRole } from '#supabase/server'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const KINDS = ['penalty', 'report', 'news']

// A tournament's notices, oldest first. Optional ?kind=penalty|report|news.
// mahjong.posts is server-only (no API-role grants), hence the service role.
export default defineEventHandler(async (event) => {
  const tournamentId = getRouterParam(event, 'id')
  if (!tournamentId) {
    throw createError({ statusCode: 400, statusMessage: 'Missing tournament ID' })
  }

  const { kind } = getQuery(event)
  if (kind !== undefined && !(typeof kind === 'string' && KINDS.includes(kind))) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid kind' })
  }

  // Not a UUID: no such tournament, and the column would reject it
  if (!UUID.test(tournamentId)) return []

  let query = serverSupabaseServiceRole(event)
    .schema('mahjong')
    .from('posts')
    .select('id, kind, published_on, title, content_url')
    .eq('tournament_id', tournamentId)
  if (kind) query = query.eq('kind', kind)

  const { data, error } = await query.order('published_on', { ascending: true })
  if (error) {
    console.error('Supabase Error:', error)
    throw createError({ statusCode: 500, statusMessage: 'Failed to fetch posts' })
  }

  return data
})
