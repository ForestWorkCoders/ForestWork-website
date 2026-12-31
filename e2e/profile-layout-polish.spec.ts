// Profile page layout polish from #426, checked with measurements (WL35). Date: 2026-12-16.
// Dev URL: BASE_URL from `pnpm e2e:local` (local production build; the profile and auth APIs are stubbed, so no database is touched).
// Scenarios: (i) the owner's edit button appearing after auth resolves moves nothing below it (tabs and first card keep their
//   top, 1px tolerance); (ii) the bond-bubble tail is centred on the avatar at 375 and 1280 (1px); (iii) a 128-character bond
//   bubble stays inside the banner at 640, 672 and 700 (the measured overshoot is in the failure message); (iv) the default
//   intro keeps its exact text and its last clause 「什麽東西都沒留下……」 never breaks (one line box) at 320, 360, 375 and 640;
//   (v) opening the signed-in dropdown makes no request to api.iconify.design or /api/_nuxt_icon/ (the user-round icon is bundled).
//   (vi) LAY-06: the owner's edit button (over the banner's corner) lies inside the banner at 1280 and 375, is named
//   '編輯簡介 · Edit', is >= 44px tall on a phone, overlaps neither avatar nor bond bubble, and its text/background contrast
//   is >= 4.5:1 in light and dark, over a bright and a dark banner picture.
//   LAY-02, 03, 04, 06: widths under 640 run on the phone project, 640 and up on the desktop project.
// Preconditions: none. /api/auth/me, /api/members/*/profile and the Discord image host are stubbed with page.route.
// Navigation is CLIENT-SIDE (load "/", then router.push) because the profile fetch of a direct load runs on the server,
//   where page.route cannot intercept it.
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { deflateSync } from 'node:zlib'
import type { Page, Route } from '@playwright/test'
import { test, expect, runFile } from './fixtures'
import { hydrated } from './helpers'

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==', 'base64')
/** A 2x2 solid grey PNG (used as a bright or dark banner picture). */
function solidPng(level: number): Buffer {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1
    return c >>> 0
  })
  const crc = (b: Buffer) => {
    let c = 0xFFFFFFFF
    for (const x of b) c = crcTable[(c ^ x) & 0xFF]! ^ (c >>> 8)
    return (c ^ 0xFFFFFFFF) >>> 0
  }
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4)
    len.writeUInt32BE(data.length)
    const td = Buffer.concat([Buffer.from(type), data])
    const c = Buffer.alloc(4)
    c.writeUInt32BE(crc(td))
    return Buffer.concat([len, td, c])
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(2, 0)
  ihdr.writeUInt32BE(2, 4)
  ihdr[8] = 8
  ihdr[9] = 2
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(6, level)])
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(Buffer.concat([row, row]))), chunk('IEND', Buffer.alloc(0))])
}
const OWNER_ID = '1465040547584212994'
const DEFAULT_INTRO = '這個人好懶，什麽東西都沒留下……'
const LAST_CLAUSE = '什麽東西都沒留下……'

const json = (route: Route, body: unknown) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })
const me = { authenticated: true, user: { id: OWNER_ID, username: 'someone', global_name: 'Someone', avatar: null } }

const profile = (bond: string | null, intro: string | null, mahjong: unknown = null) => ({
  discord_id: OWNER_ID, username: 'forest_fan', global_name: 'Forest Fan', server_nick: 'Tree Keeper',
  avatar_url: 'https://cdn.discordapp.com/avatars/1/a.png', banner_url: 'https://cdn.discordapp.com/banners/1/b.png',
  account_created_at: '2020-03-15T00:00:00Z', joined_at: '2021-07-04T12:00:00Z', in_guild: true,
  boost: { is_boosting: false, since: null, historical_months: 0 }, wallet: { forest_coins: 12, nitro_crystals: 3 },
  level: { level: 11, xp: 215, into_level: 15, per_level: 20 }, mahjong, bond_status: bond, intro
})

