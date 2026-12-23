// The test sign-in helper itself (e2e/session.ts): a minted cookie is a session the app accepts, a bad one is not.
// Sends GETs only; lives in the write set because the secret exists only on the local stack run.
import { test, expect } from './write-fixtures'
import { SESSION_COOKIE_NAME } from '../server/utils/session'
import { MEMBERS, mintToken, signInAs } from './session'

test.describe('test session cookie', () => {
  test('SES-01 a minted cookie signs the member in: /api/auth/me returns them, a guest gets none', async ({ context, baseURL, playwright }) => {
    const guest = await playwright.request.newContext({ baseURL: baseURL! })
    expect(await (await guest.get('/api/auth/me')).json()).toEqual({ authenticated: false, user: null })
    await guest.dispose()
    await signInAs(context, baseURL, MEMBERS.ember)
    expect(await (await context.request.get('/api/auth/me')).json()).toEqual({ authenticated: true, user: MEMBERS.ember })
  })

  test('SES-02 an expired, tampered or re-signed cookie is not a session', async ({ playwright, baseURL }) => {
    const sealed = mintToken(MEMBERS.ember, 3600, baseURL)
    const [payload, sig] = sealed.split('.')
    const forgedPayload = Buffer.from(JSON.stringify({ ...MEMBERS.moss, exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url')
    const cases: Record<string, string> = {
      'expired': mintToken(MEMBERS.ember, -60, baseURL),
      'payload swapped, signature kept': `${forgedPayload}.${sig}`,
      'signature cut': `${payload}.`,
      'garbage': 'garbage'
    }
    for (const [name, value] of Object.entries(cases)) {
      const ctx = await playwright.request.newContext({ baseURL: baseURL!, extraHTTPHeaders: { cookie: `${SESSION_COOKIE_NAME}=${value}` } })
      expect(await (await ctx.get('/api/auth/me')).json(), name).toEqual({ authenticated: false, user: null })
      await ctx.dispose()
    }
  })
})
