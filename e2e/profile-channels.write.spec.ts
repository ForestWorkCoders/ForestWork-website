// Profile Channels tab (#500). Date: 2026-12-26. Dev URL: the local stack (`pnpm e2e:local`, or --serve on http://127.0.0.1:3100).
// WRITES member_linked_accounts, creator_overrides and throwaway members. Runs only via `pnpm e2e:local e2e/profile-channels.write.spec.ts`.
// Scenarios: CHN-01 tab present / absent per creator state; CHN-02 card content and channel link; CHN-03 ?tab=channels deep link
//   and URL; CHN-04 public API carries no private fields; CHN-05 375px owner row with all six tabs (scroll, labels, indicator,
//   focus ring); CHN-06 unlink + re-link keeps an 'off' override hidden; CHN-07 axe (light + dark, desktop + phone);
//   CHN-08 screenshots (SHOTS=1 only); CHN-09 one card takes half the tab at 1280px and 640px; CHN-10 one card is full
//   width at 375px; CHN-11 two channels: side by side at equal height at 1280px and 640px, stacked at 375px, axe.
//   CHN-12 recent streams: 0 / 1 / 6 cards, badges, new-tab links, hidden videos; CHN-13 long title and broken thumbnail
//   fallback; CHN-14 375px keyboard reach, focus ring, no page sideways scroll; CHN-15 axe on the row, light and dark;
//   CHN-16 no thumbnail request while the tab is hidden, thumbnails (not the fallback) once it is opened.
//   CHN-17 banner image / none / broken, Partner and Inactive badges, description shown, clamped or absent.
//   In-page player (added 2026-12-31): CHN-18 a click plays above the row (no Twitch player request before it; the whole
//   player is then in the window, below the header); CHN-19 replace, keyboard open and close, Ctrl/meta click; CHN-20 narrow
//   widths keep new-tab links, both sides of the 534px boundary; CHN-21 narrowing or leaving the tab removes the player;
//   CHN-22 cards stay links inside a frame; CHN-23 axe with the player open; CHN-24 player screenshots (SHOTS=1 only).
//   "Live now" (added 2026-12-31): CHN-25 the real endpoint says the same "not live" for every kind of member, 400 for a bad id;
//   CHN-26 asked once, only when the tab opens; CHN-27 member to member navigation resets the state; CHN-28 badge, button,
//   keyboard, live player and close; CHN-29 one player between live and past video; CHN-30 channel without videos; CHN-31 not
//   live / 500 / network failure; CHN-32 narrow: badge, no button; CHN-33 in a frame: no button; CHN-34 narrowing or leaving
//   removes the live player; CHN-35 axe; CHN-36 screenshots (SHOTS=1 only).
// Every Twitch host is stubbed in every test: no test reaches Twitch, and the seed's thumbnail and banner paths are invented.
// The server's own Twitch call cannot be stubbed from the browser: run without TWITCH_CLIENT_ID / TWITCH_CLIENT_SECRET (it
// then answers "not live"), and the live state is stubbed with page.route on /api/members/*/live.
// Preconditions: supabase/seed/70_creator_channels.sql (members ...041-046, read only here), the docker container
// supabase_db_forestwork (mahjong.participants is SELECT-only for the API, so the 6-tab owner gets its row through psql).
// Own members, one per test (+10 per --repeat-each run), none in the seed: 900000000000000201 (CHN-05), ...203 (CHN-06),
// ...204 and ...206 (CHN-08), ...205 (CHN-11), ...207 (CHN-30).
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { BrowserContext, Locator, Page, Route } from '@playwright/test'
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
const SHOTS_DEFAULT = 'D:/Owner/Documents/GitHub/ForestWorkWebsite-FixedCommitTimeline/5. Screenshots'
const PHONE = { width: 375, height: 812 }
const DESKTOP = { width: 1280, height: 800 }
/** Tailwind's sm breakpoint, the narrowest width with two columns. */
const SM = { width: 640, height: 800 }
const TABS = ['總覽 · Overview', '雀魂 · Mahjong', '卡片 · Cards', '頻道 · Channels', '連結 · Links', '我的金鑰 · My keys']
const CHANNELS = '頻道 · Channels'
const BANNER = 'https://static-cdn.jtvnw.net/seed/banner.png'
const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkaPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64')
/** The one seeded image (a thumbnail and a banner) that answers 404 on purpose; its console error is the only one a test forgives. */
const BROKEN = 'https://static-cdn.jtvnw.net/seed/missing.jpg'
/** ?tab= value per TABS index; '' = Overview, which keeps no param. */
const TAB_VALUES = ['', 'mahjong', 'cards', 'channels', 'links', 'keys']
/** twitch.tv and every subdomain of it (player, www, embed, ...). */
const TWITCH = /^https?:\/\/([a-z0-9-]+\.)*twitch\.tv([/?:]|$)/
/** Stands in for the player and for channel / video pages. Accessible on its own, so axe (which scans frames) judges our page. */
const TWITCH_STUB = '<!doctype html><html lang="en"><head><title>Twitch stub</title></head><body style="margin:0;background:#fff;color:#000"><main><h1>Twitch stub</h1><button type="button">Play</button></main></body></html>'
/** The narrowest window whose Channels tab is 534px wide, the least a 300px high 16:9 player needs. */
const PLAYS_FROM = { width: 566, height: 800 }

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

/** A member with two channels: the Twitch one has a banner and a description, the YouTube one only a name (never checked). */
async function addTwoChannelOwner(o: Owner) {
  await addOwner(o)
  const n = o.id.slice(-3)
  const login = `e2e_moss_live_${n}`
  expect((await rest(`member_linked_accounts?discord_id=eq.${o.id}&provider=eq.twitch`, 'PATCH', {
    name: login, is_active: true, last_active_at: new Date(Date.now() - 2 * 86_400_000).toISOString(), activity_checked_at: new Date().toISOString(),
    channel: { login, display_name: 'MossLive', avatar_url: '/android-chrome-192x192.png', broadcaster_type: 'affiliate', live_since: null, offline_image_url: BANNER, description: 'Invented moss workshop.' }
  })).ok).toBe(true)
  await insert('member_linked_accounts', {
    discord_id: o.id, provider: 'youtube', provider_account_id: `UCe2e_channel_0000000${n}`, name: 'Moss Workshop',
    show_on_profile: true, creator_since: new Date().toISOString()
  })
}

