// Minecraft tab on the member profile (WL20 part 1; MCP-18 to MCP-20: the 13 extra SMP figures, #294). Date: 2026-12-29.
// Dev URL: BASE_URL from `pnpm e2e:local` (local production build + local Supabase stack with the invented seed; never prod).
// Why a write spec, although it writes nothing: it needs the invented seed (80_smp.sql), so it must not run on a deployed site.
// Scenarios: MCP-01 tab only for members with data; MCP-02 nothing Minecraft fetched before the tab opens; MCP-03 account
//   switch; MCP-04 season switch values; MCP-05 rotation and the pause button; MCP-06 reduced motion; MCP-07 static fallbacks
//   (skin fails, head fails, no WebGL); MCP-08 error and retry; MCP-09 axe light and dark; MCP-10 footer and 375px width.
//   MCP-11 keyboard only, and the picks survive leaving the tab. MCP-07c head retry without WebGL.
//   axe also scans the fallback (MCP-07a) and error (MCP-08) states.
//   MCP-12 cape and elytra are drawn and switch; MCP-13 no cape, no switch; MCP-14 cape image fails; MCP-15 the cape
//   leaves and returns with the account, also when it arrives late. MCP-16 while paused, a press on the back switch shows the
//   back, also on the active button after a drag; MCP-17 while rotating it turns nothing. MCP-18 the tiles of each group,
//   zeros shown, no Warden before season 3, grid columns; MCP-19 a null figure has no tile and an empty group is hidden;
//   MCP-20 light and dark at the project width and 375px: no sideways scroll, no text under 12px, nothing clipped, axe.
// mc-heads.net and textures.minecraft.net are never reached: every request to them is answered here with a generated PNG
// (skin 64x64, cape 64x32 magenta). Mojang's cape lookup is answered in the server by scripts/e2e-discord-stub.mjs.
// Projects: desktop and phone (Pixel 7). axe results are attached to the test.
import AxeBuilder from '@axe-core/playwright'
import sharp from 'sharp'
import type { Page } from '@playwright/test'
import { test, expect } from './write-fixtures'
import { MEMBERS } from './session'
import { hydrated, noHScroll, watchErrors } from './helpers'

const EMBER = `/profiles/${MEMBERS.ember.id}`
const MOSS = `/profiles/${MEMBERS.moss.id}`
const PINE = `/profiles/${MEMBERS.pine.id}`
const TAB = { name: 'Minecraft', exact: true }
const uuid = (n: number) => `00000000-0000-4000-8000-00000000000${n}`
const MC_HEADS = 'https://mc-heads.net/**'
const CAPES = 'https://textures.minecraft.net/**'
const CAPE_URL = 'https://textures.minecraft.net/texture/e2ecape'

// The 3D skin is drawn without a graphics card here. At the Pixel 7's 2.625 it has 7 times the pixels and times out on CI.
test.use({ deviceScaleFactor: 1 })

