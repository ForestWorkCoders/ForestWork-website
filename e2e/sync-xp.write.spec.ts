// GET /api/cron/sync-xp on the local stack (WL26f, #446): the hourly XP job, called the way the pg_cron job calls it (bearer CRON_SECRET).
// WRITES public.member_xp_awards and the cached member_profiles.xp. Runs only via `pnpm e2e:local`, which hands both sides a random secret.
// The database's own schedule (fw-sync-* in pg_cron) stays paused locally: this spec is the only caller.
import { test, expect } from './write-fixtures'
import { MEMBERS } from './session'

const URL_ = '/api/cron/sync-xp'
const SEED_XP = 1200 // supabase/seed/10_members.sql: ember_fox's invented total, not the sum of any awards

test.describe('sync-xp cron (writes)', () => {
  test('SXP-01 no bearer, a wrong bearer or a bearer without the word Bearer: 401', async ({ playwright, baseURL }) => {
    for (const authorization of [undefined, 'Bearer wrong', process.env.E2E_CRON_SECRET!]) {
      const ctx = await playwright.request.newContext({ baseURL: baseURL!, extraHTTPHeaders: authorization ? { authorization } : {} })
      expect((await ctx.get(URL_)).status(), String(authorization && 'with header')).toBe(401)
      await ctx.dispose()
    }
  })

  test('SXP-02 with the secret it writes the awards, replaces the invented xp total with their sum, and a second run changes nothing', async ({ playwright, baseURL }) => {
    test.skip(!process.env.E2E_CRON_SECRET, 'E2E_CRON_SECRET is set by pnpm e2e:local')
    const api = await playwright.request.newContext({ baseURL: baseURL!, extraHTTPHeaders: { authorization: `Bearer ${process.env.E2E_CRON_SECRET}` } })
    const xp = async () => (await (await api.get(`/api/members/${MEMBERS.ember.id}/profile`)).json()).level
    const run = async () => {
      const res = await api.get(URL_)
      expect(res.status()).toBe(200)
      return res.json()
    }

    const first = await run()
    expect(first).toEqual({
      mahjong_regular: { inserted: expect.any(Number), updated: expect.any(Number) },
      ctf_solve: { inserted: expect.any(Number), updated: expect.any(Number) },
    })
    expect(first.ctf_solve.inserted, 'the seed has CTF solves').toBeGreaterThanOrEqual(3)
    const after = await xp()
    expect(after).not.toEqual(expect.objectContaining({ xp: SEED_XP }))

    const second = await run()
    expect(second.ctf_solve.updated, 'nothing to change on a repeat').toBe(0)
    expect(second.mahjong_regular).toEqual({ inserted: 0, updated: 0 })
    expect(await xp()).toEqual(after)
    await api.dispose()
  })
})
