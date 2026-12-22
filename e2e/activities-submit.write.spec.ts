// POST /api/activities/submit on the local stack (WL26e, #445): input validation, the ticket rule, and one accepted attempt.
// WRITES trpg.skill_test_attempts for the accepted case only. Runs only via `pnpm e2e:local`. The server there runs with
// NODE_ENV=production, so a missing or bad ticket is a 401, never the 10001 sandbox player.
import { test, expect } from './write-fixtures'
import { MEMBERS, mintTicket } from './session'

const URL_ = '/api/activities/submit'

test.describe('activities submit (writes)', () => {
  test('ASW-01 bad moduleId or score is a 400 before any ticket is looked at', async ({ request }) => {
    const bad = [
      { moduleId: 0, score: 10 }, { moduleId: 11, score: 10 }, { moduleId: 1.5, score: 10 }, { moduleId: 'x', score: 10 }, { score: 10 },
      { moduleId: 1, score: -1 }, { moduleId: 1, score: 50001 }, { moduleId: 1, score: 2.5 }, { moduleId: 1, score: 'abc' }, { moduleId: 1 },
    ]
    for (const data of bad) {
      const res = await request.post(URL_, { data })
      expect(res.status(), JSON.stringify(data)).toBe(400)
      expect((await res.json()).statusMessage).toMatch(/^Invalid (moduleId|score)/)
    }
  })

  test('ASW-02 valid numbers without a valid ticket are refused: 401', async ({ request, baseURL }) => {
    const good = { moduleId: 3, score: 1200 }
    expect((await request.post(URL_, { data: good })).status(), 'no ticket').toBe(401)
    expect((await request.post(URL_, { data: { ...good, authTicket: 'not.a.ticket' } })).status(), 'garbage ticket').toBe(401)
    expect((await request.post(URL_, { data: { ...good, authTicket: { id: '1' } } })).status(), 'ticket that is not a string').toBe(401)
    const expired = mintTicket(MEMBERS.pine, baseURL).split('.')[0]! // payload without a signature
    expect((await request.post(URL_, { data: { ...good, authTicket: expired } })).status(), 'unsigned').toBe(401)
  })

  test('ASW-03 a valid ticket stores the attempt for the ticket owner; a malformed body field is defaulted, not trusted', async ({ request, baseURL }) => {
    const res = await request.post(URL_, {
      data: { authTicket: mintTicket(MEMBERS.pine, baseURL), moduleId: 2, score: 777, rating: '  ', metrics: 'not-an-array', discord_id: MEMBERS.ember.id },
    })
    expect(res.status()).toBe(200)
    expect(await res.json()).toEqual(expect.objectContaining({ success: true, attemptId: expect.anything(), submittedAt: expect.any(String) }))
    // Stored for the ticket's owner, not the body's discord_id: pine has the score, ember has none in module 2.
    const best = async (m: { id: string }) => (await (await request.get(`/api/activities/leaderboard?moduleId=2&discordId=${m.id}`)).json()).personalBests[2]
    expect(await best(MEMBERS.pine)).toBeGreaterThanOrEqual(777)
    expect(await best(MEMBERS.ember)).toBeUndefined()
  })
})