/** Stubs auth (optionally held back until `gate` resolves) and the profile. */
async function stub(page: Page, opts: { bond?: string | null, intro?: string | null, gate?: Promise<void>, mahjong?: boolean } = {}) {
  await page.route(/^https:\/\/([^/]+\.)?discordapp\.(com|net)\//, route =>
    route.fulfill({ status: 200, contentType: 'image/png', body: PNG, headers: { 'access-control-allow-origin': '*' } }))
  await page.route('**/api/auth/me', async (route) => {
    if (opts.gate) await opts.gate
    return json(route, me)
  })
  await page.route('**/api/members/*/profile', route => json(route, profile(opts.bond ?? null, opts.intro ?? null, opts.mahjong ? { account_id: 1, nickname: 'Tanuki', achievements: [] } : null)))
}

const OTHER_PROJECT = 'under 640px runs on the phone project, 640px and up on the desktop project'

/** Loads "/" at the given width, then moves to the profile with the Nuxt router. */
async function openProfile(page: Page, width?: number) {
  if (width) await page.setViewportSize({ width, height: 900 })
  await page.goto('/')
  await hydrated(page)
  await page.evaluate(path => (window as unknown as { useNuxtApp: () => { $router: { push: (p: string) => Promise<void> } } }).useNuxtApp().$router.push(path), `/profiles/${OWNER_ID}`)
  await expect(page.getByRole('heading', { level: 1, name: 'Tree Keeper' })).toBeVisible()
}

const bond = (page: Page) => page.getByTestId('profile-bond')
const rect = (loc: ReturnType<Page['locator']>) => loc.evaluate((e) => {
  const r = e.getBoundingClientRect()
  return { top: r.top + window.scrollY, left: r.left, width: r.width, height: r.height, cx: r.left + r.width / 2 }
})

