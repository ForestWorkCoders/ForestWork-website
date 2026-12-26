// Profile Channels tab (#500). Date: 2026-12-26. Dev URL: the local stack (`pnpm e2e:local`, or --serve on http://127.0.0.1:3100).
// WRITES member_linked_accounts, creator_overrides and throwaway members. Runs only via `pnpm e2e:local e2e/profile-channels.write.spec.ts`.
// Scenarios: CHN-01 tab present / absent per creator state; CHN-02 card content and channel link; CHN-03 ?tab=channels deep link
//   and URL; CHN-04 public API carries no private fields; CHN-05 375px owner row with all six tabs (scroll, labels, indicator,
//   focus ring); CHN-06 unlink + re-link keeps an 'off' override hidden; CHN-07 axe (light + dark, desktop + phone);
//   CHN-08 screenshots (SHOTS=1 only); CHN-09 one card spans the tab as a header row at 1280px and 640px; CHN-10 one card
//   stays stacked at 375px; CHN-11 two channels: two equal columns at 1280px and 640px, stacked at 375px, axe.
//   CHN-12 recent streams: 0 / 1 / 6 cards, badges, new-tab links, hidden videos; CHN-13 long title and broken thumbnail
//   fallback; CHN-14 375px keyboard reach, focus ring, no page sideways scroll; CHN-15 axe on the row, light and dark;
//   CHN-16 no thumbnail request while the tab is hidden, thumbnails (not the fallback) once it is opened.
// The Twitch image host is stubbed in every test: the seed's thumbnail paths are invented.
// Preconditions: supabase/seed/70_creator_channels.sql (members ...041-046, read only here), the docker container
// supabase_db_forestwork (mahjong.participants is SELECT-only for the API, so the 6-tab owner gets its row through psql).
// Own members, one per test (+10 per --repeat-each run), none in the seed: 900000000000000201 (CHN-05), ...203 (CHN-06),
// ...204 and ...206 (CHN-08), ...205 (CHN-11).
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
/** Tailwind's sm breakpoint, the narrowest width with the wide layout. */
const SM = { width: 640, height: 800 }
const TABS = ['總覽 · Overview', '雀魂 · Mahjong', '卡片 · Cards', '頻道 · Channels', '連結 · Links', '我的金鑰 · My keys']
const CHANNELS = '頻道 · Channels'
const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkaPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64')
/** The one seeded thumbnail that answers 404 on purpose; its console error is the only one a test forgives. */
const BROKEN = 'https://static-cdn.jtvnw.net/seed/missing.jpg'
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

/** A member with two channels: the Twitch one has everything, the YouTube one only a name (never checked). */
async function addTwoChannelOwner(o: Owner) {
  await addOwner(o)
  const n = o.id.slice(-3)
  const login = `e2e_moss_live_${n}`
  expect((await rest(`member_linked_accounts?discord_id=eq.${o.id}&provider=eq.twitch`, 'PATCH', {
    name: login, is_active: true, last_active_at: new Date(Date.now() - 2 * 86_400_000).toISOString(), activity_checked_at: new Date().toISOString(),
    channel: { login, display_name: 'MossLive', avatar_url: '/android-chrome-192x192.png', broadcaster_type: 'affiliate', live_since: null }
  })).ok).toBe(true)
  await insert('member_linked_accounts', {
    discord_id: o.id, provider: 'youtube', provider_account_id: `UCe2e_channel_0000000${n}`, name: 'Moss Workshop',
    show_on_profile: true, creator_since: new Date().toISOString()
  })
}

