// Profile Channels tab (#500). Date: 2026-12-26. Dev URL: the local stack (`pnpm e2e:local`, or --serve on http://127.0.0.1:3100).
// WRITES member_linked_accounts, creator_overrides and throwaway members. Runs only via `pnpm e2e:local e2e/profile-channels.write.spec.ts`.
// Scenarios: CHN-01 tab present / absent per creator state; CHN-02 card content and channel link; CHN-03 ?tab=channels deep link
//   and URL; CHN-04 public API carries no private fields; CHN-05 375px owner row with all six tabs (scroll, labels, indicator,
//   focus ring); CHN-06 unlink + re-link keeps an 'off' override hidden; CHN-07 axe (light + dark, desktop + phone);
//   CHN-08 screenshots (SHOTS=1 only).
// Preconditions: supabase/seed/70_creator_channels.sql (members ...041-046, read only here), the docker container
// supabase_db_forestwork (mahjong.participants is SELECT-only for the API, so the 6-tab owner gets its row through psql).
// Own members, one per test (+10 per --repeat-each run), none in the seed: 900000000000000201 (CHN-05), ...203 (CHN-06), ...204 (CHN-08).
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { test, expect } from './write-fixtures'
import { signInAs } from './session'
import { hydrated, noHScroll, watchErrors } from './helpers'

const [URL_, KEY] = [process.env.E2E_SUPABASE_URL, process.env.E2E_SUPABASE_SECRET_KEY]
const HEADERS = { 'apikey': KEY!, 'authorization': `Bearer ${KEY}`, 'content-type': 'application/json' }
const rest = (path: string, method: string, body?: object) =>
  fetch(`${URL_}/rest/v1/${path}`, { method, headers: HEADERS, body: body && JSON.stringify(body) })
const insert = async (table: string, row: object) => {
  const res = await rest(table, 'POST', row)
  expect(res.ok, `insert into ${table}: ${res.status}`).toBe(true)
}
const psql = (sql: string) => execFileSync('docker', ['exec', 'supabase_db_forestwork', 'psql', '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-c', sql])

const seed = (nn: number) => `9000000000000000${nn}`
const [ACTIVE, INACTIVE, UNCHECKED, GONE, OFF, HIDDEN] = [41, 42, 43, 44, 45, 46].map(seed) as [string, string, string, string, string, string]
const PHONE = { width: 375, height: 812 }
const DESKTOP = { width: 1280, height: 800 }
const TABS = ['總覽 · Overview', '雀魂 · Mahjong', '卡片 · Cards', '頻道 · Channels', '連結 · Links', '我的金鑰 · My keys']
const CHANNELS = '頻道 · Channels'
/** ?tab= value per TABS index; '' = Overview, which keeps no param. */
const TAB_VALUES = ['', 'mahjong', 'cards', 'channels', 'links', 'keys']

type Owner = ReturnType<typeof owner>
/** One member per test and per --repeat-each run, so parallel repeats never share rows. */
const owner = (base: number) => {
  const n = base + test.info().repeatEachIndex * 10
  return { id: `900000000000000${n}`, username: `e2e_chn_${n}`, global_name: `E2E Channels ${n}`, avatar: null }
}
const linkRow = (o: Owner) => ({
  discord_id: o.id, provider: 'twitch', provider_account_id: `99200${o.id.slice(-3)}`, name: `e2e_chn_${o.id.slice(-3)}`,
  show_on_profile: true, creator_since: new Date().toISOString()
})

async function dropOwner(o: Owner) {
  psql(`delete from mahjong.participants where discord_id = ${o.id}`)
  await rest(`creator_overrides?provider_account_id=eq.99200${o.id.slice(-3)}`, 'DELETE')
  for (const table of ['member_linked_accounts', 'card_awards', 'member_profiles', 'discord_users']) await rest(`${table}?discord_id=eq.${o.id}`, 'DELETE')
}
async function addOwner(o: Owner) {
  await dropOwner(o)
  await insert('discord_users', { discord_id: o.id, username: o.username, global_name: o.global_name, in_guild: true })
  await insert('member_profiles', { discord_id: o.id })
  await insert('member_linked_accounts', linkRow(o))
}
/** All six tabs: Mahjong needs a participant, Cards an award, Channels the link above, Links and Keys the owner's session. */
async function addSixTabOwner(o: Owner) {
  await addOwner(o)
  await insert('card_awards', { discord_id: o.id, card_id: 'e2e-moss', finish: 'plain', reason: 'e2e' })
  const n = o.id.slice(-3)
  psql(`insert into mahjong.participants (discord_id, nickname, account_id) values (${o.id}, 'E2EChn${n}', 29000${n})`)
}

