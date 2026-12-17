// The retired sanma stats page (WL35, #447). Links shared on Discord and elsewhere keep working:
// ?player=<Mahjong Soul account id> goes to that member's profile (Mahjong tab), anything else to the Mahjong home page.
import { getQuery, sendRedirect } from 'h3'
import { sanmaRedirect } from '~~/server/utils/mahjongDiscordLink'
import { fetchDiscordIds } from '~~/server/utils/mahjongPlayer'

export default defineEventHandler(async (event) => {
  const player = getQuery(event).player
  const { to, status } = await sanmaRedirect(String(Array.isArray(player) ? player[0] : player ?? '').trim(), id => fetchDiscordIds([id]))
  return sendRedirect(event, to, status)
})
