// GET /api/smp/:season/advancements : the season's advancement tree, the same for every visitor. No player data but counts.
import { serverSupabaseServiceRole } from '#supabase/server'
import { minecraftIconsBaseUrl, toSeasonNumber, toSeasonTree } from '../../../utils/minecraft'

export default defineEventHandler(async (event) => {
  const season = toSeasonNumber(getRouterParam(event, 'season'))
  if (!season) throw createError({ statusCode: 400, statusMessage: 'Invalid season' })

  const { data, error } = await serverSupabaseServiceRole(event).rpc('smp_season_tree', { p_season: season })
  if (error) {
    console.error('[SMP Advancements] query failed:', error.message)
    throw createError({ statusCode: 500, statusMessage: 'Could not load the advancements' })
  }
  const tree = toSeasonTree(data)
  if (!tree.nodes.length) throw createError({ statusCode: 404, statusMessage: 'Season has no advancements' })

  setHeader(event, 'Cache-Control', 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800')
  return { iconBase: minecraftIconsBaseUrl(useRuntimeConfig(event).minecraftIconsBaseUrl, process.env.SUPABASE_URL), ...tree }
})
