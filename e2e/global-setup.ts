import { mkdirSync } from 'node:fs'
import { request } from '@playwright/test'

// Optional: only when the target sits behind Vercel Deployment Protection and the repo has the
// "Protection Bypass for Automation" secret. Sends the bypass header to the target origin only
// (a global extraHTTPHeaders would also leak the secret to third-party hosts), then keeps the cookie
// Vercel answers with. No secret => no-op, which is the case today (previews are public).
export default async function globalSetup() {
  const secret = process.env.VERCEL_AUTOMATION_BYPASS_SECRET
  const baseURL = process.env.BASE_URL
  if (!secret || !baseURL) return
  const ctx = await request.newContext({
    baseURL,
    extraHTTPHeaders: { 'x-vercel-protection-bypass': secret, 'x-vercel-set-bypass-cookie': 'samesitenone' },
  })
  await ctx.get('/')
  mkdirSync('node_modules/.cache', { recursive: true })
  await ctx.storageState({ path: 'node_modules/.cache/e2e-bypass-state.json' }) // keep in sync with playwright.config.ts
  await ctx.dispose()
}