/** Page boxes of one card and its parts; null for a part the card does not have. textCut: text wider than its own box. */
const cardBoxes = (page: Page, provider: 'twitch' | 'youtube') => page.getByTestId(`channel-card-${provider}`).evaluate((card) => {
  const name = card.querySelector('h2')!
  const text = name.parentElement!
  const parts = {
    avatar: text.previousElementSibling,
    name,
    handle: name.nextElementSibling,
    badge: card.querySelector('[data-testid="channel-inactive"]'),
    date: card.querySelector('[data-testid="channel-last-active"]'),
    button: card.querySelector('[data-testid="channel-link"]'),
    platform: text.nextElementSibling
  }
  const box = (e: Element) => {
    const { left, right, top, bottom, width, height } = e.getBoundingClientRect()
    return { left, right, top, bottom, width, height }
  }
  return {
    card: box(card),
    parts: Object.fromEntries(Object.entries(parts).map(([k, e]) => [k, e && box(e)])) as Record<keyof typeof parts, ReturnType<typeof box> | null>,
    textCut: Object.entries(parts).filter(([k, e]) => ['name', 'handle', 'date', 'button'].includes(k) && e && e.scrollWidth > e.clientWidth + 1).map(([k]) => k)
  }
})
type CardBoxes = Awaited<ReturnType<typeof cardBoxes>>

/** Every part is inside the card, no two parts overlap and no text spills out of its box. */
function expectTidy({ card, parts, textCut }: CardBoxes, label: string) {
  const present = Object.entries(parts).flatMap(([k, b]) => b ? [[k, b] as const] : [])
  for (const [i, [k, a]] of present.entries()) {
    expect(a.width * a.height, `${label}: ${k} has a size`).toBeGreaterThan(0)
    expect(a.left >= card.left && a.right <= card.right + 0.5 && a.top >= card.top && a.bottom <= card.bottom + 0.5, `${label}: ${k} inside the card`).toBe(true)
    for (const [other, b] of present.slice(i + 1)) {
      const overlap = Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5
      expect(overlap, `${label}: ${k} overlaps ${other}`).toBe(false)
    }
  }
  expect(textCut, `${label}: text cut off`).toEqual([])
}