test.describe('profile Minecraft tab (needs the local seed)', () => {
  let png: Buffer
  let capePng: Buffer
  test.beforeAll(async () => {
    // Two colours side by side on every face, so a turning model visibly changes
    const half = await sharp({ create: { width: 4, height: 64, channels: 4, background: '#d97706' } }).png().toBuffer()
    png = await sharp({ create: { width: 64, height: 64, channels: 4, background: '#4c7766' } })
      .composite([0, 8, 16, 24, 32, 40, 48, 56].map(left => ({ input: half, left, top: 0 })))
      .png().toBuffer()
    // A colour the skin does not have, so cape pixels can be counted
    capePng = await sharp({ create: { width: 64, height: 32, channels: 4, background: '#ff00ff' } }).png().toBuffer()
  })

  const image = (body = png) => ({ status: 200, contentType: 'image/png', body, headers: { 'access-control-allow-origin': '*' } })
  test.beforeEach(async ({ page }) => {
    await page.route(MC_HEADS, route => route.fulfill(image()))
    await page.route(CAPES, route => route.fulfill(image(capePng)))
  })

  const panel = (page: Page) => page.getByTestId('minecraft-tab')
  const skin = (page: Page) => page.getByTestId('minecraft-skin')
  const pause = (page: Page) => page.getByTestId('minecraft-skin-pause')
  const accounts = (page: Page) => page.getByTestId('minecraft-account-switch')
  const seasons = (page: Page) => page.getByTestId('minecraft-season-switch')
  /** The figure under one tile label */
  const tile = (page: Page, label: string) => page.getByTestId('minecraft-stats').locator('dt', { hasText: label }).locator('+ dd')
  const frame = (page: Page) => skin(page).locator('canvas').screenshot()
  const backSwitch = (page: Page) => page.getByTestId('minecraft-back-switch')
  const backButton = (page: Page, name: 'Cape' | 'Elytra') => backSwitch(page).getByRole('button', { name })

  /** Pixels of the canvas in the cape colour, at any light level */
  async function magenta(page: Page) {
    const { data, info } = await sharp(await frame(page)).raw().toBuffer({ resolveWithObject: true })
    let count = 0
    for (let i = 0; i < data.length; i += info.channels) {
      const [r, g, b] = [data[i]!, data[i + 1]!, data[i + 2]!]
      if (r > 60 && b > 60 && g < r / 2 && g < b / 2) count++
    }
    return count
  }
  /** OrbitControls turns a full circle per canvas height of drag, so half the height shows the back */
  async function turnAround(page: Page) {
    const canvas = skin(page).locator('canvas')
    await canvas.scrollIntoViewIfNeeded()
    const box = (await canvas.boundingBox())!
    const y = box.y + box.height / 2
    await page.mouse.move(box.x + 40, y)
    await page.mouse.down()
    await page.mouse.move(box.x + 40 + box.height / 2, y, { steps: 8 })
    await page.mouse.up()
  }

  /** No serious or critical axe violation inside the tab; every violation is attached */
  async function axeTab(page: Page, name: string) {
    const res = await new AxeBuilder({ page }).include('[data-testid="minecraft-tab"]').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
    await test.info().attach(`axe-minecraft-${name}.json`, { body: JSON.stringify(res.violations, null, 2), contentType: 'application/json' })
    const bad = res.violations.filter(v => v.impact === 'serious' || v.impact === 'critical')
    expect(bad.map(v => `${v.id} x${v.nodes.length}: ${v.nodes[0]?.target.join(' ')}`)).toEqual([])
  }
  async function open(page: Page, path = `${EMBER}?tab=minecraft`) {
    await page.goto(path)
    await hydrated(page)
  }
  async function openReady(page: Page) {
    await open(page)
    await expect(skin(page)).toHaveAttribute('data-state', 'ready')
  }
  /** Two shots of the canvas half a second apart are the same picture */
  async function isStill(page: Page) {
    const first = await frame(page)
    await page.waitForTimeout(500) // the assertion is about time passing: there is no event to wait for
    return first.equals(await frame(page))
  }

  test('MCP-01 the tab exists only for members with server records', async ({ page }) => {
    for (const path of [EMBER, MOSS]) {
      await open(page, path)
      await expect(page.getByRole('tab', TAB)).toBeVisible()
    }
    await open(page, `${PINE}?tab=minecraft`)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(page.getByRole('tab', TAB)).toHaveCount(0)
    await expect(panel(page)).toHaveCount(0)
  })

  test('MCP-02 no data, skin or 3D library is requested before the tab opens', async ({ page }) => {
    const requests: string[] = []
    const scripts: Promise<string>[] = []
    page.on('request', r => requests.push(r.url()))
    page.on('response', (r) => {
      if (r.request().resourceType() === 'script') scripts.push(r.text().catch(() => ''))
    })
    const touched = () => requests.filter(u => /mc-heads\.net|textures\.minecraft\.net|skinview3d|\/minecraft$/.test(u))
    const hasThree = async () => (await Promise.all(scripts)).some(s => s.includes('THREE.WebGLRenderer'))

    await open(page, EMBER)
    await page.waitForLoadState('networkidle')
    expect(touched()).toEqual([])
    expect(await hasThree(), 'three.js loaded before the tab opened').toBe(false)

    await page.getByRole('tab', TAB).click()
    await expect(page).toHaveURL(/tab=minecraft/)
    await expect(skin(page)).toHaveAttribute('data-state', 'ready')
    expect(touched()).toContain(`https://mc-heads.net/skin/${uuid(1)}`)
    expect(await hasThree(), 'the marker must be found once the viewer is loaded').toBe(true)
  })

  test('MCP-03 account switch: most played first, only with more than one account', async ({ page }) => {
    const errors = watchErrors(page)
    await openReady(page)
    await expect(page.getByTestId('minecraft-name')).toHaveText('EmberCrafter')
    await expect(skin(page).getByRole('img', { name: /EmberCrafter/ })).toBeVisible()
    await expect(accounts(page).getByRole('button', { name: 'EmberCrafter' })).toHaveAttribute('aria-pressed', 'true')

    const second = page.waitForRequest(`https://mc-heads.net/skin/${uuid(2)}`)
    await accounts(page).getByRole('button', { name: 'EmberAlt' }).press('Enter')
    await second
    await expect(page.getByTestId('minecraft-name')).toHaveText('EmberAlt')
    await expect(skin(page).getByRole('img', { name: /EmberAlt/ })).toBeVisible()
    await expect(seasons(page).getByRole('button')).toHaveText([/S2/])

    await open(page, `${MOSS}?tab=minecraft`)
    await expect(page.getByTestId('minecraft-name')).toHaveText('MossBuilder')
    await expect(accounts(page)).toHaveCount(0)
    expect(errors).toEqual([])
  })

  test('MCP-04 season switch: played seasons, newest first shown, figures follow', async ({ page }) => {
    await openReady(page)
    await expect(seasons(page).getByRole('button')).toHaveText([/S1/, /S2/, /S3/])
    await expect(seasons(page).getByRole('button', { name: /S3/ })).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByTestId('minecraft-stats')).toContainText('Minecraft 1.20.2 · 2023-10-05 ~ 2023-11-27')
    await expect(tile(page, 'Play time')).toHaveText('201 h')
    await expect(tile(page, 'Mobs killed')).toHaveText('9,800')
    await expect(tile(page, 'Run')).toHaveText('512.1 km')
    await expect(tile(page, 'Elytra')).toHaveText('640.5 km')
    await expect(tile(page, 'Ancient debris')).toHaveText('24')
    await expect(tile(page, 'Swim')).toHaveText('18.25 km')
    await expect(tile(page, 'Crouch')).toHaveText('15.5 km')
    await expect(tile(page, 'Villager trades')).toHaveText('1,250')
    await expect(tile(page, 'Jumps')).toHaveText('21,000')
    await expect(tile(page, 'Fish caught')).toHaveText('47')
    await expect(tile(page, 'Ender Dragon')).toHaveText('2')
    await expect(tile(page, 'Elder Guardian')).toHaveText('1')
    await expect(tile(page, 'Warden')).toHaveText('0')
    await expect(tile(page, 'Earned / total')).toHaveText('5 / 9')

    await seasons(page).getByRole('button', { name: /S1/ }).click()
    await expect(page.getByTestId('minecraft-stats')).toContainText('Minecraft 1.17.1 · 2021-09-10 ~ 2021-11-27')
    await expect(tile(page, 'Play time')).toHaveText('123.5 h')
    await expect(tile(page, 'Mobs killed')).toHaveText('4,567')
    await expect(tile(page, 'Players killed')).toHaveText('8')
    await expect(tile(page, 'Deaths')).toHaveText('42')
    await expect(tile(page, 'Run')).toHaveText('321 km')
    await expect(tile(page, 'Walked')).toHaveText('210 km')
    await expect(tile(page, 'Elytra')).toHaveText('0 km')
    await expect(tile(page, 'Boat')).toHaveText('30.1 km')
    await expect(tile(page, 'Wither')).toHaveText('0')
    await expect(tile(page, 'Warden')).toHaveCount(0)
    await expect(tile(page, 'Earned / total')).toHaveText('2 / 3')
  })

  test('MCP-05 the skin turns until the pause button is pressed, and again after', async ({ page }) => {
    await openReady(page)
    await expect(pause(page)).toHaveAccessibleName('暫停旋轉 · Pause rotation')
    await expect(pause(page)).toHaveAttribute('aria-pressed', 'false')
    await expect.poll(() => isStill(page)).toBe(false)

    await pause(page).press('Enter')
    await expect(pause(page)).toHaveAttribute('aria-pressed', 'true')
    await expect.poll(() => isStill(page)).toBe(true)

    await pause(page).click()
    await expect(pause(page)).toHaveAttribute('aria-pressed', 'false')
    await expect.poll(() => isStill(page)).toBe(false)
  })

  test('MCP-06 reduced motion starts without rotation', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await openReady(page)
    await expect(pause(page)).toHaveAttribute('aria-pressed', 'true')
    await expect.poll(() => isStill(page)).toBe(true)
  })

  test('MCP-07a a skin that fails to load shows the head, and the name when that fails too', async ({ page }) => {
    await page.route('https://mc-heads.net/skin/**', route => route.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' } }))
    await open(page)
    const fallback = page.getByTestId('minecraft-skin-fallback')
    await expect(fallback).toHaveAttribute('src', `https://mc-heads.net/avatar/${uuid(1)}`)
    await expect(fallback).toBeVisible()
    await expect(pause(page)).toHaveCount(0)
    await axeTab(page, 'fallback')

    await page.route('https://mc-heads.net/avatar/**', route => route.fulfill({ status: 404 }))
    await accounts(page).getByRole('button', { name: 'EmberAlt' }).click()
    await expect(fallback).toHaveText('EmberAlt')
  })

  test('MCP-07b without WebGL the head is shown and the figures still work', async ({ page }) => {
    await page.addInitScript(() => {
      const original = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
        return type.includes('webgl') ? null : original.call(this, type, ...rest as [])
      } as typeof original
    })
    await open(page)
    await expect(page.getByTestId('minecraft-skin-fallback')).toBeVisible()
    await expect(skin(page).locator('canvas')).toBeHidden()
    await expect(tile(page, 'Play time')).toBeVisible()
  })

  test('MCP-07c without WebGL, a failed head does not stick to the next account', async ({ page }) => {
    await page.addInitScript(() => {
      const original = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
        return type.includes('webgl') ? null : original.call(this, type, ...rest as [])
      } as typeof original
    })
    await page.route(`https://mc-heads.net/avatar/${uuid(1)}`, route => route.fulfill({ status: 404 }))
    await open(page)
    const fallback = page.getByTestId('minecraft-skin-fallback')
    await expect(fallback).toHaveText('EmberCrafter')

    await accounts(page).getByRole('button', { name: 'EmberAlt' }).click()
    await expect(fallback).toHaveAttribute('src', `https://mc-heads.net/avatar/${uuid(2)}`)
  })

  test('MCP-08 a failed request shows an alert, and retry loads the tab', async ({ page }) => {
    let fail = true
    await page.route('**/api/members/*/minecraft', route => fail ? route.fulfill({ status: 500, json: {} }) : route.fallback())
    await open(page, EMBER) // client-side navigation to the tab, so the browser makes the request
    await page.getByRole('tab', TAB).click()
    await expect(page.getByTestId('minecraft-error')).toBeVisible()
    await axeTab(page, 'error')
    fail = false
    await page.getByTestId('minecraft-retry').click()
    await expect(page.getByTestId('minecraft-name')).toHaveText('EmberCrafter')
  })

  for (const colorScheme of ['light', 'dark'] as const) {
    test.describe(colorScheme, () => {
      test.use({ colorScheme })

      test(`MCP-09 axe serious/critical on the Minecraft tab (${colorScheme})`, async ({ page }) => {
        await openReady(page)
        await expect(backSwitch(page)).toBeVisible()
        await axeTab(page, colorScheme)
      })
    })
  }

  test('MCP-10 footer notice and credit; no sideways scroll at 375px', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 })
    await openReady(page)
    const footer = page.getByTestId('minecraft-footer')
    await expect(footer).toContainText('NOT AN OFFICIAL MINECRAFT SERVICE. NOT APPROVED BY OR ASSOCIATED WITH MOJANG OR MICROSOFT')
    await expect(footer).toContainText('進度資料包')
    await expect(footer).toContainText('BlazeandCave\'s Advancements Pack by Cavinator1')
    await noHScroll(page)
  })

  test('MCP-11 keyboard only: open the tab, switch, pause; the picks survive leaving the tab', async ({ page }) => {
    const overview = page.getByRole('tab', { name: /Overview/ })
    const next = async (target: ReturnType<Page['getByRole']>) => {
      await page.keyboard.press('Tab')
      await expect(target).toBeFocused()
    }

    await test.step('Move from the Overview tab to the Minecraft tab with End', async () => {
      await open(page, EMBER)
      await overview.focus()
      await page.keyboard.press('End')
      await expect(page.getByRole('tab', TAB)).toHaveAttribute('aria-selected', 'true')
      await expect(skin(page)).toHaveAttribute('data-state', 'ready')
    })
    await test.step('Tab through the accounts and the back switch, and pause the rotation with Space', async () => {
      await next(accounts(page).getByRole('button', { name: 'EmberCrafter' }))
      await next(accounts(page).getByRole('button', { name: 'EmberAlt' }))
      await expect(backSwitch(page)).toBeVisible()
      await next(backButton(page, 'Cape'))
      await next(backButton(page, 'Elytra'))
      await next(pause(page))
      await page.keyboard.press('Space')
      await expect(pause(page)).toHaveAttribute('aria-pressed', 'true')
    })
    await test.step('Tab to season 1 and pick it with Enter', async () => {
      await next(seasons(page).getByRole('button', { name: /S1/ }))
      await page.keyboard.press('Enter')
      await expect(tile(page, 'Play time')).toHaveText('123.5 h')
    })
    await test.step('Leave the tab and come back: season and pause are kept', async () => {
      await overview.click()
      await expect(panel(page)).toBeHidden()
      await page.getByRole('tab', TAB).click()
      await expect(tile(page, 'Play time')).toHaveText('123.5 h')
      await expect(pause(page)).toHaveAttribute('aria-pressed', 'true')
    })
  })

  test('MCP-12 the cape is drawn, and the switch turns it into an elytra and back', async ({ page }) => {
    const api = await (await page.request.get(`/api/members/${MEMBERS.ember.id}/minecraft`)).json()
    expect(api.accounts.map((a: { cape: string | null }) => a.cape)).toEqual([CAPE_URL, null])

    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.setViewportSize({ width: 375, height: 800 })
    await openReady(page)
    await expect(skin(page)).toHaveAttribute('data-cape', 'cape')
    await expect(backButton(page, 'Cape')).toHaveAccessibleName('披風 · Cape')
    await expect(backButton(page, 'Elytra')).toHaveAccessibleName('鞘翅 · Elytra')
    await expect(backButton(page, 'Cape')).toHaveAttribute('aria-pressed', 'true')
    for (const name of ['Cape', 'Elytra'] as const) expect((await backButton(page, name).boundingBox())!.height).toBeGreaterThanOrEqual(44)
    await noHScroll(page)

    await turnAround(page)
    await expect.poll(() => magenta(page)).toBeGreaterThan(0)
    const asCape = await frame(page)

    await backButton(page, 'Elytra').click()
    await expect(skin(page)).toHaveAttribute('data-cape', 'elytra')
    await expect(backButton(page, 'Elytra')).toHaveAttribute('aria-pressed', 'true')
    await expect(backButton(page, 'Cape')).toHaveAttribute('aria-pressed', 'false')
    await expect.poll(async () => asCape.equals(await frame(page))).toBe(false)
    await expect.poll(() => magenta(page)).toBeGreaterThan(0)

    await backButton(page, 'Cape').click()
    await expect(skin(page)).toHaveAttribute('data-cape', 'cape')
  })

  test('MCP-13 without a cape, or when Mojang does not answer, there is no switch', async ({ page }) => {
    await openReady(page)
    await accounts(page).getByRole('button', { name: 'EmberAlt' }).click()
    await expect(skin(page)).toHaveAttribute('data-cape', 'none')
    await expect(backSwitch(page)).toHaveCount(0)

    await open(page, `${MOSS}?tab=minecraft`)
    await expect(skin(page)).toHaveAttribute('data-state', 'ready')
    await expect(tile(page, 'Play time')).toHaveText('54 h')
    await expect(skin(page)).toHaveAttribute('data-cape', 'none')
    await expect(backSwitch(page)).toHaveCount(0)
  })

  test('MCP-14 a cape image that fails to load leaves the skin, with no switch and no error', async ({ page }) => {
    await page.route(CAPES, route => route.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' } }))
    const cape = page.waitForResponse(CAPE_URL)
    await openReady(page)
    await cape
    await expect(skin(page)).toHaveAttribute('data-cape', 'none')
    await expect(backSwitch(page)).toHaveCount(0)
    await expect(panel(page).getByRole('alert')).toHaveCount(0)
    await expect(pause(page)).toBeVisible()
  })

  test('MCP-15 the cape leaves and returns with the account, also when it arrives late', async ({ page }) => {
    const pick = (name: string) => accounts(page).getByRole('button', { name }).click()
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await openReady(page)
    await expect(skin(page)).toHaveAttribute('data-cape', 'cape')
    await turnAround(page)
    await expect.poll(() => magenta(page)).toBeGreaterThan(0)

    await pick('EmberAlt')
    await expect(skin(page)).toHaveAttribute('data-cape', 'none')
    await expect(backSwitch(page)).toHaveCount(0)
    await expect.poll(() => magenta(page)).toBe(0)
    await pick('EmberCrafter')
    await expect(skin(page)).toHaveAttribute('data-cape', 'cape')
    await expect.poll(() => magenta(page)).toBeGreaterThan(0)

    let release = () => {}
    const held = new Promise<void>(resolve => (release = resolve))
    await page.route(CAPES, async (route) => {
      await held
      await route.fulfill(image(capePng))
    })
    const asked = page.waitForRequest(CAPE_URL)
    // Not `load`: a cape asked for before that event holds it back, and this one is held until the switch below
    await page.goto(`${EMBER}?tab=minecraft`, { waitUntil: 'domcontentloaded' })
    await hydrated(page)
    await expect(skin(page)).toHaveAttribute('data-state', 'ready')
    await asked
    await pick('EmberAlt')
    const arrived = page.waitForResponse(CAPE_URL)
    release()
    await arrived
    await page.waitForTimeout(500) // nothing should happen: there is no event to wait for
    await expect(skin(page)).toHaveAttribute('data-cape', 'none')
    await expect(backSwitch(page)).toHaveCount(0)
  })

  test('MCP-16 while paused, pressing the back switch turns the back to the visitor, also after a drag', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await openReady(page)
    await expect(skin(page)).toHaveAttribute('data-cape', 'cape')
    const front = await magenta(page) // loading a cape turns nothing: only its edges show

    await backButton(page, 'Elytra').click()
    await expect.poll(() => magenta(page)).toBeGreaterThan(front * 3)

    await backButton(page, 'Cape').click()
    await expect.poll(() => magenta(page)).toBeGreaterThan(front * 3)
    const behind = await frame(page)

    await turnAround(page)
    await expect.poll(async () => behind.equals(await frame(page))).toBe(false)
    await backButton(page, 'Cape').click() // already the active one
    // The same picture, so the drag is undone and the framing is unchanged
    await expect.poll(async () => behind.equals(await frame(page))).toBe(true)
  })

  test('MCP-17 while rotating, pressing the back switch turns nothing', async ({ page }) => {
    // The viewer turns by elapsed time: with a stopped clock it is rotating but stays at the front, so shots can be compared
    await page.addInitScript(() => {
      const now = performance.now()
      performance.now = () => now
    })
    await openReady(page)
    await expect(skin(page)).toHaveAttribute('data-cape', 'cape')
    await expect(pause(page)).toHaveAttribute('aria-pressed', 'false')
    const front = await frame(page)

    await backButton(page, 'Elytra').click()
    await expect.poll(async () => front.equals(await frame(page))).toBe(false)
    await backButton(page, 'Cape').click()
    await expect.poll(async () => front.equals(await frame(page))).toBe(true)
  })

  const DISTANCE = ['奔跑 · Run', '步行 · Walked', '鞘翅 · Elytra', '游泳 · Swim', '坐船 · Boat', '騎馬 · Horse', '騎豬 · Pig', '礦車 · Minecart', '蹲行 · Crouch']
  const ACTIVITIES = ['村民交易次數 · Villager trades', '跳躍次數 · Jumps', '捕獲魚量 · Fish caught']
  const BOSSES = ['終界龍 · Ender Dragon', '凋零怪 · Wither', '遠古深海守衛 · Elder Guardian', '伏守者 · Warden']
  const GROUPS = ['綜合 · Overall', '移動距離 · Distance', '生活 · Activities', '擊殺頭目 · Bosses killed', '挖掘礦物 · Ores mined', '進度 · Advancements']

  const stats = (page: Page) => page.getByTestId('minecraft-stats')
  const headings = (page: Page) => stats(page).getByRole('heading', { level: 3 })
  const group = (page: Page, name: string) => stats(page).locator('section').filter({ has: page.getByRole('heading', { name }) })
  /** How many columns and rows the tiles of one group are laid out in */
  async function grid(page: Page, name: string) {
    const boxes = await group(page, name).locator('dt').evaluateAll(els => els.map((el) => {
      const r = el.parentElement!.getBoundingClientRect()
      return { x: Math.round(r.x), y: Math.round(r.y) }
    }))
    return { columns: new Set(boxes.map(b => b.x)).size, rows: new Set(boxes.map(b => b.y)).size }
  }

  test('MCP-18 every figure has its tile in its group, also at 0; no Warden tile before season 3', async ({ page }) => {
    const wide = page.viewportSize()!.width >= 640
    await test.step('Season 3 shows all six groups and every tile in order', async () => {
      await openReady(page)
      await expect(headings(page)).toHaveText(GROUPS)
      await expect(group(page, '移動距離 · Distance').locator('dt')).toHaveText(DISTANCE)
      await expect(group(page, '移動距離 · Distance').locator('dd')).toHaveText(['512.1 km', '305 km', '640.5 km', '18.25 km', '22 km', '3.9 km', '1.7 km', '1.6 km', '15.5 km'])
      await expect(group(page, '生活 · Activities').locator('dt')).toHaveText(ACTIVITIES)
      await expect(group(page, '生活 · Activities').locator('dd')).toHaveText(['1,250', '21,000', '47'])
      await expect(group(page, '擊殺頭目 · Bosses killed').locator('dt')).toHaveText(BOSSES)
      await expect(group(page, '擊殺頭目 · Bosses killed').locator('dd')).toHaveText(['2', '3', '1', '0'])
    })
    await test.step('Distance is 3 by 3 on a wide screen and 2 columns on a phone', async () => {
      expect(await grid(page, '移動距離 · Distance')).toEqual(wide ? { columns: 3, rows: 3 } : { columns: 2, rows: 5 })
      expect(await grid(page, '擊殺頭目 · Bosses killed')).toEqual(wide ? { columns: 4, rows: 1 } : { columns: 2, rows: 2 })
    })
    for (const [season, pig, bosses] of [['S1', '0 km', ['1', '0', '2']], ['S2', '0.4 km', ['0', '1', '0']]] as const) {
      await test.step(`${season} shows its zeros and three bosses, without the Warden`, async () => {
        await seasons(page).getByRole('button', { name: new RegExp(season) }).click()
        await expect(tile(page, 'Pig')).toHaveText(pig)
        await expect(group(page, '擊殺頭目 · Bosses killed').locator('dt')).toHaveText(BOSSES.slice(0, 3))
        await expect(group(page, '擊殺頭目 · Bosses killed').locator('dd')).toHaveText([...bosses])
      })
    }
    await test.step('An account with zeros in almost everything still shows every tile', async () => {
      await accounts(page).getByRole('button', { name: 'EmberAlt' }).click()
      await expect(headings(page)).toHaveText(GROUPS)
      await expect(group(page, '移動距離 · Distance').locator('dt')).toHaveText(DISTANCE)
      await expect(group(page, '生活 · Activities').locator('dd')).toHaveText(['0', '450', '0'])
      await expect(group(page, '擊殺頭目 · Bosses killed').locator('dd')).toHaveText(['0', '0', '0'])
    })
  })

  test('MCP-19 a null figure has no tile, and a group with none is hidden', async ({ page }) => {
    await test.step('Answer the tab request with null boat, activity and boss figures', async () => {
      await page.route('**/api/members/*/minecraft', async (route) => {
        const body = await (await route.fetch()).json()
        for (const account of body.accounts) {
          for (const season of account.smp) {
            Object.assign(season, { boat_km: null, villager_trades: null, jumps: null, fish_caught: null, ender_dragon_kills: null, wither_kills: null, elder_guardian_kills: null, warden_kills: null })
          }
        }
        await route.fulfill({ json: body })
      })
      await open(page, EMBER) // client-side navigation to the tab, so the browser makes the request
      await page.getByRole('tab', TAB).click()
    })
    await test.step('The boat tile and both empty groups are gone, the rest stays', async () => {
      await expect(headings(page)).toHaveText(['綜合 · Overall', '移動距離 · Distance', '挖掘礦物 · Ores mined', '進度 · Advancements'])
      await expect(group(page, '移動距離 · Distance').locator('dt')).toHaveText(DISTANCE.filter(label => !label.endsWith('Boat')))
      await expect(stats(page)).not.toContainText('null')
    })
  })

  for (const colorScheme of ['light', 'dark'] as const) {
    test.describe(colorScheme, () => {
      test.use({ colorScheme })

      test(`MCP-20 layout and axe with all tiles, at the project width and 375px (${colorScheme})`, async ({ page }) => {
        await openReady(page)
        await expect(page.locator('html')).toHaveClass(new RegExp(colorScheme))
        for (const width of [page.viewportSize()!.width, 375]) {
          await test.step(`At ${width}px: no sideways scroll, no text under 12px, no tile text clipped, axe passes`, async () => {
            await page.setViewportSize({ width, height: 800 })
            await expect(tile(page, 'Warden')).toBeVisible()
            await noHScroll(page)
            const small = await panel(page).evaluate(root => [...root.querySelectorAll<HTMLElement>('*')]
              .filter(el => el.checkVisibility() && [...el.childNodes].some(n => n.nodeType === 3 && n.textContent!.trim()))
              .filter(el => parseFloat(getComputedStyle(el).fontSize) < 12)
              .map(el => `${getComputedStyle(el).fontSize} ${el.textContent!.trim()}`))
            expect(small, 'text under 12px').toEqual([])
            const clipped = await stats(page).locator('dt, dd').evaluateAll(els => els
              .filter(el => el.scrollWidth > el.clientWidth || el.getBoundingClientRect().right > el.parentElement!.getBoundingClientRect().right)
              .map(el => el.textContent!.trim()))
            expect(clipped, 'tile text wider than its tile').toEqual([])
            await axeTab(page, `${colorScheme}-${width}`)
          })
        }
      })
    })
  }
})
