// Home page + global header/footer. Read-only.
import type { Page } from '@playwright/test'
import { test, expect } from './fixtures'
import { DISCORD_SERVER, html, noHScroll, watchErrors } from './helpers'

const header = (page: Page) => page.locator('header').first()
// Image files shown in the header (light and dark variants are both in the DOM; CSS hides one).
const visibleLogos = (page: Page) =>
  header(page).locator('img').evaluateAll((imgs) =>
    imgs.filter((i) => (i as HTMLElement).offsetParent !== null).map((i) => (i as HTMLImageElement).src.split('/').pop() as string))

test.describe('home', () => {
  test('HOME-01 title and Chinese-first section headings', async ({ page }) => {
    await page.goto('/')
    await expect(page).toHaveTitle('林間小鎮 · ForestWork')
    await expect(page.getByRole('heading', { name: '最新戰報 · Latest results' })).toBeVisible()
    await expect(page.getByRole('heading', { name: '競賽清單 · Circuits' })).toBeVisible()
  })

  test('HOME-02 circuit cards lead to every game page and to a tournament record', async ({ page }) => {
    await page.goto('/')
    const main = page.getByRole('main')
    for (const href of ['/games/mahjongsoul', '/games/plazmaburst', '/games/minecraftsmp', '/games/garticphone']) {
      await expect(main.locator(`a[href^="${href}"]`).first()).toBeVisible()
    }
    await expect(main.locator('a[href*="/tournaments/"]').first()).toBeVisible()
  })

  test('HOME-03 no icon requests to api.iconify.design and no console errors', { tag: '@smoke' }, async ({ page }) => {
    const errors = watchErrors(page)
    const iconify: string[] = []
    page.on('request', (r) => { if (r.url().includes('api.iconify.design')) iconify.push(r.url()) })
    await page.goto('/', { waitUntil: 'load' })
    await expect(page.getByRole('heading', { name: '競賽清單 · Circuits' })).toBeVisible()
    expect(iconify).toEqual([])
    expect(errors).toEqual([])
  })

  test('HOME-04 server HTML carries exactly one Discord embed block with a banner', async ({ request }) => {
    const body = await html(request, '/')
    expect(body.match(/data-hid="discord:component-embed"/g)).toHaveLength(1)
    expect(body).toMatch(/"type":\s*12/)
  })

  test('HOME-05 no horizontal overflow on a phone', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'phone project only')
    await page.goto('/')
    await expect(page.getByRole('heading', { name: '競賽清單 · Circuits' })).toBeVisible()
    await noHScroll(page)
  })
})

