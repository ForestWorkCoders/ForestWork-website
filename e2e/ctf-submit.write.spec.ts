// CTF flag submission on the local stack (WL26e, #445). WRITES: a right flag adds a row to ctf.solves. Runs only via `pnpm e2e:local`.
// Flags are the made-up ones from supabase/seed/50_ctf.sql: moss-gate "seedflag-moss-0001", fern-vault "seedflag-fern-0002" (case-insensitive),
// oak-lock "seedflag-oak-0003" (needs fern-vault). Players are seeded members; the guild check is answered by scripts/e2e-discord-stub.mjs.
// Each test uses a member/challenge pair no other test writes, so the file passes in any order from a freshly reset database.
import type { BrowserContext } from '@playwright/test'
import { test, expect } from './write-fixtures'
import { hydrated } from './helpers'
import { MEMBERS, signInAs } from './session'

const MOSS = 'seedflag-moss-0001'
const OAK = 'seedflag-oak-0003'
/** POST /api/ctf/submit with the context's session cookie. */
async function submit(context: BrowserContext, flag: string) {
  const r = await context.request.post('/api/ctf/submit', { data: { flag } })
  return { status: r.status(), body: await r.json() }
}

test.describe('ctf submit (writes)', () => {
  test('CTFW-01 right flag is accepted in the terminal, the same flag again is refused as already solved', async ({ page, context, baseURL }) => {
    await signInAs(context, baseURL, MEMBERS.pine)
    await page.goto('/games/ctf')
    const input = page.locator('main input[type="text"]')
    const term = page.locator('main').last()
    await expect(input).toBeVisible()
    await hydrated(page)
    const run = async (cmd: string) => {
      await input.fill(cmd)
      await input.press('Enter')
    }

    await run('whoami')
    await expect(term).toContainText('pine_scout') // the minted cookie is a real session
    await run(`submit ${MOSS}`)
    await expect(term).toContainText('ACCEPTED! [welcome-root/moss-gate] solved. Points awarded to Pine Scout.')
    await run(`submit ${MOSS}`)
    await expect(term).toContainText('Challenge [welcome-root/moss-gate] was already solved by this operator.')

    const board = await (await page.request.get('/api/ctf/leaderboard')).json()
    expect(board.map((r: { username: string }) => r.username)).toContain('pine_scout') // the solve is in the database, not just on screen
  })

  test('CTFW-02 wrong flag is rejected and saves nothing', async ({ context, baseURL }) => {
    await signInAs(context, baseURL, MEMBERS.fern)
    for (const flag of ['seedflag-wrong-9999', MOSS.toUpperCase()]) { // moss-gate is case-sensitive, so its flag in capitals is wrong too
      const r = await submit(context, flag)
      expect(r.status).toBe(200)
      expect(r.body).toEqual({ success: false, message: 'Invalid token sequence. Access rejected.' })
    }
    const board = await (await context.request.get('/api/ctf/leaderboard')).json()
    expect(board.map((r: { username: string }) => r.username)).not.toContain('fern_walker')
  })

  test('CTFW-03 a locked challenge cannot be solved before its prerequisite', async ({ context, baseURL }) => {
    await signInAs(context, baseURL, MEMBERS.fern)
    const r = await submit(context, OAK)
    expect(r.body).toEqual({ success: false, message: 'Challenge locked. Solve its prerequisite first.' })
    const ids = (await (await context.request.get('/api/ctf/challenges')).json()).map((c: { id: string }) => c.id)
    expect(ids).not.toContain('week-1/oak-lock') // still hidden from this player
  })

  test('CTFW-04 a player who is not in the guild is refused before any flag is checked', async ({ context, baseURL }) => {
    await signInAs(context, baseURL, MEMBERS.stranger)
    const r = await submit(context, MOSS)
    expect(r.body.success).toBe(false)
    expect(r.body.message).toContain('ACCESS DENIED')
  })

  test('CTFW-05 no session: 401, and a tampered cookie counts as no session', async ({ playwright, baseURL }) => {
    const guest = await playwright.request.newContext({ baseURL: baseURL! })
    expect((await guest.post('/api/ctf/submit', { data: { flag: MOSS } })).status()).toBe(401)
    const forged = await playwright.request.newContext({ baseURL: baseURL!, extraHTTPHeaders: { cookie: 'fw_session=eyJpZCI6IjEifQ.AAAA' } })
    expect((await forged.post('/api/ctf/submit', { data: { flag: MOSS } })).status()).toBe(401)
    await guest.dispose()
    await forged.dispose()
  })
})
