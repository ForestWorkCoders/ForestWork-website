// Member cards API on the local stack (WL37a, #467). Reads the seeded awards (supabase/seed/60_cards.sql) and uploads one
// real 600x1050 PNG to the LOCAL `cards` bucket (a write, so this runs only via `pnpm e2e:local`, which passes the local URL and key).
// ember_fox owns: souvenir (gold), Ember Card x2 (holo + rainbow), Moss Card x1 (plain). Nobody owns e2e-unowned.
import sharp from 'sharp'
import { test, expect } from './write-fixtures'
import { MEMBERS } from './session'

const cards = (id: string) => `/api/members/${id}/cards`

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
    expect(list.map((c: { finish: string, count: number }) => [c.finish, c.count])).toEqual([['gold', 1], ['plain', 1], ['rainbow', 2]])
    expect(list[2]).toMatchObject({ title: 'Ember Card', kind: 'upgradable', sortOrder: 20, imageUrl: expect.stringMatching(/\/storage\/v1\/object\/public\/cards\/e2e-ember\.png$/), thumbUrl: expect.stringMatching(/^\/api\/cards\/e2e-ember\/thumb\?v=\d+$/) })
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
    const res = await request.get('/api/cards/e2e-ember/thumb?v=1')
    expect(res.status()).toBe(200)
    expect(res.headers()['content-type']).toBe('image/webp')
    expect(res.headers()['cache-control']).toBe('public, max-age=31536000, s-maxage=31536000, immutable')
    const meta = await sharp(await res.body()).metadata()
    expect([meta.format, meta.width, meta.height]).toEqual(['webp', 300, 525])

    for (const [id, status] of [['no-such-card', 404], ['Bad_Id', 400], ['e2e-moss', 502]] as const) { // e2e-moss: a row, but no file in the bucket
      const bad = await request.get(`/api/cards/${id}/thumb`)
      expect(bad.status(), id).toBe(status)
      expect(bad.headers()['cache-control'] ?? '', id).not.toContain('immutable')
    }
  })
})