/** Nuxt Icon fetches some icons after hydration: a shot taken early shows empty boxes (same wait as link-accounts.write.spec.ts). */
async function iconsLoaded(page: Page) {
  await page.waitForLoadState('networkidle')
  await expect.poll(() => page.evaluate(() => [...document.querySelectorAll('.iconify')].every((el) => {
    if (el instanceof SVGElement) return el.childElementCount > 0
    const mask = getComputedStyle(el).maskImage
    return mask !== 'none' && mask !== ''
  }))).toBe(true)
}

async function openChannels(page: Page, id: string) {
  await page.goto(`/profiles/${id}?tab=channels`)
  await expect(page.getByRole('tabpanel', { name: CHANNELS })).toBeVisible()
  await hydrated(page)
}

/** Geometry of the tab row: is the active tab inside it, is the indicator under it, and is there room for its focus ring. */
const row = (page: Page) => page.getByRole('tablist').evaluate((list) => {
  const active = list.querySelector('[role="tab"][data-state="active"]')!
  const [l, a, i] = [list, active, list.querySelector('[data-slot="indicator"]')!].map(e => e.getBoundingClientRect()) as [DOMRect, DOMRect, DOMRect]
  const style = getComputedStyle(document.activeElement!)
  const ring = style.outlineStyle === 'none' ? 0 : parseFloat(style.outlineWidth) + Math.max(0, parseFloat(style.outlineOffset))
  const room = Math.min(a.left - l.left, l.right - a.right, a.top - l.top, l.bottom - a.bottom)
  return { inView: a.left >= l.left - 0.5 && a.right <= l.right + 0.5, indicatorOff: Math.max(Math.abs(a.left - i.left), Math.abs(a.right - i.right)), ring, room }
})
const expectActiveInRow = async (page: Page) => {
  await expect.poll(async () => (await row(page)).inView, 'active tab inside the row').toBe(true)
  await expect.poll(async () => (await row(page)).indicatorOff, 'indicator under the active tab').toBeLessThanOrEqual(1)
}

