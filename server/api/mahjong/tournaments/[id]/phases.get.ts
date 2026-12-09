import { serverSupabaseClient } from '#supabase/server'
import type { Database } from '~/types/database.types'
import type { Phase } from '~/types/phases'
import { mahjongResults } from '~~/server/utils/mahjongResults'
import { buildPhases } from '~~/server/utils/mahjongPhaseView'

// Mahjong results as phases (WL2f). Every mahjong phase is an FFA league: one standings table per group
// (one group, or one per table when the phase lists `groups`), and the tables of each game as a round.

export default defineEventHandler(async (event): Promise<Phase[]> => {
    const id = getRouterParam(event, 'id')
    if (!id) throw createError({ statusCode: 400, statusMessage: '缺少賽事 ID' })

    const supabase = await serverSupabaseClient<Database>(event)
    const { format, config, data } = await mahjongResults(supabase, id)

    return buildPhases(format, config, data)
})
