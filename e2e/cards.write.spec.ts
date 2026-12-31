// Member cards API on the local stack (WL37a, #467). Reads the seeded awards (supabase/seed/60_cards.sql) and uploads one
// real 600x1050 PNG to the LOCAL `cards` bucket (a write, so this runs only via `pnpm e2e:local`, which passes the local URL and key).
// ember_fox owns: souvenir (gold), Ember Card x2 (holo + gold: the best finish by rank is gold, not the alphabetical max holo), Moss Card x1 (plain). Nobody owns e2e-unowned.
import sharp from 'sharp'
import type { APIRequestContext } from '@playwright/test'
import { test, expect } from './write-fixtures'
import { MEMBERS } from './session'

const cards = (id: string) => `/api/members/${id}/cards`
/** Canonical thumb URL of a card, as the member's cards route emits it */
async function thumbPath(request: APIRequestContext, cardId: string): Promise<string> {
  const list = await (await request.get(cards(MEMBERS.ember.id))).json()
  return list.find((c: { id: string }) => c.id === cardId).thumbUrl
}

test.describe('member cards (writes: bucket upload)', () => {
  test.beforeAll(async () => {
    const [url, key] = [process.env.E2E_SUPABASE_URL, process.env.E2E_SUPABASE_SECRET_KEY]
    test.skip(!url || !key, 'E2E_SUPABASE_URL / E2E_SUPABASE_SECRET_KEY are set by pnpm e2e:local')
    const png = await sharp({ create: { width: 600, height: 1050, channels: 3, background: '#2d6a4f' } }).png().toBuffer()
    const res = await fetch(`${url}/storage/v1/object/cards/e2e-ember.png`, {
      method: 'POST',
      headers: { 'authorization': `Bearer ${key}`, 'apikey': key!, 'content-type': 'image/png', 'x-upsert': 'true' },
      body: png
    })
    expect(res.ok, await res.text()).toBe(true)
  })

  test('CRD-01 the owned cards come back at their best finish with copy counts, souvenirs first, then sort_order', async ({ request }) => {
    const res = await request.get(cards(MEMBERS.ember.id))
    expect(res.status()).toBe(200)
    expect(res.headers()['cache-control']).toContain('s-maxage=60')
    const list = await res.json()
    expect(list.map((c: { id: string }) => c.id)).toEqual(['e2e-souvenir', 'e2e-moss', 'e2e-ember'])
    expect(list.map((c: { finish: string, count: number }) => [c.finish, c.count])).toEqual([['gold', 1], ['plain', 1], ['gold', 2]])
    expect(list[2]).toMatchObject({ title: 'Ember Card', kind: 'upgradable', sortOrder: 20, imageUrl: expect.stringMatching(/\/storage\/v1\/object\/public\/cards\/e2e-ember\.png$/), thumbUrl: expect.stringMatching(/^\/api\/cards\/e2e-ember\/thumb\?v=\d+$/) })
  })

  test('CRD-07 a souvenir award must carry the card fixed finish (trigger, SQLSTATE P0001)', async () => {
    const url = `${process.env.E2E_SUPABASE_URL}/rest/v1/card_awards`
    const key = process.env.E2E_SUPABASE_SECRET_KEY!
    const headers = { 'authorization': `Bearer ${key}`, 'apikey': key, 'content-type': 'application/json', 'prefer': 'return=representation' }
    const award = (finish: string) => fetch(url, { method: 'POST', headers, body: JSON.stringify({ discord_id: MEMBERS.fern.id, card_id: 'e2e-souvenir', finish, reason: 'crd-07' }) })

    const bad = await award('plain')
    expect(bad.status).toBe(400)
    expect((await bad.json()).code).toBe('P0001')

    const ok = await award('gold') // also proves service_role can use the identity sequence
    expect(ok.status).toBe(201)
    const [{ id }] = await ok.json()
    await fetch(`${url}?id=eq.${id}`, { method: 'DELETE', headers }) // leave the seed as it was; fern owns no seeded card, so no parallel spec counts this one
  })

  test('CRD-02 a card the member does not own is not listed; a member with no cards gets an empty list', async ({ request }) => {
    expect(JSON.stringify(await (await request.get(cards(MEMBERS.ember.id))).json())).not.toContain('e2e-unowned')
    const none = await request.get(cards(MEMBERS.moss.id))
    expect(none.status()).toBe(200)
    expect(await none.json()).toEqual([])
  })

  test('CRD-03 a malformed id is 400, an unknown member is 404', async ({ request }) => {
    expect((await request.get(cards('abc'))).status()).toBe(400)
    expect((await request.get(cards('99999999999999999999'))).status()).toBe(400)
    expect((await request.get(cards('900000000000000077'))).status()).toBe(404)
  })

  test('CRD-04 the thumbnail is a 300x525 WebP cached for a year; an unknown or malformed card id is refused without long caching', async ({ request }) => {
    const res = await request.get(await thumbPath(request, 'e2e-ember'))
    expect(res.status()).toBe(200)
    expect(res.headers()['content-type']).toBe('image/webp')
    expect(res.headers()['cache-control']).toBe('public, max-age=31536000, s-maxage=31536000, immutable')
    const meta = await sharp(await res.body()).metadata()
    expect([meta.format, meta.width, meta.height]).toEqual(['webp', 300, 525])

    for (const [id, status] of [['no-such-card', 404], ['Bad_Id', 400], ['e2e-moss', 502]] as const) { // e2e-moss: a row, but no file in the bucket
      const bad = await request.get(id === 'e2e-moss' ? await thumbPath(request, id) : `/api/cards/${id}/thumb`)
      expect(bad.status(), id).toBe(status)
      expect(bad.headers()['cache-control'] ?? '', id).not.toContain('immutable')
    }
  })

  test('CRD-05 a wrong or missing v is a cacheable 302 to the canonical URL, with no upstream fetch', async ({ request }) => {
    const canonical = await thumbPath(request, 'e2e-moss') // e2e-moss has no file in the bucket: a fetch would be a 502
    for (const q of ['?v=1', '', '?v=1&v=2']) {
      const res = await request.get(`/api/cards/e2e-moss/thumb${q}`, { maxRedirects: 0 })
      expect(res.status(), q).toBe(302)
      expect(new URL(res.headers().location!, 'http://x').pathname + new URL(res.headers().location!, 'http://x').search, q).toBe(canonical)
      expect(res.headers()['cache-control'], q).toContain('s-maxage=60')
    }
    expect((await request.get(canonical, { maxRedirects: 0 })).status()).toBe(502)
  })

  test('CRD-06 cards.image_path refuses traversal, absolute, backslash and URL values', async () => {
    for (const image_path of ['../x.png', '/abs.png', 'a\\b.png', 'http://x/y.png', 'a/../b.png']) {
      const res = await fetch(`${process.env.E2E_SUPABASE_URL}/rest/v1/cards`, {
        method: 'POST',
        headers: { 'authorization': `Bearer ${process.env.E2E_SUPABASE_SECRET_KEY}`, 'apikey': process.env.E2E_SUPABASE_SECRET_KEY!, 'content-type': 'application/json' },
        body: JSON.stringify({ id: 'e2e-bad-path', title: 'Bad', kind: 'upgradable', image_path })
      })
      expect(res.status, image_path).toBe(400)
      expect((await res.json()).code, image_path).toBe('23514')
    }
  })
})