test.describe('profile Channels tab', () => {
  test.beforeAll(() => {
    test.skip(!URL_ || !KEY, 'E2E_SUPABASE_URL / E2E_SUPABASE_SECRET_KEY are set by pnpm e2e:local')
  })

  test('CHN-01 the tab shows for active, inactive and forced-on creators and for nobody else', async ({ page }) => {
    const errors = watchErrors(page)
    for (const [id, state] of [[ACTIVE, 'active'], [INACTIVE, 'inactive'], [UNCHECKED, 'override on, never checked']] as const) {
      await test.step(`member with state "${state}" has the Channels tab`, async () => {
        await page.goto(`/profiles/${id}`)
        await expect(page.getByRole('tab', { name: CHANNELS })).toBeVisible()
      })
    }
    for (const [id, state] of [[GONE, 'account gone'], [OFF, 'override off'], [HIDDEN, 'link not public']] as const) {
      await test.step(`member with state "${state}" has no Channels tab, even by deep link`, async () => {
        await page.goto(`/profiles/${id}?tab=channels`)
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
        await hydrated(page)
        await expect(page.getByRole('tab', { name: CHANNELS })).toHaveCount(0)
        await expect(page.getByTestId('channels-tab')).toHaveCount(0)
        await expect(page.getByTestId('level-card')).toBeVisible()
      })
    }
    expect(errors).toEqual([])
  })

  test('CHN-02 each card shows what is known and links to the channel in a new tab', async ({ page }) => {
    const errors = watchErrors(page)
    const link = page.getByTestId('channel-link')
    const newTab = async (href: string) => {
      await expect(link).toHaveAttribute('href', href)
      await expect(link).toHaveAttribute('target', '_blank')
      await expect(link).toHaveAttribute('rel', 'noopener noreferrer')
    }
    await test.step('active Twitch card: name, login, last active date, no inactive badge', async () => {
      await openChannels(page, ACTIVE)
      const card = page.getByTestId('channel-card-twitch')
      await expect(card.getByRole('heading', { name: 'FernLive' })).toBeVisible()
      await expect(card).toContainText('@seed_fern_live')
      await expect(card.getByTestId('channel-last-active')).toContainText('Last active')
      await expect(card.getByTestId('channel-inactive')).toHaveCount(0)
      await newTab('https://twitch.tv/seed_fern_live')
      await expect(page.getByRole('link', { name: /Visit channel: FernLive, Twitch.*new tab/ })).toBeVisible()
    })
    await test.step('quiet channel: inactive badge, long names, page does not scroll sideways', async () => {
      await openChannels(page, INACTIVE)
      await expect(page.getByTestId('channel-inactive')).toHaveText('暫停更新 · Inactive')
      await expect(page.getByTestId('channel-last-active')).toBeVisible()
      await newTab('https://twitch.tv/seed_quiet_cedar_of_the_far_north')
      await noHScroll(page)
    })
    await test.step('never-checked YouTube card: name, platform and button only', async () => {
      await openChannels(page, UNCHECKED)
      const card = page.getByTestId('channel-card-youtube')
      await expect(card.getByRole('heading', { name: 'Birch Seed Channel' })).toBeVisible()
      await expect(card.getByText('YouTube', { exact: true })).toBeAttached()
      await expect(card).not.toContainText('@')
      await expect(card.getByTestId('channel-last-active')).toHaveCount(0)
      await expect(card.getByTestId('channel-inactive')).toHaveCount(0)
      await newTab('https://www.youtube.com/channel/UCseed_channel_0000000043')
    })
    expect(errors).toEqual([])
  })

  test('CHN-03 ?tab=channels opens the tab and the URL follows the tab', async ({ page }) => {
    const errors = watchErrors(page)
    const tab = page.getByRole('tab', { name: CHANNELS })
    await test.step('open the deep link', async () => {
      await openChannels(page, ACTIVE)
      await expect(tab).toHaveAttribute('aria-selected', 'true')
    })
    await test.step('pick Overview: the tab param goes', async () => {
      await page.getByRole('tab', { name: TABS[0] }).click()
      await expect(page).not.toHaveURL(/tab=/)
      await expect(page.getByTestId('channels-tab')).toBeHidden()
    })
    await test.step('pick Channels: the tab param comes back and survives a reload', async () => {
      await tab.click()
      await expect(page).toHaveURL(/\?tab=channels$/)
      await page.reload()
      await expect(tab).toHaveAttribute('aria-selected', 'true')
      await expect(page.getByTestId('channels-tab')).toBeVisible()
    })
    expect(errors).toEqual([])
  })

  test('CHN-04 the public profile response carries no private channel fields', async ({ request }) => {
    for (const [id, account] of [[ACTIVE, '99100041'], [INACTIVE, '99100042'], [OFF, '99100045'], [HIDDEN, '99100046']] as const) {
      const res = await request.get(`/api/members/${id}/profile`)
      expect(res.status()).toBe(200)
      const body = await res.text()
      for (const leak of [account, 'provider_account_id', 'creator_since', 'creator_override', 'setting', 'activity_checked_at', 'live_days', 'live_since', 'broadcaster_type', 'show_on_profile', 'is_active']) {
        expect(body, `${id}: ${leak}`).not.toContain(leak)
      }
      const { channels, links } = JSON.parse(body) as { channels: object[], links: object[] }
      expect(channels).toHaveLength(id === ACTIVE || id === INACTIVE ? 1 : 0)
      for (const c of channels) expect(Object.keys(c).sort()).toEqual(['avatar_url', 'inactive', 'last_active_at', 'login', 'name', 'provider', 'url'])
      if (id === HIDDEN) {
        expect(links).toEqual([])
        expect(body).not.toContain('seed_hidden_rowan')
      }
    }
  })

  test('CHN-05 on a 375px phone the owner sees six tabs in a row that scrolls, with the active one in view', async ({ page, context, baseURL }) => {
    const o = owner(201)
    const errors = watchErrors(page)
    await addSixTabOwner(o)
    try {
      await page.setViewportSize(PHONE)
      await signInAs(context, baseURL, o)
      await test.step('open ?tab=channels: six tabs, Channels after Cards, no label cut off', async () => {
        await openChannels(page, o.id)
        await expect(page.getByRole('tab')).toHaveText(TABS)
        const cut = await page.getByRole('tab').evaluateAll(tabs => tabs.filter((t) => {
          const label = t.querySelector('[data-slot="label"]')
          return !label || label.scrollWidth > label.clientWidth || t.scrollWidth > t.clientWidth
        }).map(t => t.textContent))
        expect(cut).toEqual([])
      })
      await test.step('the row scrolls sideways, the page does not, and Channels is in view', async () => {
        expect(await page.getByRole('tablist').evaluate(l => l.scrollWidth > l.clientWidth)).toBe(true)
        await noHScroll(page)
        await expectActiveInRow(page)
      })
      await test.step('the indicator stays under the active tab when the row is scrolled by hand', async () => {
        for (const left of [0, 100_000]) {
          await page.getByRole('tablist').evaluate((l, x) => {
            l.scrollLeft = x
          }, left)
          await expect.poll(async () => (await row(page)).indicatorOff).toBeLessThanOrEqual(1)
        }
      })
      await test.step('open ?tab=keys: the last tab is in view', async () => {
        await page.goto(`/profiles/${o.id}?tab=keys`)
        await expect(page.getByRole('tab', { name: TABS[5] })).toHaveAttribute('aria-selected', 'true')
        await expectActiveInRow(page)
        await noHScroll(page)
      })
      await test.step('walk the row by keyboard: each focused tab is in view and its focus ring is not clipped', async () => {
        await page.goto(`/profiles/${o.id}`)
        await expect(page.getByRole('tab')).toHaveCount(6)
        await hydrated(page)
        await page.getByRole('tab', { name: TABS[0] }).focus()
        // Out and back first, so Overview is focused by keyboard (:focus-visible) like the rest
        for (const [key, i] of [['ArrowRight', 1], ['ArrowLeft', 0], ['ArrowRight', 1], ['ArrowRight', 2], ['ArrowRight', 3], ['ArrowRight', 4], ['ArrowRight', 5]] as const) {
          await page.keyboard.press(key)
          const tab = page.getByRole('tab', { name: TABS[i] })
          await expect(tab).toBeFocused()
          await expect(tab).toHaveAttribute('aria-selected', 'true')
          // The URL follows asynchronously; a second key before it lands can be undone by the old query
          await expect(page).toHaveURL(new RegExp(i === 0 ? '/profiles/\\d+$' : `\\?tab=${TAB_VALUES[i]}$`))
          await expectActiveInRow(page)
          const { ring, room } = await row(page)
          expect(ring, `${TABS[i]}: a focus ring is drawn`).toBeGreaterThan(0)
          expect(room, `${TABS[i]}: room for the ring`).toBeGreaterThanOrEqual(ring - 0.5)
        }
        await noHScroll(page)
      })
      // The keyboard walk opens the Cards tab, and seeds cannot upload card art: the thumb route answers 502 locally
      expect(errors.filter(e => !e.includes('Card art unavailable'))).toEqual([])
    } finally {
      await dropOwner(o)
    }
  })

  test('CHN-06 unlinking and linking again does not bring back a card the override hides', async ({ page, context, baseURL }) => {
    const o = owner(203)
    const account = linkRow(o).provider_account_id
    const same = { origin: baseURL! }
    await addOwner(o)
    try {
      await signInAs(context, baseURL, o)
      await test.step('with no override the card shows', async () => {
        await openChannels(page, o.id)
        await expect(page.getByTestId('channel-card-twitch')).toBeVisible()
      })
      await test.step('override off hides it', async () => {
        await insert('creator_overrides', { provider: 'twitch', provider_account_id: account, setting: 'off' })
        await page.goto(`/profiles/${o.id}`)
        await expect(page.getByTestId('profile-link-twitch')).toBeVisible()
        await expect(page.getByRole('tab', { name: CHANNELS })).toHaveCount(0)
      })
      await test.step('unlink as the member, then link the same account again, shown and already a creator', async () => {
        const del = await context.request.delete('/api/members/linked-accounts/twitch', { headers: same })
        expect(await del.json()).toEqual({ removed: true })
        const { creator_since, show_on_profile: _, ...fresh } = linkRow(o)
        await insert('member_linked_accounts', fresh)
        expect((await rest(`member_linked_accounts?discord_id=eq.${o.id}`, 'PATCH', { creator_since })).ok).toBe(true)
        expect((await context.request.patch('/api/members/linked-accounts/twitch', { data: { show_on_profile: true }, headers: same })).status()).toBe(200)
      })
      await test.step('the link is public again but there is still no card', async () => {
        await page.goto(`/profiles/${o.id}?tab=channels`)
        await expect(page.getByTestId('profile-link-twitch')).toBeVisible()
        await hydrated(page)
        await expect(page.getByRole('tab', { name: CHANNELS })).toHaveCount(0)
        await expect(page.getByTestId('channels-tab')).toHaveCount(0)
      })
      await test.step('control: removing only the override brings the card back', async () => {
        expect((await rest(`creator_overrides?provider_account_id=eq.${account}`, 'DELETE')).ok).toBe(true)
        await openChannels(page, o.id)
        await expect(page.getByTestId('channel-card-twitch')).toBeVisible()
      })
    } finally {
      await dropOwner(o)
    }
  })

  test('CHN-07 the Channels tab passes axe in light and dark, desktop and phone', async ({ page }) => {
    test.setTimeout(120_000) // 12 page loads, each with an axe scan
    const errors = watchErrors(page)
    const found: object[] = []
    for (const scheme of ['light', 'dark'] as const) {
      for (const [device, size] of [['desktop', DESKTOP], ['phone', PHONE]] as const) {
        for (const [state, id] of [['active', ACTIVE], ['inactive', INACTIVE], ['no data', UNCHECKED]] as const) {
          await test.step(`${state}, ${scheme}, ${device}`, async () => {
            await page.emulateMedia({ colorScheme: scheme })
            await page.setViewportSize(size)
            await openChannels(page, id)
            await expect(page.locator('html')).toHaveClass(new RegExp(scheme))
            await iconsLoaded(page)
            const res = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
            found.push(...res.violations.map(v => ({ state, scheme, device, id: v.id, impact: v.impact, count: v.nodes.length, example: v.nodes[0]!.target.join(' ') })))
          })
        }
      }
    }
    if (found.length) writeFileSync(test.info().outputPath('a11y-violations.json'), JSON.stringify(found, null, 2))
    expect((found as { impact: string }[]).filter(v => v.impact === 'serious' || v.impact === 'critical')).toEqual([])
    expect(errors).toEqual([])
  })

  // Screenshots: SHOTS=1 only. Written outside the repo, so a normal run never touches the disk. Seeded fake names only.
  test('CHN-08 screenshots of each card state and the six-tab phone row (SHOTS=1)', async ({ page, context, baseURL }) => {
    test.skip(!process.env.SHOTS, 'set SHOTS=1 to write screenshots')
    test.setTimeout(90_000)
    const dir = process.env.SHOTS_DIR || 'D:/Owner/Documents/GitHub/ForestWorkWebsite-FixedCommitTimeline/5. Screenshots'
    mkdirSync(dir, { recursive: true })
    for (const [state, id] of [['active', ACTIVE], ['inactive', INACTIVE], ['no-cached-data', UNCHECKED]] as const) {
      for (const [device, size] of [['desktop', DESKTOP], ['phone', PHONE]] as const) {
        await page.setViewportSize(size)
        await openChannels(page, id)
        await iconsLoaded(page)
        await page.screenshot({ path: join(dir, `channels-tab-${state}-${device}.png`), fullPage: true, animations: 'disabled' })
      }
    }
    const o = owner(204)
    await addSixTabOwner(o)
    try {
      await page.setViewportSize(PHONE)
      await signInAs(context, baseURL, o)
      await openChannels(page, o.id)
      await expect(page.getByRole('tab')).toHaveCount(6)
      await iconsLoaded(page)
      await expectActiveInRow(page)
      await page.screenshot({ path: join(dir, 'channels-tab-tabrow-phone.png'), animations: 'disabled' })
    } finally {
      await dropOwner(o)
    }
  })
})
