// Minecraft tab on the member profile (WL20 part 1). Date: 2026-12-28.
// Dev URL: BASE_URL from `pnpm e2e:local` (local production build + local Supabase stack with the invented seed; never prod).
// Why a write spec, although it writes nothing: it needs the invented seed (80_smp.sql), so it must not run on a deployed site.
// Scenarios: MCP-01 tab only for members with data; MCP-02 nothing Minecraft fetched before the tab opens; MCP-03 account
//   switch; MCP-04 season switch values; MCP-05 rotation and the pause button; MCP-06 reduced motion; MCP-07 static fallbacks
//   (skin fails, head fails, no WebGL); MCP-08 error and retry; MCP-09 axe light and dark; MCP-10 footer and 375px width.
//   MCP-11 keyboard only, and the picks survive leaving the tab. MCP-07c (fixme: known bug) head retry without WebGL.
//   axe also scans the fallback (MCP-07a) and error (MCP-08) states.
// mc-heads.net is never reached: every request to it is answered here with a generated 64x64 PNG.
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

test.describe('profile Minecraft tab (needs the local seed)', () => {
  let png: Buffer
  test.beforeAll(async () => {
    // Two colours side by side on every face, so a turning model visibly changes
    const half = await sharp({ create: { width: 4, height: 64, channels: 4, background: '#d97706' } }).png().toBuffer()
    png = await sharp({ create: { width: 64, height: 64, channels: 4, background: '#4c7766' } })
      .composite([0, 8, 16, 24, 32, 40, 48, 56].map(left => ({ input: half, left, top: 0 })))
      .png().toBuffer()
  })

  const image = () => ({ status: 200, contentType: 'image/png', body: png, headers: { 'access-control-allow-origin': '*' } })
  test.beforeEach(async ({ page }) => {
    await page.route(MC_HEADS, route => route.fulfill(image()))
  })

  const panel = (page: Page) => page.getByTestId('minecraft-tab')
  const skin = (page: Page) => page.getByTestId('minecraft-skin')
  const pause = (page: Page) => page.getByTestId('minecraft-skin-pause')
  const accounts = (page: Page) => page.getByTestId('minecraft-account-switch')
  const seasons = (page: Page) => page.getByTestId('minecraft-season-switch')
  /** The figure under one tile label */
  const tile = (page: Page, label: string) => page.getByTestId('minecraft-stats').locator('dt', { hasText: label }).locator('+ dd')
  const frame = (page: Page) => skin(page).locator('canvas').screenshot()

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
    const touched = () => requests.filter(u => /mc-heads\.net|skinview3d|\/minecraft$/.test(u))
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
    await expect(tile(page, 'Earned / total')).toHaveText('2 / 2')

    await seasons(page).getByRole('button', { name: /S1/ }).click()
    await expect(page.getByTestId('minecraft-stats')).toContainText('Minecraft 1.17.1 · 2021-09-10 ~ 2021-11-27')
    await expect(tile(page, 'Play time')).toHaveText('123.5 h')
    await expect(tile(page, 'Mobs killed')).toHaveText('4,567')
    await expect(tile(page, 'Players killed')).toHaveText('8')
    await expect(tile(page, 'Deaths')).toHaveText('42')
    await expect(tile(page, 'Run')).toHaveText('321 km')
    await expect(tile(page, 'Walked')).toHaveText('210 km')
    await expect(tile(page, 'Elytra')).toHaveText('0 km')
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

  // Known bug, remove `fixme` with the fix: MinecraftSkin.vue resets headFailed only in loadSkin(), which never runs without
  // a viewer, so one failed head leaves every later account on the name box.
  test.fixme('MCP-07c without WebGL, a failed head does not stick to the next account', async ({ page }) => {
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
    await test.step('Tab through the accounts and pause the rotation with Space', async () => {
      await next(accounts(page).getByRole('button', { name: 'EmberCrafter' }))
      await next(accounts(page).getByRole('button', { name: 'EmberAlt' }))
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
})
