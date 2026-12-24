// Run with: node --test tests/mahjongDiscordLink.test.ts
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { lookupDiscordIds, sanmaRedirect } from '../server/utils/mahjongDiscordLink.ts'

// A client whose query chain ends in the given result
type Client = Parameters<typeof lookupDiscordIds>[0]
const client = (result: { data: unknown, error: { message: string } | null }) =>
  ({ schema: () => ({ from: () => ({ select: () => ({ in: async () => result }) }) }) }) as unknown as Client // only the calls lookupDiscordIds makes

const BIG = '900000000000000001' // beyond Number.MAX_SAFE_INTEGER: must stay text

test('lookupDiscordIds: keeps the Discord ID as text, skips unlinked accounts', async () => {
  const m = await lookupDiscordIds(client({ data: [{ account_id: 10001, discord_id_str: BIG }, { account_id: 10003, discord_id_str: null }], error: null }), [10001, 10003])
  assert.deepEqual([...m], [[10001, BIG]])
})

test('lookupDiscordIds: no ids = no query', async () => {
  assert.equal((await lookupDiscordIds(null as unknown as Client, [])).size, 0)
})

test('lookupDiscordIds: a database error throws', async () => {
  await assert.rejects(lookupDiscordIds(client({ data: null, error: { message: 'boom' } }), [10001]), /boom/)
})

const found = async () => new Map([[10001, BIG]])

test('sanmaRedirect: a linked player goes to their profile, Mahjong tab (301)', async () => {
  assert.deepEqual(await sanmaRedirect('10001', found), { to: `/profiles/${BIG}?tab=mahjong`, status: 301 })
})

test('sanmaRedirect: unknown, missing, non-numeric and out-of-range ids go to the Mahjong home (302)', async () => {
  for (const raw of ['999', '', 'abc', '1e3', '-1', '2147483648', '99999999999']) {
    assert.deepEqual(await sanmaRedirect(raw, async () => new Map()), { to: '/games/mahjongsoul', status: 302 }, raw)
  }
})

test('sanmaRedirect: a failed lookup (mocked client returning an error) gives a 302 to the Mahjong home', async () => {
  const lookup = (id: number) => lookupDiscordIds(client({ data: null, error: { message: 'down' } }), [id])
  assert.deepEqual(await sanmaRedirect('10001', lookup), { to: '/games/mahjongsoul', status: 302 })
})
