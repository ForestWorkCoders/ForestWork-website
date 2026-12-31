// Profile badge for members not in the server: joined_at null = "Not in the server", a date = "Left the server".
// Dev URL: BASE_URL=http://127.0.0.1:3218 (a local dev server started with DUMMY env only; never prod).
// Preconditions: none. /api/auth/me, the profile API and the image hosts are stubbed with page.route (invented member
//   only), so the run touches no database or Discord. Navigation is client-side, as in profile-page.spec.ts.
// Screenshots only with SHOTS=1, written to SHOTS_DIR (default: guild-badge-shots in this run's output folder).
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { test, expect, runFile } from './fixtures'
import { hydrated, noHScroll } from './helpers'

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==', 'base64')
const LEFT_BADGE = '已離開伺服器 · Left the server'
const NEVER_BADGE = '不在伺服器 · Not in the server'
const ID = '900000000000000001'

const STATES = {
  'in server': { joined_at: '2021-07-04T12:00:00Z', in_guild: true, badge: null },
  // keeps a server nickname: the heading must still use it after the member left
  'left': { joined_at: '2021-07-04T12:00:00Z', in_guild: false, badge: LEFT_BADGE, server_nick: 'Invented Nick' },
  'never in server': { joined_at: null, in_guild: false, badge: NEVER_BADGE },
  // The sync upserts a member without a date when Discord gives none
  'in server, join date unknown': { joined_at: null, in_guild: true, badge: null }
}
type State = typeof STATES[keyof typeof STATES]

const nick = (state: State) => ('server_nick' in state ? state.server_nick : null)

const profile = (state: State) => ({
  discord_id: ID,
  username: 'invented_member',
  global_name: 'Invented Member',
  server_nick: nick(state),
  avatar_url: 'https://cdn.discordapp.com/avatars/1/a.png',
  banner_url: null,
  account_created_at: '2020-03-15T00:00:00Z',
  joined_at: state.joined_at,
  in_guild: state.in_guild,
  boost: { is_boosting: false, since: null, historical_months: 0 },
  wallet: { forest_coins: 0, nitro_crystals: 0 },
  level: { level: 1, xp: 0, into_level: 0, per_level: 20 },
  mahjong: null
})

async function openProfile(page: Page, state: State) {
  await page.route(/^https:\/\/cdn\.discordapp\.com\//, route => route.fulfill({ status: 200, contentType: 'image/png', body: PNG }))
  await page.route('**/api/auth/me', route => route.fulfill({ json: { authenticated: false, user: null } }))
  await page.route('**/api/members/*/profile', route => route.fulfill({ json: profile(state) }))
  const auth = page.waitForResponse('**/api/auth/me')
  await page.goto('/')
  await hydrated(page)
  await auth
  await page.evaluate(path => window.useNuxtApp().$router.push(path), `/profiles/${ID}`)
  await expect(page.getByRole('heading', { level: 1, name: nick(state) ?? 'Invented Member' })).toBeVisible()
}

async function setScheme(page: Page, scheme: 'light' | 'dark') {
  await page.emulateMedia({ colorScheme: scheme })
  await expect(page.locator('html')).toHaveClass(scheme === 'dark' ? /dark/ : /^((?!dark).)*$/)
}

async function seriousViolations(page: Page) {
  const res = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .exclude('nuxt-devtools-frame') // dev server only
    .analyze()
  return res.violations
    .filter(v => v.impact === 'serious' || v.impact === 'critical')
    .map(v => `${v.id} (${v.impact}): ${v.nodes[0]!.target.join(' ')}`)
}

async function expectBadgeAndDates(page: Page, { joined_at, badge }: State) {
  for (const label of [LEFT_BADGE, NEVER_BADGE]) {
    await expect(page.getByText(label, { exact: true })).toHaveCount(label === badge ? 1 : 0)
  }
  const joinedRows = joined_at ? 1 : 0
  await expect(page.getByText('加入伺服器 · Member since')).toHaveCount(joinedRows)
  await expect(page.getByText('加入伺服器 · Joined the server')).toHaveCount(joinedRows)
  await expect(page.getByText('2021年7月4日')).toHaveCount(joinedRows * 2) // facts + timeline
  await expect(page.getByText('Discord 帳號建立 · Account since')).toBeVisible()
  await expect(page.getByText('林間幣')).toBeVisible() // the wallet stays, also for a member who left
  // The timeline card needs two items, so without a join date it is not shown at all
  await expect(page.getByRole('heading', { name: '時間軸 · Timeline' })).toHaveCount(joinedRows)
}

for (const [name, state] of Object.entries(STATES)) {
  test(`GLD-01 guild badge, ${name}: badge and join date, no horizontal scroll, axe light + dark`, async ({ page }) => {
    await openProfile(page, state)
    await expectBadgeAndDates(page, state)
    for (const scheme of ['light', 'dark'] as const) {
      await test.step(scheme, async () => {
        await setScheme(page, scheme)
        await noHScroll(page)
        expect(await seriousViolations(page)).toEqual([])
      })
    }
  })
}

test('GLD-02 guild badge: screenshots of the never-in-server profile (SHOTS=1)', async ({ page }) => {
  test.skip(!process.env.SHOTS || test.info().project.name !== 'desktop', 'set SHOTS=1; sizes are set here, so one project is enough')
  const dir = process.env.SHOTS_DIR || runFile('guild-badge-shots')
  mkdirSync(dir, { recursive: true })
  await openProfile(page, STATES['never in server'])
  for (const width of [1280, 375]) {
    await page.setViewportSize({ width, height: 800 })
    for (const scheme of ['light', 'dark'] as const) {
      await setScheme(page, scheme)
      await noHScroll(page)
      await page.screenshot({
        path: join(dir, `members-not-in-server-${scheme}-${width}.png`),
        fullPage: true,
        animations: 'disabled',
        style: '#nuxt-devtools-container { display: none }'
      })
    }
  }
})
