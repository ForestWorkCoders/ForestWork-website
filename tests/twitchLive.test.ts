// Run with: pnpm test  (node's built-in test runner)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { memberLiveStatus, NOT_LIVE, streamStatus } from '../server/utils/twitchLive.ts'
import type { MemberDb } from '../server/utils/memberProfile.ts'
import type { ApiResult, TwitchApi } from '../server/utils/twitchWatch.ts'

console.error = () => {} // the failure cases log on purpose

const ID = '1465040547584212994'
type Row = Record<string, unknown>
const row = (extra: Row = {}): Row => ({
  discord_id: ID, provider: 'twitch', provider_account_id: '42', name: 'moss', show_on_profile: true,
  creator_since: '2026-01-01T00:00:00Z', channel: null, activity_checked_at: null, ...extra
})

function fakeDb(links: Row[], overrides: Row[] = [], fail?: string): MemberDb {
  return {
    schema: () => null,
    from(table: string) {
      const eq: [string, unknown][] = []
      const all = table === 'member_linked_accounts' ? links : overrides
      const q = {
        select: () => q,
        in: () => q,
        eq(c: string, v: unknown) {
          eq.push([c, v])
          return q
        },
        then: (ok: (r: unknown) => unknown) => ok(table === fail
          ? { data: null, error: new Error('boom') }
          : { data: all.filter(r => eq.every(([c, v]) => r[c] === v)), error: null })
      }
      return q
    }
  }
}

const LIVE = { live: true, title: 'Building moss', started_at: '2026-12-31T10:00:00Z' }

async function asks(links: Row[], overrides: Row[] = [], fail?: string) {
  const asked: string[] = []
  const status = await memberLiveStatus(fakeDb(links, overrides, fail), ID, async (accountId) => {
    asked.push(accountId)
    return LIVE
  })
  return { status, asked }
}

const override = (setting: string): Row => ({ provider: 'twitch', provider_account_id: '42', setting })

test('asks Twitch only for a channel that has a card', async () => {
  assert.deepEqual(await asks([row()]), { status: LIVE, asked: ['42'] })
  assert.deepEqual(await asks([row({ creator_since: null })], [override('on')]), { status: LIVE, asked: ['42'] })
  const noCard: [string, Row[], Row[]][] = [
    ['no link', [], []],
    ['hidden', [row({ show_on_profile: false })], []],
    ['override off', [row()], [override('off')]],
    ['not yet a creator', [row({ creator_since: null })], []],
    ['checked but gone', [row({ activity_checked_at: '2026-01-01T00:00:00Z' })], []]
  ]
  for (const [label, links, overrides] of noCard) {
    assert.deepEqual(await asks(links, overrides), { status: NOT_LIVE, asked: [] }, label)
  }
})

test('a failed query is not live and Twitch is not asked', async () => {
  for (const table of ['member_linked_accounts', 'creator_overrides']) {
    assert.deepEqual(await asks([row()], [], table), { status: NOT_LIVE, asked: [] }, table)
  }
})

const api = (answer: () => ApiResult): TwitchApi => ({ get: async () => answer() })
const stream = { user_id: '42', type: 'live', title: LIVE.title, started_at: LIVE.started_at, user_login: 'moss', id: '7' }

test('maps a live stream to exactly live, title, started_at', async () => {
  const calls: unknown[] = []
  const status = await streamStatus({
    get: async (...args) => {
      calls.push(args)
      return { status: 200, body: { data: [stream] } }
    }
  }, '42')
  assert.deepEqual(status, LIVE)
  assert.deepEqual(Object.keys(status), ['live', 'title', 'started_at'])
  assert.deepEqual(Object.keys(NOT_LIVE), ['live', 'title', 'started_at'])
  assert.deepEqual(calls, [['/streams', [['user_id', '42'], ['type', 'live']]]])
})

test('every other answer is not live and nothing throws', async () => {
  const answers: [string, () => ApiResult][] = [
    ['offline', () => ({ status: 200, body: { data: [] } })],
    ['another account', () => ({ status: 200, body: { data: [{ ...stream, user_id: '43' }] } })],
    ['bad body', () => ({ status: 200, body: null })],
    ['500', () => ({ status: 500, body: { data: [stream] } })],
    ['429', () => ({ status: 429, body: null })],
    ['throw', () => { throw new Error('network') }]
  ]
  for (const [label, answer] of answers) assert.deepEqual(await streamStatus(api(answer), '42'), NOT_LIVE, label)
})
