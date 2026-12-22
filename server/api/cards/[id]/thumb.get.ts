// GET /api/cards/:id/thumb : 300x525 WebP of a card's art. The source URL comes only from the cards row and the
// configured base URL, never from the request. ?v= is cards.updated_at as a cache key; any other v is redirected
// to the canonical URL before any fetch, so a crafted v cannot fill the CDN with copies or trigger upstream work.
import type { H3Event } from 'h3'
import { serverSupabaseServiceRole } from '#supabase/server'
import { cardImageUrl, cardThumbUrl, cardsBaseUrl, isCardId, thumbVersion } from '../../../utils/cards'

const MAX_BYTES = 5 * 1024 * 1024
const NO_STORE = 'public, max-age=0, s-maxage=0'

/** Body bytes, or null once they pass MAX_BYTES (checked while reading, so a missing content-length cannot bypass the cap). */
async function readCapped(res: Response): Promise<Buffer | null> {
  const chunks: Uint8Array[] = []
  let total = 0
  for await (const chunk of res.body ?? []) {
    total += chunk.length
    if (total > MAX_BYTES) return null
    chunks.push(chunk)
  }
  return Buffer.concat(chunks)
}

/** The card's image_path and updated_at, or a 404 / 500 */
async function loadCard(event: H3Event, id: string) {
  const { data, error } = await serverSupabaseServiceRole(event).from('cards').select('image_path, updated_at').eq('id', id).maybeSingle()
  if (error) {
    console.error('[Card Thumb] query failed:', error.message)
    throw createError({ statusCode: 500, statusMessage: 'Could not load the card' })
  }
  if (!data) throw createError({ statusCode: 404, statusMessage: 'Card not found' })
  return data
}

/** The original art bytes, or a 502. Upstream redirects are refused and the body is capped. */
async function fetchOriginal(url: string): Promise<Buffer> {
  const res = await fetch(url, { signal: AbortSignal.timeout(8000), redirect: 'error' }).catch(() => null)
  const size = Number(res?.headers.get('content-length') ?? 0)
  if (!res?.ok || size > MAX_BYTES) throw createError({ statusCode: 502, statusMessage: 'Card art unavailable' })
  const original = await readCapped(res)
  if (!original) throw createError({ statusCode: 502, statusMessage: 'Card art too large' })
  return original
}

async function makeThumb(original: Buffer): Promise<Buffer> {
  // Imported here, not at the top: only this route pays for loading the native module
  const { default: sharp } = await import('sharp')
  const thumb = await sharp(original).resize(300, 525).webp({ quality: 80 }).toBuffer().catch(() => null)
  if (!thumb) throw createError({ statusCode: 502, statusMessage: 'Card art unreadable' })
  return thumb
}

export default defineEventHandler(async (event) => {
  setHeader(event, 'Cache-Control', NO_STORE) // overwritten on success only
  const id = getRouterParam(event, 'id')
  if (!isCardId(id)) throw createError({ statusCode: 400, statusMessage: 'Invalid card id' })

  const card = await loadCard(event, id)
  if (getQuery(event).v !== thumbVersion(card.updated_at)) {
    setHeader(event, 'Cache-Control', 'public, s-maxage=60')
    return sendRedirect(event, cardThumbUrl(id, card.updated_at), 302)
  }

  const base = cardsBaseUrl(useRuntimeConfig(event).cardsBaseUrl, process.env.SUPABASE_URL)
  const thumb = await makeThumb(await fetchOriginal(cardImageUrl(base, card.image_path)))
  setHeader(event, 'Content-Type', 'image/webp')
  setHeader(event, 'Cache-Control', 'public, max-age=31536000, s-maxage=31536000, immutable')
  return thumb
})
