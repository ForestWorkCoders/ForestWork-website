// Member cards: URL helpers and the shape of an owned card. Pure, so tests can import it without Nitro.
// The art lives in the public bucket `cards`; the base URL is one config value (runtimeConfig.cardsBaseUrl,
// env NUXT_CARDS_BASE_URL) so a later move to another host changes nothing else.

export interface OwnedCardRow {
  id: string
  title: string
  kind: string
  image_path: string
  sort_order: number
  updated_at: string
  finish: string
  copies: number
}

export interface OwnedCard {
  id: string
  title: string
  kind: string
  sortOrder: number
  /** Best finish owned */
  finish: string
  /** All copies owned, whatever their finish */
  count: number
  imageUrl: string
  thumbUrl: string
}

/** The configured base, else the Supabase public bucket. No trailing slash. */
export function cardsBaseUrl(configured: string | undefined, supabaseUrl: string | undefined): string {
  const base = configured || `${(supabaseUrl ?? '').replace(/\/+$/, '')}/storage/v1/object/public/cards`
  return base.replace(/\/+$/, '')
}

/** Original art: base + path, each path segment encoded. */
export function cardImageUrl(base: string, path: string): string {
  return `${base}/${path.split('/').map(encodeURIComponent).join('/')}`
}

/** The `v` cache key of a thumbnail URL: the updated_at epoch. */
export const thumbVersion = (updatedAt: string): string => String(Date.parse(updatedAt) || 0)

/** Our resized thumbnail. `v` is a cache key: a new updated_at is a new URL; the route redirects any other `v` here. */
export function cardThumbUrl(id: string, updatedAt: string): string {
  return `/api/cards/${encodeURIComponent(id)}/thumb?v=${thumbVersion(updatedAt)}`
}

export function toOwnedCard(row: OwnedCardRow, base: string): OwnedCard {
  return {
    id: row.id,
    title: row.title,
    kind: row.kind,
    sortOrder: row.sort_order,
    finish: row.finish,
    count: row.copies,
    imageUrl: cardImageUrl(base, row.image_path),
    thumbUrl: cardThumbUrl(row.id, row.updated_at)
  }
}

/** Slug rule of cards.id (see the migration's CHECK) */
export const isCardId = (id: unknown): id is string => typeof id === 'string' && /^[a-z0-9][a-z0-9-]{0,63}$/.test(id)
