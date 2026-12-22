// Run with: pnpm test  (node's built-in test runner)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cardImageUrl, cardThumbUrl, cardsBaseUrl, isCardId, thumbVersion, toOwnedCard } from '../server/utils/cards.ts'

const SB = 'https://abc.supabase.co/'

test('cardsBaseUrl: defaults to the public bucket of the Supabase URL; a configured value wins; no trailing slash', () => {
  assert.equal(cardsBaseUrl('', SB), 'https://abc.supabase.co/storage/v1/object/public/cards')
  assert.equal(cardsBaseUrl(undefined, 'http://127.0.0.1:54421'), 'http://127.0.0.1:54421/storage/v1/object/public/cards')
  assert.equal(cardsBaseUrl('https://cdn.example.org/cards/', SB), 'https://cdn.example.org/cards')
})

test('cardImageUrl: every path segment is encoded, slashes between segments stay', () => {
  assert.equal(cardImageUrl('https://x/cards', 'a b/c#d?.png'), 'https://x/cards/a%20b/c%23d%3F.png')
  assert.equal(cardImageUrl('https://x/cards', 'a é.png'), 'https://x/cards/a%20%C3%A9.png')
})

test('cardThumbUrl: the version is the updated_at epoch, so new art means a new URL', () => {
  assert.equal(cardThumbUrl('poal', '2026-12-01T00:00:00+00:00'), '/api/cards/poal/thumb?v=1796083200000')
  assert.notEqual(cardThumbUrl('poal', '2026-12-02T00:00:00Z'), cardThumbUrl('poal', '2026-12-01T00:00:00Z'))
})

test('thumbVersion: the epoch string the route compares ?v= with; the URL carries exactly it', () => {
  assert.equal(thumbVersion('2026-12-01T00:00:00Z'), '1796083200000')
  assert.equal(thumbVersion('garbage'), '0')
  assert.ok(cardThumbUrl('poal', '2026-12-01T00:00:00Z').endsWith(`?v=${thumbVersion('2026-12-01T00:00:00Z')}`))
})

test('isCardId: lower-case slug only', () => {
  for (const ok of ['poal', 'gamescom-2026', '0a']) assert.ok(isCardId(ok), ok)
  for (const bad of ['', 'Poal', '-a', 'a_b', 'a/b', '..', 'a'.repeat(65), 5, undefined]) assert.ok(!isCardId(bad), String(bad))
})

test('toOwnedCard: renames the row fields and builds both URLs', () => {
  const card = toOwnedCard({ id: 'poal', title: 'Poal', kind: 'upgradable', image_path: 'poal.png', sort_order: 3, updated_at: '2026-12-01T00:00:00Z', finish: 'gold', copies: 2 }, 'https://x/cards')
  assert.deepEqual(card, { id: 'poal', title: 'Poal', kind: 'upgradable', sortOrder: 3, finish: 'gold', count: 2, imageUrl: 'https://x/cards/poal.png', thumbUrl: '/api/cards/poal/thumb?v=1796083200000' })
})
