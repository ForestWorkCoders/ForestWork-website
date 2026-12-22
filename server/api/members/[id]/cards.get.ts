// GET /api/members/:id/cards : the cards a member owns, one entry per card at its best finish, with the copy count.
// Unowned cards are never returned. Public data, like the profile.
import { serverSupabaseServiceRole } from '#supabase/server'
import { isMemberId } from '../../../utils/memberProfile'
import { cardsBaseUrl, toOwnedCard, type OwnedCardRow } from '../../../utils/cards'

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id')
  if (!isMemberId(id)) throw createError({ statusCode: 400, statusMessage: 'Invalid member id' })

  const db = serverSupabaseServiceRole(event)
  // The ID stays a string: real IDs are above 2^53 and a number would round. The types say number, PostgREST casts the text.
  const discordId = id as unknown as number
  const [user, cards] = await Promise.all([
    db.from('discord_users').select('discord_id').eq('discord_id', discordId).maybeSingle(),
    db.rpc('member_cards', { p_discord_id: discordId })
  ])
  const error = user.error ?? cards.error
  if (error) {
    console.error('[Member Cards] query failed:', error.message)
    throw createError({ statusCode: 500, statusMessage: 'Could not load the cards' })
  }
  if (!user.data) throw createError({ statusCode: 404, statusMessage: 'Member not found' })

  setHeader(event, 'Cache-Control', 'public, max-age=30, s-maxage=60, stale-while-revalidate=120')
  const base = cardsBaseUrl(useRuntimeConfig(event).cardsBaseUrl, process.env.SUPABASE_URL)
  return (cards.data as OwnedCardRow[]).map(row => toOwnedCard(row, base))
})