test.describe('profile layout polish (#426)', () => {
  test('LAY-01 the edit button appearing after auth resolves does not move the content below it', async ({ page }) => {
    let release!: () => void
    const gate = new Promise<void>((res) => {
      release = res
    })
    await stub(page, { bond: '與森林同行', intro: '大家好，我是樹人。', gate, mahjong: true }) // a Mahjong account, so the tab bar exists for visitors too
    await openProfile(page)
    const edit = page.getByTestId('profile-edit-open')
    const firstCard = page.getByRole('heading', { name: /基本資料/ })
    const tabsTop = () => rect(page.getByRole('tablist')).then(r => r.top)
    let before: { tabs: number, card: number }
    await test.step('before auth resolves: no edit button, measure the content below the header', async () => {
      await expect(edit).toHaveCount(0)
      await expect(firstCard).toBeVisible()
      before = { tabs: await tabsTop(), card: (await rect(firstCard)).top }
    })
    await test.step('auth resolves and the edit button shows', async () => {
      release()
      await expect(edit).toBeVisible()
    })
    await test.step('nothing below moved (1px tolerance)', async () => {
      const after = { tabs: await tabsTop(), card: (await rect(firstCard)).top }
      expect(Math.abs(after.tabs - before.tabs), `tabs top ${before.tabs} -> ${after.tabs}`).toBeLessThanOrEqual(1)
      expect(Math.abs(after.card - before.card), `first card top ${before.card} -> ${after.card}`).toBeLessThanOrEqual(1)
    })
  })

  for (const width of [375, 1280]) {
    test(`LAY-02 bond-bubble tail is centred on the avatar at ${width}px`, async ({ page, isMobile }) => {
      test.skip(isMobile !== (width < 640), OTHER_PROJECT)
      await stub(page, { bond: '與森林同行', intro: '簡介' })
      await openProfile(page, width)
      await expect(bond(page)).toBeVisible()
      const tail = await rect(bond(page).locator('span[aria-hidden="true"]'))
      const avatar = await rect(bond(page).locator('xpath=following-sibling::*[1]'))
      expect(Math.abs(tail.cx - avatar.cx), `tail centre ${tail.cx.toFixed(2)} vs avatar centre ${avatar.cx.toFixed(2)}`).toBeLessThanOrEqual(1)
    })
  }

  for (const width of [640, 672, 700]) {
    test(`LAY-03 a 128-character bond bubble does not poke above the banner at ${width}px`, async ({ page, isMobile }) => {
      test.skip(isMobile !== (width < 640), OTHER_PROJECT)
      await stub(page, { bond: '羈'.repeat(128), intro: '簡介' })
      await openProfile(page, width)
      await expect(bond(page)).toBeVisible()
      const banner = bond(page).locator('xpath=ancestor::div[contains(@class,"space-y-6")][1]/div[1]')
      const b = await bond(page).evaluate(e => e.getBoundingClientRect().top)
      const t = await banner.evaluate(e => e.getBoundingClientRect().top)
      test.info().annotations.push({ type: 'bubble overshoot above banner (px)', description: (t - b).toFixed(1) })
      expect(b, `bubble top ${b.toFixed(1)} vs banner top ${t.toFixed(1)}: overshoot ${(t - b).toFixed(1)}px`).toBeGreaterThanOrEqual(t - 0.5)
    })
  }

  for (const width of [320, 360, 375, 640]) {
    test(`LAY-04 default intro keeps its text and its last clause stays on one line at ${width}px`, async ({ page, isMobile }) => {
      test.skip(isMobile !== (width < 640), OTHER_PROJECT)
      await stub(page, { bond: null, intro: null })
      await openProfile(page, width)
      const intro = page.getByTestId('profile-intro')
      await expect(intro).toHaveText(DEFAULT_INTRO)
      expect((await intro.evaluate(e => e.textContent))!.trim()).toBe(DEFAULT_INTRO)
      const clause = intro.locator('span.whitespace-nowrap')
      await expect(clause).toHaveText(LAST_CLAUSE)
      const m = await clause.evaluate((e) => {
        const cs = getComputedStyle(e)
        return { rects: e.getClientRects().length, height: e.getBoundingClientRect().height, lineHeight: parseFloat(getComputedStyle(e.parentElement!).lineHeight), white: cs.whiteSpace }
      })
      expect(m.white).toBe('nowrap')
      expect(m.rects, 'the clause is split over several line boxes').toBe(1)
      expect(m.height, `clause height ${m.height} vs line height ${m.lineHeight}`).toBeLessThanOrEqual(m.lineHeight * 1.5)
    })
  }

  for (const [width, height] of [[1280, 800], [375, 812]]) {
    for (const scheme of ['light', 'dark'] as const) {
      for (const art of ['bright', 'dark'] as const) {
        test(`LAY-06 owner edit button sits inside the banner, clear of avatar and bubble, readable (${width}px, ${scheme}, ${art} banner)`, async ({ page, isMobile }) => {
          test.skip(isMobile !== (width < 640), OTHER_PROJECT)
          await page.emulateMedia({ colorScheme: scheme })
          await stub(page, { bond: '與森林同行', intro: '大家好，我是樹人。' })
          // Re-route the Discord image host so the banner is a solid bright or dark picture (registered last, so it wins)
          const body = solidPng(art === 'bright' ? 250 : 5)
          await page.route(/^https:\/\/([^/]+\.)?discordapp\.(com|net)\/banners\//, route =>
            route.fulfill({ status: 200, contentType: 'image/png', body, headers: { 'access-control-allow-origin': '*' } }))
          await page.setViewportSize({ width, height })
          await openProfile(page)
          const edit = page.getByTestId('profile-edit-open')
          await expect(edit).toBeVisible()
          await expect(page.locator('html')).toHaveClass(scheme === 'dark' ? /dark/ : /^((?!dark).)*$/)
          const banner = bond(page).locator('xpath=ancestor::div[contains(@class,"space-y-6")][1]/div[1]')
          const avatar = bond(page).locator('xpath=following-sibling::*[1]')
          const box = async (l: ReturnType<Page['locator']>) => (await l.boundingBox())!

          await test.step('accessible name is 編輯簡介 · Edit', async () => {
            await expect(page.getByRole('button', { name: '編輯簡介 · Edit' })).toBeVisible()
          })
          await test.step('the button lies inside the banner box', async () => {
            const [e, b] = [await box(edit), await box(banner)]
            expect(e.x, 'left').toBeGreaterThanOrEqual(b.x - 0.5)
            expect(e.y, 'top').toBeGreaterThanOrEqual(b.y - 0.5)
            expect(e.x + e.width, 'right').toBeLessThanOrEqual(b.x + b.width + 0.5)
            expect(e.y + e.height, 'bottom').toBeLessThanOrEqual(b.y + b.height + 0.5)
          })
          await test.step('it is at least 44px tall on a phone', async () => {
            if (width < 640) expect((await box(edit)).height).toBeGreaterThanOrEqual(44)
          })
          await test.step('it overlaps neither the avatar nor the bond bubble', async () => {
            const e = await box(edit)
            for (const [name, other] of [['avatar', await box(avatar)], ['bond bubble', await box(bond(page))]] as const) {
              const overlap = e.x < other.x + other.width && e.x + e.width > other.x && e.y < other.y + other.height && e.y + e.height > other.y
              expect(overlap, `edit button overlaps the ${name}`).toBe(false)
            }
          })
          await test.step('text/background contrast is at least 4.5:1', async () => {
            const ratio = await edit.evaluate((el) => {
              // Normalise any CSS colour (oklch, color-mix...) to sRGB through a canvas pixel
              const px = (css: string) => {
                const c = document.createElement('canvas')
                c.width = c.height = 1
                const g = c.getContext('2d', { willReadFrequently: true })!
                g.clearRect(0, 0, 1, 1)
                g.fillStyle = css
                g.fillRect(0, 0, 1, 1)
                const d = g.getImageData(0, 0, 1, 1).data
                return { r: d[0]!, g: d[1]!, b: d[2]!, a: d[3]! / 255 }
              }
              const lum = (c: { r: number, g: number, b: number }) => {
                const f = (v: number) => {
                  const s = v / 255
                  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
                }
                return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b)
              }
              const cs = getComputedStyle(el)
              const bg = px(cs.backgroundColor)
              const fg = px(cs.color)
              if (bg.a < 0.99) throw new Error(`button background is not solid: ${cs.backgroundColor}`)
              const [a, b] = [lum(fg), lum(bg)]
              return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
            })
            expect(ratio, `contrast ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(4.5)
          })
        })
      }
    }
  }

  test('LAY-05 the signed-in dropdown makes no request to api.iconify.design or /api/_nuxt_icon/ (user-round icon is bundled)', async ({ page, isMobile }) => {
    test.skip(isMobile, 'the avatar dropdown is lg+ only')
    const iconRequests: string[] = []
    page.on('request', (r) => {
      if (/api\.iconify\.design|\/api\/_nuxt_icon\//.test(r.url())) iconRequests.push(r.url())
    })
    await stub(page, { bond: '羈絆', intro: '簡介' })
    await page.goto('/')
    await hydrated(page)
    await page.locator('header').getByRole('button', { name: /someone/i }).first().click()
    const mine = page.getByRole('menuitem', { name: '我的個人檔案' })
    await expect(mine).toBeVisible()
    await test.step('the icon is drawn from the bundle (a class on the page, not a fetched SVG)', async () => {
      await expect(page.getByRole('menu').locator('[class*="user-round"]').first()).toBeAttached()
    })
    expect(iconRequests).toEqual([])
  })

  // Screenshots only with SHOTS=1 (folder from SHOTS_DIR); never part of a normal run.
  test('LAY-07 screenshots of the edit button on the banner', async ({ page, isMobile }) => {
    test.skip(!process.env.SHOTS || isMobile, 'set SHOTS=1; explicit widths on the desktop project')
    const dir = process.env.SHOTS_DIR ?? runFile('layout-shots')
    mkdirSync(dir, { recursive: true })
    await stub(page, { bond: '與森林同行', intro: '大家好，我是樹人。' })
    await page.setViewportSize({ width: 1280, height: 800 })
    await openProfile(page)
    await expect(page.getByTestId('profile-edit-open')).toBeVisible()
    for (const [name, width, height, scheme] of [['desktop', 1280, 800, 'light'], ['phone', 375, 812, 'light'], ['desktop-dark', 1280, 800, 'dark']] as const) {
      await page.emulateMedia({ colorScheme: scheme })
      await page.setViewportSize({ width, height })
      await expect(page.locator('html')).toHaveClass(scheme === 'dark' ? /dark/ : /^((?!dark).)*$/)
      await page.screenshot({ path: join(dir, `wl35-d-edit-button-banner-${name}.png`) })
    }
  })
})