/** Page boxes of one card and its parts; null for a part the card does not have. textCut: text wider than its own box. */
const cardBoxes = (page: Page, provider: 'twitch' | 'youtube') => page.getByTestId(`channel-card-${provider}`).evaluate((card) => {
  const byId = (id: string) => card.querySelector(`[data-testid="${id}"]`)
  const name = card.querySelector('h2')!
  const top = name.parentElement!.previousElementSibling!
  const parts = {
    banner: (byId('channel-banner') ?? byId('channel-banner-fallback'))!.parentElement,
    avatar: top.firstElementChild,
    platform: top.lastElementChild,
    name,
    handle: name.nextElementSibling,
    partner: byId('channel-partner'),
    inactive: byId('channel-inactive'),
    description: byId('channel-description'),
    date: byId('channel-last-active'),
    button: byId('channel-link')
  }
  const box = (e: Element) => {
    const { left, right, top, bottom, width, height } = e.getBoundingClientRect()
    return { left, right, top, bottom, width, height }
  }
  return {
    card: box(card),
    parts: Object.fromEntries(Object.entries(parts).map(([k, e]) => [k, e && box(e)])) as Record<keyof typeof parts, ReturnType<typeof box> | null>,
    textCut: Object.entries(parts).filter(([k, e]) => ['name', 'handle', 'description', 'date', 'button'].includes(k) && e && e.scrollWidth > e.clientWidth + 1).map(([k]) => k)
  }
})
type CardBoxes = Awaited<ReturnType<typeof cardBoxes>>

/** Every part is inside the card, no two parts overlap (bar the avatar on the banner) and no text spills out of its box. */
function expectTidy({ card, parts, textCut }: CardBoxes, label: string) {
  const present = Object.entries(parts).flatMap(([k, b]) => b ? [[k, b] as const] : [])
  for (const [i, [k, a]] of present.entries()) {
    expect(a.width * a.height, `${label}: ${k} has a size`).toBeGreaterThan(0)
    expect(a.left >= card.left - 0.5 && a.right <= card.right + 0.5 && a.top >= card.top - 0.5 && a.bottom <= card.bottom + 0.5, `${label}: ${k} inside the card`).toBe(true)
    for (const [other, b] of present.slice(i + 1)) {
      if (k === 'banner' && other === 'avatar') continue
      const overlap = Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5
      expect(overlap, `${label}: ${k} overlaps ${other}`).toBe(false)
    }
  }
  expect(textCut, `${label}: text cut off`).toEqual([])
}

