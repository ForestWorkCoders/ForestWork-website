// Run with: pnpm test  (node's built-in test runner)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CLAIM_STATUSES, claimHttpStatus, claimPoints, getClaimStatus, toClaimView, type ClaimDb } from '../server/utils/streamelementsClaim.ts'

const row = (status: string, coins: unknown = 120, balance: unknown = 130) => [{ status, row_id: 7, coins, balance }]
const fake = (data: unknown, error: { message: string } | null = null) => {
  const calls: [string, Record<string, unknown>][] = []
  const db: ClaimDb = { rpc: async (fn, args) => (calls.push([fn, args]), { data, error }) }
  return { db, calls }
}

test('toClaimView: keeps status, coins and balance, drops the row id', () => {
  assert.deepEqual(toClaimView(row('claimed')), { status: 'claimed', coins: 120, balance: 130 })
  assert.deepEqual(toClaimView({ status: 'no_match', coins: null, balance: 5 }), { status: 'no_match', coins: null, balance: 5 })
})

test('toClaimView: a missing row or an unknown status is a bug and throws', () => {
  for (const bad of [[], null, undefined, row('bonus'), [{ coins: 1 }], 'claimed']) assert.throws(() => toClaimView(bad), /unexpected/, String(bad))
})

test('toClaimView: a non-integer number is dropped, not forwarded', () => {
  assert.deepEqual(toClaimView(row('claimable', '120', 1.5)), { status: 'claimable', coins: null, balance: null })
})

test('claimHttpStatus: every state has one answer; a repeat claim is 200, not an error', () => {
  const codes = Object.fromEntries(CLAIM_STATUSES.map(s => [s, claimHttpStatus(s)]))
  assert.deepEqual(codes, { claimable: 200, claimed: 200, already_claimed: 200, no_link: 403, no_match: 404, conflict: 409 })
})

test('claimPoints and getClaimStatus: call the right function with only the member id', async () => {
  const a = fake(row('claimed'))
  assert.equal((await claimPoints(a.db, '900000000000000001')).status, 'claimed')
  assert.deepEqual(a.calls, [['claim_streamelements_points', { p_discord_id: '900000000000000001' }]])
  const b = fake(row('claimable'))
  await getClaimStatus(b.db, '900000000000000001')
  assert.equal(b.calls[0]![0], 'streamelements_claim_status')
})

test('a database error throws with its message', async () => {
  await assert.rejects(claimPoints(fake(null, { message: 'boom' }).db, '1'), /boom/)
})
