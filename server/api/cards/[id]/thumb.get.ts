// GET /api/cards/:id/thumb : 300x525 WebP of a card's art. The source URL comes only from the cards row and the
// configured base URL, never from the request; the ?v= query is just a cache key (cards.updated_at).
import { serverSupabaseServiceRole } from '#supabase/server'
import { cardImageUrl, cardsBaseUrl, isCardId } from '../../../utils/cards'

const MAX_BYTES = 5 * 1024 * 1024
const NO_STORE = 'public, max-age=0, s-maxage=0'

export default defineEventHandler(async (event) => {
  setHeader(event, 'Cache-Control', NO_STORE) // overwritten on success only
  const id = getRouterParam(event, 'id')
  if (!isCardId(id)) throw createError({ statusCode: 400, statusMessage: 'Invalid card id' })

  const { data, error } = await serverSupabaseServiceRole(event).from('cards').select('image_path').eq('id', id).maybeSingle()
  if (error) {
    console.error('[Card Thumb] query failed:', error.message)
    throw createError({ statusCode: 500, statusMessage: 'Could not load the card' })
  }
  if (!data) throw createError({ statusCode: 404, statusMessage: 'Card not found' })

  const base = cardsBaseUrl(useRuntimeConfig(event).cardsBaseUrl, process.env.SUPABASE_URL)
  const res = await fetch(cardImageUrl(base, data.image_path), { signal: AbortSignal.timeout(8000) }).catch(() => null)
  const size = Number(res?.headers.get('content-length') ?? 0)
  if (!res?.ok || size > MAX_BYTES) throw createError({ statusCode: 502, statusMessage: 'Card art unavailable' })
  const original = Buffer.from(await res.arrayBuffer())
  if (original.length > MAX_BYTES) throw createError({ statusCode: 502, statusMessage: 'Card art too large' })

  // Imported here, not at the top: only this route pays for loading the native module
  const { default: sharp } = await import('sharp')
  const thumb = await sharp(original).resize(300, 525).webp({ quality: 80 }).toBuffer().catch(() => null)
  if (!thumb) throw createError({ statusCode: 502, statusMessage: 'Card art unreadable' })

  setHeader(event, 'Content-Type', 'image/webp')
  setHeader(event, 'Cache-Control', 'public, max-age=31536000, s-maxage=31536000, immutable')
  return thumb
})