/** The phone layout inside a card: badge and date under the header at the card's left edge, a full-width button under them. */
function expectStacked({ card, parts }: CardBoxes, label: string) {
  const { avatar, name, handle, badge, date, button } = parts
  const inset = avatar!.left - card.left
  const headerBottom = Math.max(avatar!.bottom, (handle ?? name)!.bottom)
  for (const [k, b] of [['badge', badge], ['date', date]] as const) {
    if (!b) continue
    expect(b.top, `${label}: ${k} below the header`).toBeGreaterThanOrEqual(headerBottom)
    expect(Math.abs(b.left - avatar!.left), `${label}: ${k} at the card's left edge`).toBeLessThanOrEqual(1)
  }
  expect(button!.top, `${label}: button below everything`).toBeGreaterThanOrEqual(Math.max(headerBottom, badge?.bottom ?? 0, date?.bottom ?? 0))
  expect(Math.abs(button!.left - avatar!.left), `${label}: button starts at the left edge`).toBeLessThanOrEqual(1)
  expect(Math.abs(button!.width - (card.width - 2 * inset)), `${label}: button is full card width`).toBeLessThanOrEqual(1)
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

  test.beforeEach(async ({ page }) => {
    await page.route('https://static-cdn.jtvnw.net/**', route => route.request().url() === BROKEN
      ? route.fulfill({ status: 404 })
      : route.fulfill({ contentType: 'image/png', body: PIXEL }))
  })

  test('CHN-01 the tab shows for active, inactive and forced-on creators and for nobody else', async ({ page }) => {
    const errors = watchErrors(page, BROKEN)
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
    const errors = watchErrors(page, BROKEN)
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
      for (const leak of [account, 'provider_account_id', 'creator_since', 'creator_override', 'setting', 'activity_checked_at', 'live_days', 'live_since', 'broadcaster_type', 'show_on_profile', 'is_active', 'listed', 'removed from Twitch', 'switched off one', 'hidden link one', '88100045', '88100046']) {
        expect(body, `${id}: ${leak}`).not.toContain(leak)
      }
      const { channels, links } = JSON.parse(body) as { channels: object[], links: object[] }
      expect(channels).toHaveLength(id === ACTIVE || id === INACTIVE ? 1 : 0)
      for (const c of channels) expect(Object.keys(c).sort()).toEqual(['avatar_url', 'inactive', 'last_active_at', 'login', 'name', 'provider', 'url', 'videos'])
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
    const errors = watchErrors(page, BROKEN)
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

  const oneCard = [
    ['active', ACTIVE, 'twitch'], ['inactive, long names', INACTIVE, 'twitch'], ['no data', UNCHECKED, 'youtube']
  ] as const

  test('CHN-09 a single card spans the tab and reads as a header row from 640px up', async ({ page }) => {
    const errors = watchErrors(page, BROKEN)
    for (const [device, size] of [['1280px', DESKTOP], ['640px', SM]] as const) {
      for (const [state, id, provider] of oneCard) {
        await test.step(`${state}, ${device}: full width, button beside the name, badge and date under the handle`, async () => {
          const label = `${state} ${device}`
          await page.setViewportSize(size)
          await openChannels(page, id)
          await expect(page.getByTestId(`channel-card-${provider}`)).toBeVisible()
          await iconsLoaded(page)
          const boxes = await cardBoxes(page, provider)
          const list = (await page.getByTestId('channels-tab').boundingBox())!
          const panel = (await page.getByRole('tabpanel', { name: CHANNELS }).boundingBox())!
          expect(Math.abs(list.width - panel.width), `${label}: list fills the tab`).toBeLessThanOrEqual(1)
          expect(Math.abs(boxes.card.width - list.width), `${label}: card as wide as the list`).toBeLessThanOrEqual(1)
          const { name, handle, badge, date, button, platform } = boxes.parts
          expect(button!.left, `${label}: button right of the name`).toBeGreaterThanOrEqual(name!.right)
          expect(button!.top < name!.bottom && button!.bottom > name!.top, `${label}: button in line with the name`).toBe(true)
          expect(platform!.left, `${label}: platform icon at the far right`).toBeGreaterThanOrEqual(button!.right)
          for (const [k, b] of [['badge', badge], ['date', date]] as const) {
            if (!b) continue
            expect(Math.abs(b.left - name!.left), `${label}: ${k} left-aligned with the name`).toBeLessThanOrEqual(1)
            expect(b.top, `${label}: ${k} below the handle`).toBeGreaterThanOrEqual((handle ?? name)!.bottom)
          }
          expect(!!badge, `${label}: badge`).toBe(id === INACTIVE)
          expect(!!date, `${label}: date`).toBe(id !== UNCHECKED)
          expectTidy(boxes, label)
          await noHScroll(page)
        })
      }
    }
    expect(errors).toEqual([])
  })

  test('CHN-10 on a 375px phone a single card stays stacked with a full-width button', async ({ page }) => {
    const errors = watchErrors(page, BROKEN)
    await page.setViewportSize(PHONE)
    for (const [state, id, provider] of oneCard) {
      await test.step(`${state}: badge, date and button under the header`, async () => {
        await openChannels(page, id)
        await expect(page.getByTestId(`channel-card-${provider}`)).toBeVisible()
        await iconsLoaded(page)
        const boxes = await cardBoxes(page, provider)
        const list = (await page.getByTestId('channels-tab').boundingBox())!
        expect(Math.abs(boxes.card.width - list.width), `${state}: card as wide as the list`).toBeLessThanOrEqual(1)
        expectStacked(boxes, state)
        expectTidy(boxes, state)
        await noHScroll(page)
      })
    }
    expect(errors).toEqual([])
  })

  test('CHN-11 two channels sit in two equal columns on desktop and stack on a phone', async ({ page }) => {
    const o = owner(205)
    const errors = watchErrors(page)
    await addTwoChannelOwner(o)
    const open = async (size: typeof PHONE) => {
      await page.setViewportSize(size)
      await openChannels(page, o.id)
      await expect(page.getByTestId('channel-link')).toHaveCount(2)
      await iconsLoaded(page)
      const [twitch, youtube] = [await cardBoxes(page, 'twitch'), await cardBoxes(page, 'youtube')]
      const list = (await page.getByTestId('channels-tab').boundingBox())!
      return { twitch, youtube, list }
    }
    const axe = async (label: string) => {
      const res = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
      expect(res.violations.filter(v => v.impact === 'serious' || v.impact === 'critical').map(v => `${v.id} ${v.nodes[0]!.target.join(' ')}`), label).toEqual([])
    }
    try {
      for (const [device, size] of [['1280px', DESKTOP], ['640px', SM]] as const) {
        await test.step(`${device}: side by side, equal width and height, both buttons at the card bottom`, async () => {
          const { twitch, youtube, list } = await open(size)
          expect(Math.abs(twitch.card.top - youtube.card.top), 'same row').toBeLessThanOrEqual(1)
          expect(youtube.card.left, 'second column').toBeGreaterThan(twitch.card.right)
          expect(Math.abs(twitch.card.width - youtube.card.width), 'equal width').toBeLessThanOrEqual(1)
          expect(Math.abs(twitch.card.height - youtube.card.height), 'equal height').toBeLessThanOrEqual(1)
          expect(Math.abs(twitch.card.left - list.x) + Math.abs(youtube.card.right - (list.x + list.width)), 'the two fill the list').toBeLessThanOrEqual(1)
          for (const [label, { card, parts }] of [['twitch', twitch], ['youtube', youtube]] as const) {
            // The padding below the button equals the padding left of it
            expect(Math.abs((card.bottom - parts.button!.bottom) - (parts.button!.left - card.left)), `${label}: button at the card bottom`).toBeLessThanOrEqual(2)
            expect(parts.button!.top, `${label}: button below the header`).toBeGreaterThanOrEqual(parts.avatar!.bottom)
          }
          expectTidy(twitch, `twitch ${device}`)
          expectTidy(youtube, `youtube ${device}`)
          await noHScroll(page)
          await axe(`axe ${device}`)
        })
      }
      await test.step('375px: one column, each card stacked inside, no sideways scroll', async () => {
        const { twitch, youtube, list } = await open(PHONE)
        expect(youtube.card.top, 'second card below the first').toBeGreaterThan(twitch.card.bottom)
        for (const [label, boxes] of [['twitch', twitch], ['youtube', youtube]] as const) {
          expect(Math.abs(boxes.card.width - list.width), `${label}: full width`).toBeLessThanOrEqual(1)
          expectStacked(boxes, label)
          expectTidy(boxes, label)
        }
        await noHScroll(page)
        await axe('axe 375px')
      })
      expect(errors).toEqual([])
    } finally {
      await dropOwner(o)
    }
  })

  const videos = (page: Page) => page.getByTestId('recent-streams').getByRole('link')
  const HEADING = { name: '最近直播 · Recent streams' }

  test('CHN-12 recent streams: none, one or the six newest, each opening Twitch in a new tab', async ({ page }) => {
    const errors = watchErrors(page, BROKEN)
    await test.step('a channel without videos has no heading and no row', async () => {
      await openChannels(page, UNCHECKED)
      await expect(page.getByRole('heading', HEADING)).toHaveCount(0)
      await expect(page.getByTestId('recent-streams')).toHaveCount(0)
    })
    await test.step('one video', async () => {
      await openChannels(page, INACTIVE)
      await expect(videos(page)).toHaveCount(1)
    })
    await test.step('six newest listed videos, with length, date, link and name', async () => {
      await openChannels(page, ACTIVE)
      await expect(page.getByRole('heading', HEADING)).toBeVisible()
      await expect(videos(page)).toHaveCount(6)
      await expect(page.getByTestId('recent-streams')).not.toContainText(/removed from Twitch|seventh, not shown/)
      const first = videos(page).first()
      await expect(first).toHaveAttribute('href', 'https://www.twitch.tv/videos/8810004101')
      await expect(first).toHaveAttribute('target', '_blank')
      await expect(first).toHaveAttribute('rel', 'noopener noreferrer')
      await expect(first).toHaveAccessibleName(/3:08:33.*building the fern bridge.*Watch on Twitch, opens in a new tab/)
      await expect(videos(page).nth(2)).toContainText('0:45')
      await expect(videos(page).nth(3)).not.toContainText('0:00')
      await expect(videos(page).nth(1).getByTestId('video-fallback')).toBeVisible()
      await noHScroll(page)
    })
    await test.step('all six run newest first, each showing its UTC date', async () => {
      const res = await page.request.get(`/api/members/${ACTIVE}/profile`)
      const { channels } = await res.json() as { channels: { videos: { started_at: string }[] }[] }
      for (const [i, { started_at }] of channels[0]!.videos.entries()) {
        const at = new Date(started_at)
        await expect(videos(page).nth(i)).toHaveAttribute('href', `https://www.twitch.tv/videos/881000410${i + 1}`)
        await expect(videos(page).nth(i)).toContainText(`${at.getUTCFullYear()}年${at.getUTCMonth() + 1}月${at.getUTCDate()}日`)
      }
    })
    expect(errors).toEqual([])
  })

  test('CHN-13 a long title is clamped to two lines and a broken thumbnail shows the Twitch icon', async ({ page }) => {
    await page.setViewportSize(PHONE)
    await openChannels(page, INACTIVE)
    const card = videos(page).first()
    await expect(card.getByTestId('video-fallback')).toBeVisible()
    await expect(card.locator('img')).toHaveCount(0)
    const lines = await card.locator('h3').evaluate(h => h.clientHeight / parseFloat(getComputedStyle(h).lineHeight))
    expect(Math.round(lines)).toBe(2)
    await noHScroll(page)
  })

  test('CHN-14 on a 375px phone the row scrolls itself and every video is reachable by keyboard', async ({ page }) => {
    await page.setViewportSize(PHONE)
    await openChannels(page, ACTIVE)
    const list = page.getByTestId('recent-streams')
    expect(await list.evaluate(l => l.scrollWidth > l.clientWidth)).toBe(true)
    await page.getByTestId('channel-link').focus()
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press('Tab')
      const link = videos(page).nth(i)
      await expect(link).toBeFocused()
      // The ring is drawn outside the link (offset + width): the scroll container must leave room for it
      await expect.poll(() => link.evaluate((a) => {
        const [box, frame, style] = [a.getBoundingClientRect(), a.parentElement!.getBoundingClientRect(), getComputedStyle(a)]
        const ring = style.outlineStyle === 'none' ? 0 : parseFloat(style.outlineWidth) + parseFloat(style.outlineOffset)
        return ring > 0 && Math.min(box.left - frame.left, frame.right - box.right, box.top - frame.top, frame.bottom - box.bottom) >= ring - 0.5
      }), `video ${i + 1}: ring drawn and not clipped`).toBe(true)
      await noHScroll(page)
    }
  })

  test('CHN-15 the recent streams row passes axe in light and dark', async ({ page }) => {
    for (const scheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: scheme })
      await openChannels(page, ACTIVE)
      await expect(videos(page)).toHaveCount(6)
      await iconsLoaded(page)
      const res = await new AxeBuilder({ page }).include('[data-testid="recent-streams"]').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
      expect(res.violations.filter(v => v.impact === 'serious' || v.impact === 'critical').map(v => v.id), scheme).toEqual([])
    }
  })

  test('CHN-16 thumbnails wait for the Channels tab, then show', async ({ page }) => {
    const errors = watchErrors(page)
    const requested: string[] = []
    page.on('request', (r) => {
      if (r.url().startsWith('https://static-cdn.jtvnw.net/')) requested.push(r.url())
    })
    await test.step('on Overview the hidden row asks for no thumbnail', async () => {
      await page.goto(`/profiles/${ACTIVE}`)
      await hydrated(page)
      await page.waitForLoadState('networkidle')
      await expect(videos(page)).toHaveCount(0) // hidden: out of the accessibility tree
      await expect(page.getByTestId('recent-streams').locator('img')).toHaveCount(5)
      expect(requested).toEqual([])
    })
    await test.step('open the tab: all five images load, only the null one shows the icon', async () => {
      await page.getByRole('tab', { name: CHANNELS }).click()
      for (const img of await page.getByTestId('recent-streams').locator('img').all()) {
        await img.scrollIntoViewIfNeeded()
        await expect.poll(() => img.evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth > 0)).toBe(true)
      }
      await expect(page.getByTestId('video-fallback')).toHaveCount(1)
      expect(requested.length).toBeGreaterThan(0)
    })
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
    const two = owner(206)
    await addTwoChannelOwner(two)
    try {
      await page.setViewportSize(DESKTOP)
      await openChannels(page, two.id)
      await expect(page.getByTestId('channel-link')).toHaveCount(2)
      await iconsLoaded(page)
      await page.screenshot({ path: join(dir, 'channels-tab-two-channels-desktop.png'), fullPage: true, animations: 'disabled' })
    } finally {
      await dropOwner(two)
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
