// Run with: pnpm test  (node's built-in test runner)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { toMinecraftAccounts } from '../server/utils/minecraft.ts'

const uuid = (n: number) => `00000000-0000-4000-8000-00000000000${n}`
const season = {
  season: 1, mc_version: '1.17.1', pack_version: '1.12.4', started_on: '2021-09-10', ended_on: '2021-11-27',
  play_time_hours: 123.5, mob_kills: 4567, player_kills: 8, deaths: 42, sprint_km: 321, walk_km: 210, elytra_km: 0,
  mined_diamond: 1, mined_iron: 2, mined_gold: 3, mined_coal: 4, mined_ancient_debris: 5,
  advancements_earned: 2, advancements_total: 3
}

test('toMinecraftAccounts: maps every field, numbers from strings and junk coerced', () => {
  const raw = { ...season, play_time_hours: '123.50', mob_kills: '4567', walk_km: '210.00', elytra_km: null, mc_version: '', ended_on: 5, deaths: 'x' }
  assert.deepEqual(toMinecraftAccounts([{ uuid: uuid(1), name: 'A', smp: [raw] }]), [
    { uuid: uuid(1), name: 'A', smp: [{ ...season, mc_version: null, ended_on: null, deaths: 0 }] }
  ])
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