/** Banner flush on top, avatar across its lower edge, platform icon off the picture, button in the bottom right corner. */
function expectLayout({ card, parts }: CardBoxes, label: string) {
  const { banner, avatar, platform, date, button } = parts
  expect(Math.abs(banner!.left - card.left) + Math.abs(banner!.right - card.right) + Math.abs(banner!.top - card.top), `${label}: banner flush`).toBeLessThanOrEqual(1.5)
  expect(Math.abs(banner!.width / banner!.height - 2.5), `${label}: banner 5:2`).toBeLessThanOrEqual(0.05)
  expect(avatar!.top < banner!.bottom && avatar!.bottom > banner!.bottom, `${label}: avatar across the banner edge`).toBe(true)
  expect(platform!.top, `${label}: platform icon off the banner`).toBeGreaterThanOrEqual(banner!.bottom)
  const inset = avatar!.left - card.left
  expect(Math.abs((card.right - button!.right) - inset), `${label}: button at the right`).toBeLessThanOrEqual(1)
  expect(Math.abs((card.bottom - button!.bottom) - inset), `${label}: button at the card bottom`).toBeLessThanOrEqual(2)
  if (date) expect(date.right <= button!.left || date.bottom <= button!.top, `${label}: date left of or above the button`).toBe(true)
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

  test.beforeEach(async ({ page, context }) => {
    await context.route(TWITCH, route => route.fulfill({ contentType: 'text/html', body: TWITCH_STUB })) // context: covers popups too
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
      for (const leak of [account, 'provider_account_id', 'creator_since', 'creator_override', 'setting', 'activity_checked_at', 'live_days', 'live_since', 'broadcaster_type', 'offline_image_url', 'show_on_profile', 'is_active', 'listed', 'removed from Twitch', 'switched off one', 'hidden link one', '88100045', '88100046']) {
        expect(body, `${id}: ${leak}`).not.toContain(leak)
      }
      const { channels, links } = JSON.parse(body) as { channels: object[], links: object[] }
      expect(channels).toHaveLength(id === ACTIVE || id === INACTIVE ? 1 : 0)
      for (const c of channels) expect(Object.keys(c).sort()).toEqual(['avatar_url', 'banner_url', 'description', 'inactive', 'last_active_at', 'login', 'name', 'partner', 'provider', 'url', 'videos'])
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

  test('CHN-09 a single card takes half the tab, left aligned, from 640px up', async ({ page }) => {
    const errors = watchErrors(page, BROKEN)
    for (const [device, size] of [['1280px', DESKTOP], ['640px', SM]] as const) {
      for (const [state, id, provider] of oneCard) {
        await test.step(`${state}, ${device}`, async () => {
          const label = `${state} ${device}`
          await page.setViewportSize(size)
          await openChannels(page, id)
          await expect(page.getByTestId(`channel-card-${provider}`)).toBeVisible()
          await iconsLoaded(page)
          const boxes = await cardBoxes(page, provider)
          const list = (await page.getByTestId('channels-tab').boundingBox())!
          const panel = (await page.getByRole('tabpanel', { name: CHANNELS }).boundingBox())!
          expect(Math.abs(list.width - panel.width), `${label}: list fills the tab`).toBeLessThanOrEqual(1)
          expect(Math.abs(boxes.card.width - (list.width - 12) / 2), `${label}: card is one of two columns`).toBeLessThanOrEqual(1)
          expect(Math.abs(boxes.card.left - list.x), `${label}: left aligned`).toBeLessThanOrEqual(1)
          expectLayout(boxes, label)
          expectTidy(boxes, label)
          await noHScroll(page)
        })
      }
    }
    expect(errors).toEqual([])
  })

  test('CHN-10 on a 375px phone a single card is full width with a tall enough button', async ({ page }) => {
    const errors = watchErrors(page, BROKEN)
    await page.setViewportSize(PHONE)
    for (const [state, id, provider] of oneCard) {
      await test.step(state, async () => {
        await openChannels(page, id)
        await expect(page.getByTestId(`channel-card-${provider}`)).toBeVisible()
        await iconsLoaded(page)
        const boxes = await cardBoxes(page, provider)
        const list = (await page.getByTestId('channels-tab').boundingBox())!
        expect(Math.abs(boxes.card.width - list.width), `${state}: card as wide as the list`).toBeLessThanOrEqual(1)
        expect(boxes.parts.button!.height, `${state}: button height`).toBeGreaterThanOrEqual(44)
        expectLayout(boxes, state)
        expectTidy(boxes, state)
        await noHScroll(page)
      })
    }
    expect(errors).toEqual([])
  })

  test('CHN-11 two channels sit side by side at equal height on desktop and stack on a phone', async ({ page }) => {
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
    const both = (twitch: CardBoxes, youtube: CardBoxes) => [['twitch', twitch], ['youtube', youtube]] as const
    try {
      for (const [device, size] of [['1280px', DESKTOP], ['640px', SM]] as const) {
        await test.step(`${device}: side by side, equal width and height, bottom rows level`, async () => {
          const { twitch, youtube, list } = await open(size)
          expect(Math.abs(twitch.card.top - youtube.card.top), 'same row').toBeLessThanOrEqual(1)
          expect(youtube.card.left, 'second column').toBeGreaterThan(twitch.card.right)
          expect(Math.abs(twitch.card.width - youtube.card.width), 'equal width').toBeLessThanOrEqual(1)
          expect(Math.abs(twitch.card.height - youtube.card.height), 'equal height').toBeLessThanOrEqual(1)
          expect(Math.abs(twitch.parts.button!.bottom - youtube.parts.button!.bottom), 'bottom rows level').toBeLessThanOrEqual(1)
          expect(Math.abs(twitch.card.left - list.x) + Math.abs(youtube.card.right - (list.x + list.width)), 'the two fill the list').toBeLessThanOrEqual(1)
          for (const [label, boxes] of both(twitch, youtube)) {
            expectLayout(boxes, `${label} ${device}`)
            expectTidy(boxes, `${label} ${device}`)
          }
          await expect(page.getByTestId('channel-partner')).toHaveCount(0) // affiliate is not Partner
          await noHScroll(page)
          await axe(`axe ${device}`)
        })
      }
      await test.step('375px: one column, no sideways scroll', async () => {
        const { twitch, youtube, list } = await open(PHONE)
        expect(youtube.card.top, 'second card below the first').toBeGreaterThan(twitch.card.bottom)
        for (const [label, boxes] of both(twitch, youtube)) {
          expect(Math.abs(boxes.card.width - list.width), `${label}: full width`).toBeLessThanOrEqual(1)
          expectLayout(boxes, label)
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

  test('CHN-17 banner, badges and description follow what is stored', async ({ page }) => {
    const errors = watchErrors(page, BROKEN)
    const banner = page.getByTestId('channel-banner')
    const fallback = page.getByTestId('channel-banner-fallback')
    const partner = page.getByTestId('channel-partner')
    const description = page.getByTestId('channel-description')
    await test.step('Partner with a banner and a description', async () => {
      await openChannels(page, ACTIVE)
      await expect(banner).toHaveAttribute('src', BANNER)
      await expect.poll(() => banner.evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth > 0)).toBe(true)
      await expect(fallback).toHaveCount(0)
      await expect(partner).toHaveText('Twitch Partner')
      await expect(description).toHaveText('Invented channel about building a fern bridge.')
    })
    await test.step('broken banner, Partner and Inactive together, long description clamped to two lines', async () => {
      await page.setViewportSize(PHONE)
      await openChannels(page, INACTIVE)
      await expect(fallback).toBeVisible()
      await expect(banner).toHaveCount(0)
      await expect(partner).toBeVisible()
      await expect(page.getByTestId('channel-inactive')).toBeVisible()
      const lines = await description.evaluate(p => p.clientHeight / parseFloat(getComputedStyle(p).lineHeight))
      expect(Math.round(lines)).toBe(2)
      await noHScroll(page)
    })
    await test.step('nothing cached: fallback, no badge, no description', async () => {
      await openChannels(page, UNCHECKED)
      await expect(fallback).toBeVisible()
      await expect(banner).toHaveCount(0)
      await expect(partner).toHaveCount(0)
      await expect(description).toHaveCount(0)
    })
    expect(errors).toEqual([])
  })

  const videos = (page: Page) => page.getByTestId('recent-streams').getByRole('link')
  const HEADING = { name: '最近直播 · Recent streams' }

  test('CHN-12 recent streams: none, one or the six newest, each a Twitch link that plays on this page', async ({ page }) => {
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
      await expect(first).toHaveAccessibleName(/3:08:33.*building the fern bridge.*Play on this page/)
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
  test('CHN-08 screenshots of the channel cards and the six-tab phone row (SHOTS=1)', async ({ page, context, baseURL }) => {
    test.skip(!process.env.SHOTS, 'set SHOTS=1 to write screenshots')
    test.setTimeout(90_000)
    const dir = process.env.SHOTS_DIR || SHOTS_DEFAULT
    mkdirSync(dir, { recursive: true })
    const two = owner(206)
    const shoot = async (state: string, id: string) => {
      for (const scheme of ['light', 'dark'] as const) {
        for (const [device, size] of [['desktop', DESKTOP], ['phone', PHONE]] as const) {
          await page.emulateMedia({ colorScheme: scheme })
          await page.setViewportSize(size)
          await openChannels(page, id)
          await iconsLoaded(page)
          await page.screenshot({ path: join(dir, `channel-card-${state}-${device}-${scheme}.png`), fullPage: true, animations: 'disabled' })
        }
      }
    }
    await addTwoChannelOwner(two)
    try {
      await shoot('one', ACTIVE)
      await shoot('two', two.id)
      await shoot('no-image', UNCHECKED)
    } finally {
      await dropOwner(two)
    }
    await page.emulateMedia({ colorScheme: 'light' })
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

  // In-page Twitch player
  const player = (page: Page) => page.locator('iframe[src*="player.twitch.tv"]')
  const closeButton = (page: Page) => page.getByRole('button', { name: '關閉 · Close' })
  const watchLink = (page: Page) => page.getByRole('link', { name: /^在 Twitch 觀看 · Watch on Twitch/ })
  const PLAYS_HERE = /Play on this page/
  const NEW_TAB = /Watch on Twitch, opens in a new tab/
  const videoUrl = (n: number) => `https://www.twitch.tv/videos/881000410${n}`
  const playerRequests = (context: BrowserContext) => {
    const seen: string[] = []
    context.on('request', (r) => {
      if (new URL(r.url()).hostname === 'player.twitch.tv') seen.push(r.url())
    })
    return seen
  }
  const expectSrc = async (page: Page, baseURL: string, n: number) => {
    await expect(player(page)).toHaveCount(1)
    const src = new URL((await player(page).getAttribute('src'))!)
    expect(src.origin).toBe('https://player.twitch.tv')
    expect(Object.fromEntries(src.searchParams)).toEqual({ video: `v881000410${n}`, parent: new URL(baseURL).hostname, autoplay: 'true' })
  }
  /** The card stays a link: activating it opens Twitch (stubbed) in a new tab and no player appears. */
  const expectOpensTab = async (page: Page, card: Locator, url: string, modifiers?: ('ControlOrMeta')[]) => {
    const [popup] = await Promise.all([page.context().waitForEvent('page'), card.click({ modifiers })])
    await expect(popup).toHaveURL(url)
    await expect(popup.getByRole('heading', { name: 'Twitch stub' })).toBeVisible()
    await popup.close()
    await expect(player(page)).toHaveCount(0)
  }
  const tabWidth = async (page: Page) => (await page.getByTestId('channels-tab').boundingBox())!.width

  test('CHN-18 a click plays the stream above the card row, uncovered, focused, and only then asks Twitch', async ({ page, context, baseURL }) => {
    const errors = watchErrors(page, BROKEN)
    const asked = playerRequests(context)
    await test.step('open the tab at 1280px: six cards that play here, and nothing asked of the player yet', async () => {
      await openChannels(page, ACTIVE)
      await expect(videos(page)).toHaveCount(6)
      await expect(videos(page).first()).toHaveAccessibleName(PLAYS_HERE)
      await page.waitForLoadState('networkidle')
      await expect(player(page)).toHaveCount(0)
      expect(asked).toEqual([])
    })
    await test.step('click the first card: one player above the row, no new tab', async () => {
      await videos(page).first().click()
      await expectSrc(page, baseURL!, 1)
      await expect(player(page)).toBeFocused()
      await expect(player(page)).toHaveAttribute('title', 'Seed stream: building the fern bridge')
      await expect(videos(page).first()).toHaveAttribute('aria-current', 'true')
      expect(context.pages()).toHaveLength(1)
      expect(asked).toHaveLength(1)
      const [frame, list] = [(await player(page).boundingBox())!, (await page.getByTestId('recent-streams').boundingBox())!]
      expect(frame.width).toBeGreaterThanOrEqual(400)
      expect(frame.height).toBeGreaterThanOrEqual(300)
      expect(frame.y + frame.height, 'player ends above the card row').toBeLessThanOrEqual(list.y)
    })
    await test.step('nothing covers the player', async () => {
      await player(page).evaluate(f => f.scrollIntoView({ block: 'center' }))
      const covered = await player(page).evaluate((f) => {
        const r = f.getBoundingClientRect()
        const [xs, ys] = [[r.left + 16, r.left + r.width / 2, r.right - 16], [r.top + 16, r.top + r.height / 2, r.bottom - 16]]
        return xs.flatMap(x => ys.filter(y => document.elementFromPoint(x, y) !== f).map(y => `${Math.round(x)},${Math.round(y)}`))
      })
      expect(covered).toEqual([])
    })
    await test.step('the title link opens the video on Twitch in a new tab', async () => {
      await expect(watchLink(page)).toHaveAttribute('href', videoUrl(1))
      await expect(watchLink(page)).toHaveAttribute('target', '_blank')
      await expect(watchLink(page)).toHaveAttribute('rel', 'noopener noreferrer')
      await expect(watchLink(page)).toHaveAccessibleName(/opens in a new tab/)
      const [popup] = await Promise.all([context.waitForEvent('page'), watchLink(page).click()])
      await expect(popup).toHaveURL(videoUrl(1))
      await popup.close()
    })
    expect(errors).toEqual([])
  })

  test('CHN-18b after a click the whole player is in the window, below the header', async ({ page }) => {
    for (const size of [DESKTOP, { width: 1366, height: 768 }]) {
      for (const block of ['end', 'center'] as const) {
        await test.step(`${size.width}x${size.height}, card row at ${block}`, async () => {
          await page.setViewportSize(size)
          await openChannels(page, ACTIVE)
          await iconsLoaded(page)
          const card = videos(page).first()
          await card.evaluate((c, b) => c.scrollIntoView({ block: b }), block)
          await card.click()
          await expect(player(page)).toBeFocused()
          const header = (await page.locator('header').first().boundingBox())!
          const frame = (await player(page).boundingBox())!
          expect.soft(frame.y, 'player starts below the header').toBeGreaterThanOrEqual(header.y + header.height)
          expect.soft(frame.y + frame.height, 'player ends inside the window').toBeLessThanOrEqual(size.height)
        })
      }
    }
  })

  test('CHN-19 another card replaces the player, the keyboard opens and closes it, Ctrl or meta click does not open it', async ({ page, context, baseURL }) => {
    const errors = watchErrors(page, BROKEN)
    const asked = playerRequests(context)
    await openChannels(page, ACTIVE)
    await test.step('Ctrl / meta click opens Twitch in a new tab and no player', async () => {
      await expectOpensTab(page, videos(page).nth(1), videoUrl(2), ['ControlOrMeta'])
      expect(asked).toEqual([])
    })
    await test.step('Enter on a focused card opens the player and focus moves into it', async () => {
      await videos(page).first().focus()
      await page.keyboard.press('Enter')
      await expectSrc(page, baseURL!, 1)
      await expect(player(page)).toBeFocused()
    })
    await test.step('choosing another card replaces the player: still exactly one', async () => {
      await videos(page).nth(2).click()
      await expectSrc(page, baseURL!, 3)
      await expect(player(page)).toBeFocused()
      await expect(watchLink(page)).toHaveAttribute('href', videoUrl(3))
      await expect(videos(page).nth(2)).toHaveAttribute('aria-current', 'true')
      await expect(videos(page).first()).not.toHaveAttribute('aria-current')
    })
    await test.step('Tab out of the player to Close, press Enter: focus returns to the chosen card', async () => {
      const inside = page.frameLocator('iframe[src*="player.twitch.tv"]').getByRole('button', { name: 'Play' })
      await page.keyboard.press('Tab')
      await expect(inside).toBeFocused()
      await page.keyboard.press('Tab')
      await expect(watchLink(page)).toBeFocused()
      await page.keyboard.press('Tab')
      await expect(closeButton(page)).toBeFocused()
      await page.keyboard.press('Enter')
      await expect(player(page)).toHaveCount(0)
      await expect(videos(page).nth(2)).toBeFocused()
      await expect(videos(page).nth(2)).not.toHaveAttribute('aria-current')
    })
    expect(errors).toEqual([])
  })

  test('CHN-20 where the tab is under 534px wide the cards stay new-tab links', async ({ page, context }) => {
    const errors = watchErrors(page, BROKEN)
    const asked = playerRequests(context)
    for (const size of [PHONE, { width: PLAYS_FROM.width - 1, height: 800 }]) {
      await test.step(`${size.width}px: new-tab link, no player, no sideways scroll`, async () => {
        await page.setViewportSize(size)
        await openChannels(page, ACTIVE)
        await page.waitForLoadState('networkidle')
        expect(await tabWidth(page)).toBeLessThan(534)
        const card = videos(page).first()
        await expect(card).toHaveAccessibleName(NEW_TAB)
        await expect(card).toHaveAttribute('target', '_blank')
        await noHScroll(page)
        await expectOpensTab(page, card, videoUrl(1))
        await noHScroll(page)
        expect(asked).toEqual([])
      })
    }
    await test.step(`${PLAYS_FROM.width}px: the card plays here, at least 300px high, no sideways scroll`, async () => {
      await page.setViewportSize(PLAYS_FROM)
      await openChannels(page, ACTIVE)
      expect(await tabWidth(page)).toBeGreaterThanOrEqual(534)
      await expect(videos(page).first()).toHaveAccessibleName(PLAYS_HERE)
      await videos(page).first().click()
      await expect(player(page)).toBeFocused()
      expect((await player(page).boundingBox())!.height).toBeGreaterThanOrEqual(300)
      await noHScroll(page)
    })
    expect(errors).toEqual([])
  })

  test('CHN-21 narrowing the window or leaving the tab removes the player', async ({ page }) => {
    const errors = watchErrors(page, BROKEN)
    await openChannels(page, ACTIVE)
    await test.step('narrow the window: the player goes and the cards become new-tab links', async () => {
      await videos(page).first().click()
      await expect(player(page)).toHaveCount(1)
      await page.setViewportSize(PHONE)
      await expect(player(page)).toHaveCount(0)
      await expect(videos(page).first()).toHaveAccessibleName(NEW_TAB)
      await noHScroll(page)
    })
    await test.step('widen again: cards play here, the old player does not come back', async () => {
      await page.setViewportSize(DESKTOP)
      await expect(videos(page).first()).toHaveAccessibleName(PLAYS_HERE)
      await expect(player(page)).toHaveCount(0)
    })
    await test.step('switch to Overview: the player is removed, not just hidden, and stays gone on return', async () => {
      await videos(page).first().click()
      await expect(player(page)).toHaveCount(1)
      await page.getByRole('tab', { name: TABS[0] }).click()
      await expect(player(page)).toHaveCount(0)
      await page.getByRole('tab', { name: CHANNELS }).click()
      await expect(videos(page).first()).toHaveAccessibleName(PLAYS_HERE)
      await expect(player(page)).toHaveCount(0)
    })
    expect(errors).toEqual([])
  })

  test('CHN-22 inside a frame the cards stay links', async ({ page, context, baseURL }) => {
    const asked = playerRequests(context)
    const host = `${baseURL}/e2e-frame-host`
    await page.route(host, route => route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><title>host</title><iframe title="embedded profile" src="/profiles/${ACTIVE}?tab=channels" style="width:1200px;height:760px;border:0"></iframe>`
    }))
    await page.goto(host)
    const embedded = page.frameLocator('iframe[title="embedded profile"]')
    const card = embedded.getByTestId('recent-streams').getByRole('link').first()
    await expect(card).toBeVisible()
    const inner = page.frames().find(f => f.url().includes('/profiles/'))!
    await inner.waitForFunction(() => window.useNuxtApp?.().isHydrating === false)
    expect((await embedded.getByTestId('channels-tab').boundingBox())!.width, 'wide enough to play outside a frame').toBeGreaterThanOrEqual(534)
    await expect(card).toHaveAccessibleName(NEW_TAB)
    await expectOpensTab(page, card, videoUrl(1))
    await expect(embedded.locator('iframe[src*="player.twitch.tv"]')).toHaveCount(0)
    expect(asked).toEqual([])
  })

  test('CHN-23 the tab passes axe with the player open, light and dark', async ({ page }) => {
    const found: object[] = []
    for (const scheme of ['light', 'dark'] as const) {
      await test.step(scheme, async () => {
        await page.emulateMedia({ colorScheme: scheme })
        await openChannels(page, ACTIVE)
        await expect(page.locator('html')).toHaveClass(new RegExp(scheme))
        await videos(page).first().click()
        await expect(page.frameLocator('iframe[src*="player.twitch.tv"]').getByRole('button', { name: 'Play' })).toBeVisible()
        await iconsLoaded(page)
        const res = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
        found.push(...res.violations.map(v => ({ scheme, id: v.id, impact: v.impact, count: v.nodes.length, example: v.nodes[0]!.target.join(' ') })))
      })
    }
    if (found.length) writeFileSync(test.info().outputPath('a11y-violations.json'), JSON.stringify(found, null, 2))
    expect((found as { impact: string }[]).filter(v => v.impact === 'serious' || v.impact === 'critical')).toEqual([])
  })

  test('CHN-24 screenshots of the player (SHOTS=1)', async ({ page }) => {
    test.skip(!process.env.SHOTS, 'set SHOTS=1 to write screenshots')
    const dir = process.env.SHOTS_DIR || SHOTS_DEFAULT
    mkdirSync(dir, { recursive: true })
    for (const scheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: scheme })
      await openChannels(page, ACTIVE)
      await iconsLoaded(page)
      await videos(page).first().click()
      await expect(player(page)).toBeFocused()
      await player(page).evaluate(f => f.scrollIntoView({ block: 'center' }))
      await page.screenshot({ path: join(dir, `channel-player-desktop-${scheme}.png`), animations: 'disabled' })
    }
    // 375px has no player: the shot is the row of new-tab links
    await page.emulateMedia({ colorScheme: 'light' })
    await page.setViewportSize(PHONE)
    await openChannels(page, ACTIVE)
    await iconsLoaded(page)
    await page.screenshot({ path: join(dir, 'channel-player-phone.png'), fullPage: true, animations: 'disabled' })
  })

  // "Live now": the server's answer is stubbed per member; other members reach the real endpoint
  const LIVE = { live: true, title: 'Stubbed live: building the moss bridge', started_at: '2026-12-31T08:00:00Z' }
  const NOT_LIVE = { live: false, title: null, started_at: null }
  const livePath = (id: string) => `/api/members/${id}/live`
  const stubLive = (page: Page, id: string, answer: object = LIVE) => page.route(`**${livePath(id)}`, route => route.fulfill({ json: answer }))
  /** Member ids the page asked "live now" about, in order. */
  const liveRequests = (page: Page) => {
    const seen: string[] = []
    page.on('request', (r) => {
      const id = /^\/api\/members\/(\d+)\/live$/.exec(new URL(r.url()).pathname)?.[1]
      if (id) seen.push(id)
    })
    return seen
  }
  const liveBadge = (page: Page) => page.getByText('直播中 · Live', { exact: true })
  const watchLive = (page: Page) => page.getByRole('button', { name: /^觀看直播 · Watch live/ })
  const expectLiveSrc = async (page: Page, baseURL: string, channel: string) => {
    await expect(player(page)).toHaveCount(1)
    const src = new URL((await player(page).getAttribute('src'))!)
    expect(src.origin).toBe('https://player.twitch.tv')
    expect(Object.fromEntries(src.searchParams)).toEqual({ channel, parent: new URL(baseURL).hostname, autoplay: 'true' })
  }
  /** At least 400x300, below the sticky header, inside the window and nothing on top of it. */
  const expectPlayerInView = async (page: Page) => {
    const header = (await page.locator('header').first().boundingBox())!
    const frame = (await player(page).boundingBox())!
    const size = page.viewportSize()!
    expect(frame.width).toBeGreaterThanOrEqual(400)
    expect(frame.height).toBeGreaterThanOrEqual(300)
    expect(frame.x, 'inside the window, left').toBeGreaterThanOrEqual(0)
    expect(frame.x + frame.width, 'inside the window, right').toBeLessThanOrEqual(size.width)
    expect(frame.y, 'below the header').toBeGreaterThanOrEqual(header.y + header.height)
    expect(frame.y + frame.height, 'inside the window, bottom').toBeLessThanOrEqual(size.height)
    const covered = await player(page).evaluate((f) => {
      const r = f.getBoundingClientRect()
      const [xs, ys] = [[r.left + 16, r.left + r.width / 2, r.right - 16], [r.top + 16, r.top + r.height / 2, r.bottom - 16]]
      return xs.flatMap(x => ys.filter(y => document.elementFromPoint(x, y) !== f).map(y => `${Math.round(x)},${Math.round(y)}`))
    })
    expect(covered, 'points of the player covered by something else').toEqual([])
  }

  test('CHN-25 the real live endpoint answers the same "not live" for every kind of member and 400 for a bad id', async ({ request }) => {
    const answers: { body: string, cache: string | undefined }[] = []
    for (const [state, id] of [['shown', ACTIVE], ['inactive', INACTIVE], ['YouTube only', UNCHECKED], ['account gone', GONE], ['override off', OFF], ['link hidden', HIDDEN], ['unknown', '900000000000000999']] as const) {
      await test.step(`member: ${state}`, async () => {
        const res = await request.get(livePath(id))
        expect(res.status()).toBe(200)
        const body = await res.text()
        expect(JSON.parse(body)).toStrictEqual(NOT_LIVE)
        expect(Object.keys(JSON.parse(body) as object)).toEqual(['live', 'title', 'started_at'])
        expect(body, 'no account id').not.toMatch(/99100\d{3}|UCseed/)
        expect(res.headers()['cache-control']).toBe('public, max-age=0, s-maxage=60')
        answers.push({ body, cache: res.headers()['cache-control'] })
      })
    }
    expect(new Set(answers.map(a => JSON.stringify(a))).size, 'every answer is identical').toBe(1)
    for (const id of ['abc', '12', '9999999999999999999']) {
      await test.step(`bad id "${id}" is 400`, async () => {
        expect((await request.get(livePath(id))).status()).toBe(400)
      })
    }
  })

  test('CHN-26 "live now" is asked only when the Channels tab opens, and once', async ({ page }) => {
    const errors = watchErrors(page, BROKEN)
    const asked = liveRequests(page)
    const tab = page.getByRole('tab', { name: CHANNELS })
    // Two frames in the page: any request fired by the last click has been reported by then
    const settle = () => page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))))
    await test.step('Overview: nothing is asked', async () => {
      await page.goto(`/profiles/${ACTIVE}`)
      await hydrated(page)
      await page.waitForLoadState('networkidle')
      await settle()
      expect(asked).toEqual([])
    })
    await test.step('open the Channels tab: asked once', async () => {
      await tab.click()
      await expect.poll(() => asked).toEqual([ACTIVE])
    })
    await test.step('switch away and back twice: still once', async () => {
      for (let i = 0; i < 2; i++) {
        await page.getByRole('tab', { name: TABS[0] }).click()
        await expect(page.getByTestId('channels-tab')).toBeHidden()
        await tab.click()
        await expect(page.getByTestId('channels-tab')).toBeVisible()
      }
      await settle()
      expect(asked).toEqual([ACTIVE])
    })
    await test.step('?tab=channels deep link: asked once', async () => {
      asked.length = 0
      await openChannels(page, ACTIVE)
      await expect.poll(() => asked).toEqual([ACTIVE])
      await page.waitForLoadState('networkidle')
      await settle()
      expect(asked).toEqual([ACTIVE])
    })
    await test.step('a creator with no Twitch channel: never asked', async () => {
      asked.length = 0
      await openChannels(page, UNCHECKED)
      await page.waitForLoadState('networkidle')
      await settle()
      expect(asked).toEqual([])
    })
    expect(errors).toEqual([])
  })

  test('CHN-27 moving from one member to another resets the live state', async ({ page }) => {
    const errors = watchErrors(page, BROKEN)
    const asked = liveRequests(page)
    const go = (path: string) => page.evaluate(to => void window.useNuxtApp().$router.push(to), path)
    await stubLive(page, ACTIVE)
    await stubLive(page, INACTIVE, NOT_LIVE)
    await test.step('member A is live and its player is open', async () => {
      await openChannels(page, ACTIVE)
      await expect(liveBadge(page)).toBeVisible()
      await watchLive(page).click()
      await expect(player(page)).toHaveCount(1)
    })
    await test.step('navigate to member B: no badge, button or player carried over, B is asked once', async () => {
      await go(`/profiles/${INACTIVE}?tab=channels`)
      await expect(page.getByTestId('channel-card-twitch')).toContainText('@seed_quiet_cedar_of_the_far_north')
      await expect(page.getByTestId('channel-inactive')).toBeVisible()
      await expect(liveBadge(page)).toHaveCount(0)
      await expect(watchLive(page)).toHaveCount(0)
      await expect(player(page)).toHaveCount(0)
      expect(asked).toEqual([ACTIVE, INACTIVE])
    })
    await test.step('back to A on the Overview: not asked until the tab opens, then live again with no player', async () => {
      await go(`/profiles/${ACTIVE}`)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Fern Live')
      expect(asked).toEqual([ACTIVE, INACTIVE])
      await page.getByRole('tab', { name: CHANNELS }).click()
      await expect(liveBadge(page)).toBeVisible()
      await expect(player(page)).toHaveCount(0)
      expect(asked).toEqual([ACTIVE, INACTIVE, ACTIVE])
    })
    expect(errors).toEqual([])
  })

  test('CHN-28 a live channel gets a badge and a Watch live button that plays the channel and takes focus back on close', async ({ page, context, baseURL }) => {
    const errors = watchErrors(page, BROKEN)
    const asked = playerRequests(context)
    await stubLive(page, ACTIVE)
    await stubLive(page, INACTIVE)
    const button = watchLive(page)
    for (const size of [DESKTOP, { width: 1366, height: 768 }]) {
      await test.step(`${size.width}x${size.height}: badge and button, Enter opens the live player`, async () => {
        await page.setViewportSize(size)
        await openChannels(page, ACTIVE)
        await expect(page.getByTestId('channel-live')).toHaveText('直播中 · Live')
        await expect(page.getByTestId('channel-inactive')).toHaveCount(0)
        await expect(button).toHaveAccessibleName('觀看直播 · Watch live: FernLive（在此頁播放 · plays on this page）')
        await expect(player(page)).toHaveCount(0)
        await iconsLoaded(page)
        // By keyboard: the button sits just before the channel link
        await page.getByTestId('channel-link').focus()
        await page.keyboard.press('Shift+Tab')
        await expect(button).toBeFocused()
        asked.length = 0
        await page.keyboard.press('Enter')
        await expectLiveSrc(page, baseURL!, 'seed_fern_live')
        await expect(player(page)).toBeFocused()
        await expect(player(page)).toHaveAttribute('title', LIVE.title)
        await expect(watchLink(page)).toHaveAttribute('href', 'https://twitch.tv/seed_fern_live')
        expect(asked).toHaveLength(1)
        expect(context.pages()).toHaveLength(1)
        await expectPlayerInView(page)
      })
      await test.step('Close by keyboard: the player goes and focus returns to the button', async () => {
        await closeButton(page).focus()
        await page.keyboard.press('Enter')
        await expect(player(page)).toHaveCount(0)
        await expect(button).toBeFocused()
      })
    }
    await test.step('Space opens it too', async () => {
      await page.keyboard.press('Space')
      await expectLiveSrc(page, baseURL!, 'seed_fern_live')
    })
    await test.step('a quiet channel that is live: Live badge instead of Inactive; its login is too long for a Twitch channel, so no button', async () => {
      await openChannels(page, INACTIVE)
      await expect(liveBadge(page)).toBeVisible()
      await expect(page.getByTestId('channel-inactive')).toHaveCount(0)
      await expect(page.getByTestId('channel-partner')).toBeVisible()
      await expect(button).toHaveCount(0)
    })
    await test.step('with no stream title the player takes the channel name', async () => {
      await page.unroute(`**${livePath(ACTIVE)}`)
      await stubLive(page, ACTIVE, { ...LIVE, title: null })
      await openChannels(page, ACTIVE)
      await button.click()
      await expectLiveSrc(page, baseURL!, 'seed_fern_live')
      await expect(player(page)).toHaveAttribute('title', 'FernLive')
    })
    expect(errors).toEqual([])
  })

  test('CHN-29 the live stream and a past video share one player', async ({ page, baseURL }) => {
    const errors = watchErrors(page, BROKEN)
    await stubLive(page, ACTIVE)
    await openChannels(page, ACTIVE)
    await test.step('play live, then a past video: one player, on the video', async () => {
      await watchLive(page).click()
      await expectLiveSrc(page, baseURL!, 'seed_fern_live')
      await videos(page).first().click()
      await expectSrc(page, baseURL!, 1)
      await expect(videos(page).first()).toHaveAttribute('aria-current', 'true')
    })
    await test.step('play live again: one player, on the channel, and no card stays marked', async () => {
      await watchLive(page).click()
      await expectLiveSrc(page, baseURL!, 'seed_fern_live')
      await expect(videos(page).first()).not.toHaveAttribute('aria-current')
    })
    await test.step('Close returns focus to the Watch live button', async () => {
      await closeButton(page).click()
      await expect(player(page)).toHaveCount(0)
      await expect(watchLive(page)).toBeFocused()
    })
    expect(errors).toEqual([])
  })

  test('CHN-30 a live creator with a channel and no videos can watch it', async ({ page, baseURL }) => {
    const o = owner(207)
    const errors = watchErrors(page)
    await addOwner(o)
    try {
      await stubLive(page, o.id)
      await openChannels(page, o.id)
      await expect(liveBadge(page)).toBeVisible()
      await expect(page.getByTestId('recent-streams')).toHaveCount(0)
      await watchLive(page).click()
      await expectLiveSrc(page, baseURL!, linkRow(o).name)
      await expect(player(page)).toBeFocused()
      await expectPlayerInView(page)
      await closeButton(page).click()
      await expect(watchLive(page)).toBeFocused()
      expect(errors).toEqual([])
    } finally {
      await dropOwner(o)
    }
  })

  test('CHN-31 not live, a 500 or a lost connection leave the cards as they are', async ({ page, baseURL }) => {
    const errors = watchErrors(page, `${baseURL}${livePath(ACTIVE)}`) // the failed request's own console line, nothing else
    const url = `**${livePath(ACTIVE)}`
    const cases = [
      ['real endpoint, no Twitch credentials', undefined],
      ['500', (route: Route) => route.fulfill({ status: 500, json: { statusCode: 500 } })],
      ['lost connection', (route: Route) => route.abort('connectionfailed')]
    ] as const
    for (const [state, handler] of cases) {
      await test.step(`${state}: no badge or button, the page works`, async () => {
        await page.unroute(url)
        if (handler) await page.route(url, handler)
        const answered = state === 'lost connection' ? page.waitForEvent('requestfailed', r => r.url().endsWith(livePath(ACTIVE))) : page.waitForResponse(r => r.url().endsWith(livePath(ACTIVE)))
        await openChannels(page, ACTIVE)
        await answered
        await expect(page.getByTestId('channel-card-twitch')).toBeVisible()
        await expect(liveBadge(page)).toHaveCount(0)
        await expect(watchLive(page)).toHaveCount(0)
        await expect(videos(page)).toHaveCount(6)
        await videos(page).first().click()
        await expectSrc(page, baseURL!, 1)
      })
    }
    await test.step('not live on a quiet channel: the Inactive badge stays', async () => {
      await page.route(BROKEN, route => route.fulfill({ contentType: 'image/png', body: PIXEL })) // nothing broken on purpose here
      await stubLive(page, INACTIVE, NOT_LIVE)
      await openChannels(page, INACTIVE)
      await expect(page.getByTestId('channel-inactive')).toBeVisible()
      await expect(liveBadge(page)).toHaveCount(0)
    })
    expect(errors).toEqual([])
  })

  test('CHN-32 under 534px the live badge shows without a button and the page does not scroll sideways', async ({ page }) => {
    const errors = watchErrors(page, BROKEN)
    await stubLive(page, ACTIVE)
    await stubLive(page, INACTIVE)
    for (const [width, id] of [[PHONE.width, ACTIVE], [PHONE.width, INACTIVE], [PLAYS_FROM.width - 1, ACTIVE]] as const) {
      await test.step(`${width}px, member ${id.slice(-2)}: badge, no button, no sideways scroll`, async () => {
        await page.setViewportSize({ width, height: PHONE.height })
        await openChannels(page, id)
        await expect(liveBadge(page)).toBeVisible()
        await expect(page.getByTestId('channel-inactive')).toHaveCount(0)
        await expect(watchLive(page)).toHaveCount(0)
        await expect(page.getByTestId('channel-link')).toBeVisible()
        await noHScroll(page)
      })
    }
    await test.step('control: the sideways-scroll check does fail on something too wide in the tab', async () => {
      await page.setViewportSize(PHONE)
      await page.getByTestId('channels-tab').evaluate((list) => {
        const wide = list.appendChild(document.createElement('li'))
        wide.id = 'e2e-too-wide'
        wide.style.width = '600px'
      })
      await expect(noHScroll(page)).rejects.toThrow(/scrollWidth/)
      await page.locator('#e2e-too-wide').evaluate(e => e.remove())
      await noHScroll(page)
    })
    await test.step(`${PLAYS_FROM.width}px: the button is there`, async () => {
      await page.setViewportSize(PLAYS_FROM)
      await openChannels(page, ACTIVE)
      await expect(watchLive(page)).toBeVisible()
      await noHScroll(page)
    })
    expect(errors).toEqual([])
  })

  test('CHN-33 inside a frame a live channel has the badge and no button', async ({ page, baseURL }) => {
    const host = `${baseURL}/e2e-frame-host`
    await stubLive(page, ACTIVE)
    await page.route(host, route => route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><title>host</title><iframe title="embedded profile" src="/profiles/${ACTIVE}?tab=channels" style="width:1200px;height:760px;border:0"></iframe>`
    }))
    await page.goto(host)
    const embedded = page.frameLocator('iframe[title="embedded profile"]')
    await expect(embedded.getByText('直播中 · Live', { exact: true })).toBeVisible()
    expect((await embedded.getByTestId('channels-tab').boundingBox())!.width, 'wide enough to play outside a frame').toBeGreaterThanOrEqual(534)
    await expect(embedded.getByRole('button', { name: /Watch live/ })).toHaveCount(0)
    await expect(embedded.getByTestId('channel-link')).toBeVisible()
  })

  test('CHN-34 narrowing the window or leaving the tab removes the live player', async ({ page }) => {
    const errors = watchErrors(page, BROKEN)
    const asked = liveRequests(page)
    await stubLive(page, ACTIVE)
    await openChannels(page, ACTIVE)
    await test.step('narrow: player and button go, the badge stays', async () => {
      await watchLive(page).click()
      await expect(player(page)).toHaveCount(1)
      await page.setViewportSize(PHONE)
      await expect(player(page)).toHaveCount(0)
      await expect(watchLive(page)).toHaveCount(0)
      await expect(liveBadge(page)).toBeVisible()
      await noHScroll(page)
    })
    await test.step('widen: the button returns, the player does not', async () => {
      await page.setViewportSize(DESKTOP)
      await expect(watchLive(page)).toBeVisible()
      await expect(player(page)).toHaveCount(0)
    })
    await test.step('leave the tab: the player is removed and stays gone, with nothing asked again', async () => {
      await watchLive(page).click()
      await expect(player(page)).toHaveCount(1)
      await page.getByRole('tab', { name: TABS[0] }).click()
      await expect(player(page)).toHaveCount(0)
      await page.getByRole('tab', { name: CHANNELS }).click()
      await expect(watchLive(page)).toBeVisible()
      await expect(player(page)).toHaveCount(0)
      expect(asked).toEqual([ACTIVE])
    })
    expect(errors).toEqual([])
  })

  test('CHN-35 the live tab passes axe, with the button and with the live player, light and dark', async ({ page }) => {
    const found: object[] = []
    await stubLive(page, ACTIVE)
    const scan = async (state: string) => {
      const res = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
      found.push(...res.violations.map(v => ({ state, id: v.id, impact: v.impact, count: v.nodes.length, example: v.nodes[0]!.target.join(' ') })))
    }
    for (const scheme of ['light', 'dark'] as const) {
      await test.step(scheme, async () => {
        await page.emulateMedia({ colorScheme: scheme })
        await openChannels(page, ACTIVE)
        await expect(page.locator('html')).toHaveClass(new RegExp(scheme))
        await expect(watchLive(page)).toBeVisible()
        await expect(liveBadge(page)).toBeVisible()
        await iconsLoaded(page)
        await scan(`badge and button, ${scheme}`)
        await watchLive(page).click()
        await expect(page.frameLocator('iframe[src*="player.twitch.tv"]').getByRole('button', { name: 'Play' })).toBeVisible()
        await scan(`live player, ${scheme}`)
      })
    }
    if (found.length) writeFileSync(test.info().outputPath('a11y-violations.json'), JSON.stringify(found, null, 2))
    expect((found as { impact: string }[]).filter(v => v.impact === 'serious' || v.impact === 'critical')).toEqual([])
  })

  test('CHN-36 screenshots of the live state (SHOTS=1)', async ({ page }) => {
    test.skip(!process.env.SHOTS, 'set SHOTS=1 to write screenshots')
    const dir = process.env.SHOTS_DIR || SHOTS_DEFAULT
    mkdirSync(dir, { recursive: true })
    await stubLive(page, ACTIVE)
    for (const scheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: scheme })
      await openChannels(page, ACTIVE)
      await expect(watchLive(page)).toBeVisible()
      await iconsLoaded(page)
      await page.screenshot({ path: join(dir, `channel-live-desktop-${scheme}.png`), fullPage: true, animations: 'disabled' })
      await watchLive(page).click()
      await expect(player(page)).toBeFocused()
      await page.screenshot({ path: join(dir, `channel-live-player-desktop-${scheme}.png`), animations: 'disabled' })
    }
    await page.emulateMedia({ colorScheme: 'light' })
    await page.setViewportSize(PHONE)
    await openChannels(page, ACTIVE)
    await expect(liveBadge(page)).toBeVisible()
    await iconsLoaded(page)
    await page.screenshot({ path: join(dir, 'channel-live-phone.png'), fullPage: true, animations: 'disabled' })
  })
})
