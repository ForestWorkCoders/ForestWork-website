// Run with: pnpm test  (node's built-in test runner)
import { mock, test } from 'node:test'
import assert from 'node:assert/strict'
import { fetchCape, parseCape, toMinecraftAccounts, withCapes } from '../server/utils/minecraft.ts'

const uuid = (n: number) => `00000000-0000-4000-8000-00000000000${n}`
const season = {
  season: 1, mc_version: '1.17.1', pack_version: '1.12.4', started_on: '2021-09-10', ended_on: '2021-11-27',
  play_time_hours: 123.5, mob_kills: 4567, player_kills: 8, deaths: 42, sprint_km: 321, walk_km: 210, elytra_km: 0,
  swim_km: 1.5, boat_km: 2, horse_km: 3, pig_km: 0, minecart_km: 4, crouch_km: 5,
  villager_trades: 6, jumps: 7, fish_caught: 8,
  ender_dragon_kills: 1, wither_kills: 2, elder_guardian_kills: 0, warden_kills: null,
  mined_diamond: 1, mined_iron: 2, mined_gold: 3, mined_coal: 4, mined_ancient_debris: 5,
  advancements_earned: 2, advancements_total: 3
}

test('toMinecraftAccounts: maps every field, numbers from strings and junk coerced', () => {
  const raw = { ...season, play_time_hours: '123.50', mob_kills: '4567', walk_km: '210.00', elytra_km: null, mc_version: '', ended_on: 5, deaths: 'x' }
  assert.deepEqual(toMinecraftAccounts([{ uuid: uuid(1), name: 'A', smp: [raw] }]), [
    { uuid: uuid(1), name: 'A', smp: [{ ...season, mc_version: null, ended_on: null, deaths: 0 }] }
  ])
})

test('toMinecraftAccounts: a missing or null figure stays null, never 0', () => {
  const { swim_km: _, ...noSwim } = season
  const [out] = toMinecraftAccounts([{ uuid: uuid(1), smp: [{ ...noSwim, jumps: null, fish_caught: '0' }] }])
  const s = out!.smp[0]!
  assert.deepEqual([s.swim_km, s.jumps, s.warden_kills, s.fish_caught], [null, null, null, 0])
})

test('toMinecraftAccounts: unknown keys and any discord_id are dropped', () => {
  const out = toMinecraftAccounts([{ uuid: uuid(1), name: 'A', discord_id: '900000000000000001', secret: 'x', smp: [{ ...season, discord_id: '900000000000000001', xp_level: 7 }] }])
  assert.deepEqual(out, [{ uuid: uuid(1), name: 'A', smp: [season] }])
})

test('toMinecraftAccounts: empty or junk input gives no accounts', () => {
  for (const bad of [[], null, undefined, {}, 'x', [null, 5, { name: 'no uuid' }]]) assert.deepEqual(toMinecraftAccounts(bad), [])
})

test('toMinecraftAccounts: two accounts keep their order', () => {
  const out = toMinecraftAccounts([{ uuid: uuid(2), name: 'B', smp: [] }, { uuid: uuid(1), name: 'A', smp: [] }])
  assert.deepEqual(out.map(a => a.name), ['B', 'A'])
})

const encoded = (text: string) => ({ properties: [{ name: 'textures', value: text }] })
const profile = (textures: object) => encoded(btoa(JSON.stringify({ textures })))
const capeAt = (url: string) => profile({ CAPE: { url } })
const CAPE = 'https://textures.minecraft.net/texture/abc'

test('parseCape: the cape URL, always https', () => {
  assert.equal(parseCape(capeAt('http://textures.minecraft.net/texture/abc')), CAPE)
  assert.equal(parseCape(capeAt(CAPE)), CAPE)
})

test('parseCape: no cape, another host or another protocol gives null', () => {
  assert.equal(parseCape(profile({ SKIN: { url: CAPE } })), null)
  for (const url of ['http://example.com/texture/abc', 'https://textures.minecraft.net.evil.com/texture/abc', 'ftp://textures.minecraft.net/texture/abc'])
    assert.equal(parseCape(capeAt(url)), null, url)
})

test('parseCape: a malformed profile throws', () => {
  for (const bad of [null, {}, { properties: [] }, encoded('%%%'), encoded(btoa('{not json')), encoded(btoa('{}'))])
    assert.throws(() => parseCape(bad), JSON.stringify(bad))
})

test('fetchCape: asks for the undashed uuid and throws unless the answer is 200', async () => {
  let status = 200
  const fetched = mock.method(globalThis, 'fetch', async () => new Response(status === 204 ? null : JSON.stringify(capeAt(CAPE)), { status }))
  try {
    assert.equal(await fetchCape(uuid(1)), CAPE)
    assert.equal(fetched.mock.calls[0]!.arguments[0], 'https://sessionserver.mojang.com/session/minecraft/profile/00000000000040008000000000000001')
    for (status of [204, 429]) await assert.rejects(fetchCape(uuid(1)), new RegExp(String(status)))
  } finally {
    fetched.mock.restore()
  }
})

test('withCapes: a failed lookup gives no cape, the stats are still returned, the order is kept', async () => {
  const warned = mock.method(console, 'warn', () => {})
  const accounts = toMinecraftAccounts([{ uuid: uuid(2), name: 'B', smp: [season] }, { uuid: uuid(1), name: 'A', smp: [] }])
  try {
    const out = await withCapes(accounts, async (id) => {
      if (id === uuid(2)) throw new Error('429')
      return CAPE
    })
    assert.deepEqual(out, [{ uuid: uuid(2), name: 'B', smp: [season], cape: null }, { uuid: uuid(1), name: 'A', smp: [], cape: CAPE }])
    assert.equal(warned.mock.callCount(), 1)
  } finally {
    warned.mock.restore()
  }
})