test.describe('header + footer', () => {
  test('HDR-01 header is one 64px row at 1280 and nav items do not overlap', async ({ page, isMobile }) => {
    test.skip(isMobile, 'desktop project only')
    await page.goto('/')
    expect((await header(page).boundingBox())!.height).toBe(64)
    const items = await page.locator('header nav li').evaluateAll((lis) =>
      lis.map((l) => l.getBoundingClientRect()).filter((r) => r.width > 0).map((r) => ({ x: r.x, w: r.width, y: r.y })))
    expect(items.length).toBeGreaterThanOrEqual(5)
    items.forEach((it, i) => {
      expect(it.y).toBeLessThan(64)
      if (i) expect(it.x).toBeGreaterThanOrEqual(items[i - 1].x + items[i - 1].w - 1)
    })
  })

  test('HDR-02 header is still one 64px row at 1024', async ({ page, isMobile }) => {
    test.skip(isMobile, 'desktop project only')
    await page.setViewportSize({ width: 1024, height: 800 })
    await page.goto('/')
    expect((await header(page).boundingBox())!.height).toBe(64)
    await expect(page.getByRole('button', { name: 'Plazma Burst 2' })).toBeVisible()
  })

  test('HDR-03 drop-down menus list the series pages', async ({ page, isMobile }) => {
    test.skip(isMobile, 'desktop project only')
    await page.goto('/')
    const nav = page.locator('header nav')
    await nav.getByRole('button', { name: '雀魂麻將' }).hover()
    for (const l of ['賽事規章', '如何加入比賽場']) await expect(page.getByRole('link', { name: l }).first()).toBeVisible()
    await expect(page.getByRole('link', { name: '玩家數據' })).toHaveCount(0) // the sanma page was retired (WL35, #447)
    await nav.getByRole('button', { name: '繪畫系列' }).hover()
    for (const l of ['林間靈魂繪師', '林間交換繪']) await expect(page.getByRole('link', { name: l }).first()).toBeVisible()
    await nav.getByRole('button', { name: '麥塊系列' }).hover()
    await expect(page.getByRole('link', { name: '多人生存 · SMP' }).first()).toBeVisible()
  })

  test('HDR-04 CTF and how-to header links open in the same tab', async ({ page, isMobile }) => {
    test.skip(isMobile, 'desktop project only')
    await page.goto('/')
    const ctf = page.locator('header a[href="/games/ctf"]').first()
    await expect(ctf).toHaveText('謎語人的呻吟')
    await expect(ctf).not.toHaveAttribute('target', '_blank')
    await page.locator('header nav').getByRole('button', { name: '雀魂麻將' }).hover()
    const howTo = page.getByRole('link', { name: '如何加入比賽場' }).first()
    await expect(howTo).toHaveAttribute('href', '/games/mahjongsoul/how-to')
    await expect(howTo).not.toHaveAttribute('target', '_blank')
  })

  test('HDR-05 light mode shows only the black logo and wordmark', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' })
    await page.goto('/')
    const shown = (await visibleLogos(page)).filter((f) => /^(logo|text-en)/.test(f))
    expect(shown.length).toBeGreaterThanOrEqual(1)
    expect(shown.every((f) => f.endsWith('-black.svg'))).toBe(true)
  })

  test('HDR-06 dark mode shows only the white logo and wordmark', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' })
    await page.goto('/')
    const shown = (await visibleLogos(page)).filter((f) => /^(logo|text-en)/.test(f))
    expect(shown.length).toBeGreaterThanOrEqual(1)
    expect(shown.every((f) => f.endsWith('-white.svg'))).toBe(true)
  })

  test('HDR-07 body and headings use Open Sans', async ({ page }) => {
    await page.goto('/')
    const fonts = await page.evaluate(() => [document.body, document.querySelector('h2')!].map((e) => getComputedStyle(e).fontFamily))
    for (const f of fonts) expect(f).toMatch(/^"?Open Sans/)
  })

  test('HDR-08 footer Discord link points to the server in a new tab, with brand and giveaway links', async ({ page }) => {
    await page.goto('/')
    const footer = page.getByRole('contentinfo')
    const discord = footer.getByRole('link', { name: 'Discord' })
    await expect(discord).toHaveAttribute('href', new RegExp(DISCORD_SERVER))
    await expect(discord).toHaveAttribute('target', '_blank')
    await expect(footer.getByRole('link', { name: '品牌資源' })).toHaveAttribute('href', '/brand')
    await expect(footer.getByRole('link', { name: '幸運轉盤' })).toHaveAttribute('href', '/tools/giveaway')
    await expect(footer).toContainText('ForestWork. All rights reserved.')
  })

  test('HDR-09 mobile menu button has an accessible name and tracks its state', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'phone project only')
    await page.goto('/')
    const open = page.getByRole('button', { name: '開啟選單' })
    await expect(open).toHaveAttribute('aria-expanded', 'false')
    await open.click()
    // The open menu is a modal dialog with its own copy of the toggle; the header's copy is covered and aria-hidden.
    // Resolve the button only once the dialog is up, or the click can bind to the covered one and retry forever.
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()
    const close = dialog.getByRole('button', { name: '關閉選單' })
    await expect(close).toHaveAttribute('aria-expanded', 'true')
    await close.click()
    await expect(page.getByRole('button', { name: '開啟選單' })).toHaveAttribute('aria-expanded', 'false')
  })

  test('HDR-10 mobile menu: Discord 登入 sits under 加入Discord at the same width; join link goes to the server', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'phone project only')
    await page.goto('/')
    await page.getByRole('button', { name: '開啟選單' }).click()
    const dialog = page.getByRole('dialog')
    const join = dialog.getByRole('link', { name: '加入Discord' })
    const login = dialog.getByRole('button', { name: 'Discord 登入' })
    await expect(join).toHaveAttribute('href', new RegExp(DISCORD_SERVER))
    await expect(join).toHaveAttribute('target', '_blank')
    const [a, b] = [(await join.boundingBox())!, (await login.boundingBox())!]
    expect(b.y).toBeGreaterThan(a.y)
    expect(Math.abs(a.width - b.width)).toBeLessThanOrEqual(1)
  })

  test('HDR-11 phone header keeps the emblem, drops the wordmark and hides the header login button', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'phone project only')
    await page.setViewportSize({ width: 375, height: 812 })
    await page.goto('/')
    const shown = await visibleLogos(page)
    expect(shown.some((f) => f.startsWith('logo-'))).toBe(true)
    expect(shown.some((f) => f.startsWith('text-en'))).toBe(false)
    await expect(header(page).getByRole('button', { name: 'Discord 登入' })).toBeHidden()
    await noHScroll(page)
  })
})
