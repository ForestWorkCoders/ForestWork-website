// Brand resource centre, giveaway tool (read-only: the pull button is never clicked) and skill-test hub (guest, no round played).
import { test, expect, type Page } from '@playwright/test'
import { get, noHScroll, watchErrors } from './helpers'

const smallText = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('body *')]
      .filter((e) => e.children.length === 0 && e.textContent?.trim() && (e as HTMLElement).offsetParent && parseFloat(getComputedStyle(e).fontSize) < 12)
      .map((e) => `${e.tagName}:${e.textContent!.trim().slice(0, 20)}`))

test.describe('brand', () => {
  test('BRAND-01 brand page: title, h1, colour / logo / type sections', async ({ page }) => {
    await page.goto('/brand')
    await expect(page).toHaveTitle('品牌資源中心 · ForestWork 品牌指南')
    await expect(page.getByRole('heading', { level: 1, name: '品牌資源中心' })).toBeVisible()
    for (const h of ['主色調與中性色', 'Logo 規範與應用場景', 'Open Sans 與 JetBrains Mono']) await expect(page.getByRole('heading', { name: h })).toBeVisible()
  })

  test('BRAND-02 brand pack: ZIP link, guidelines file and the six logo SVGs are served', async ({ page, request }) => {
    await page.goto('/brand')
    await expect(page.locator('a[href="/brand/forestwork-brand-assets.zip"]')).toBeVisible()
    const zip = await get(request, '/brand/forestwork-brand-assets.zip')
    expect(zip.status()).toBe(200)
    expect(zip.headers()['content-type']).toMatch(/zip|octet-stream/)
    expect((await get(request, '/brand/BRAND_GUIDELINES.md')).status()).toBe(200)
    for (const f of ['logo', 'text-en', 'text-zh']) {
      for (const c of ['white', 'black']) {
        const res = await get(request, `/brand/svg/${f}-${c}.svg`)
        expect(res.status(), `${f}-${c}`).toBe(200)
        expect(res.headers()['content-type']).toContain('image/svg+xml')
      }
    }
  })

  test('BRAND-03 brand page fits the viewport', async ({ page }) => {
    await page.goto('/brand')
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible()
    await noHScroll(page)
  })

  test('BRAND-04 brand page serves no hot-linked images from other hosts', async ({ page }) => {
    await page.goto('/brand')
    const hosts = await page.locator('img').evaluateAll((imgs) => [...new Set(imgs.map((i) => new URL((i as HTMLImageElement).src).host))])
    expect(hosts).toEqual([new URL(page.url()).host])
  })
})

test.describe('giveaway (read-only)', () => {
  test('TOOLS-01 giveaway page: Traditional Chinese heading, URL box, pull button disabled until a list is fetched', async ({ page }) => {
    await page.goto('/tools/giveaway')
    await expect(page.getByRole('heading', { level: 1, name: '林間幸運轉盤 · Multi-Draw Giveaway' })).toBeVisible()
    await expect(page.getByPlaceholder('https://discord.com/channels/.../.../...')).toBeVisible()
    await expect(page.getByRole('button', { name: '第一步：拉取名單' })).toBeDisabled()
    const text = await page.locator('main').innerText()
    expect(text).not.toMatch(/拉取名单|抽奖|开始/)
  })

  test('TOOLS-02 page load makes no write requests and no console errors', async ({ page }) => {
    const errors = watchErrors(page)
    const writes: string[] = []
    page.on('request', (r) => { if (!['GET', 'HEAD'].includes(r.method())) writes.push(`${r.method()} ${new URL(r.url()).pathname}`) })
    await page.goto('/tools/giveaway', { waitUntil: 'load' })
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    expect(writes).toEqual([])
    expect(errors).toEqual([])
  })

  test('TOOLS-03 giveaway fits the viewport and has no text under 12px', async ({ page }) => {
    await page.goto('/tools/giveaway')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await noHScroll(page)
    expect(await smallText(page)).toEqual([])
  })
})

test.describe('skill-test hub (guest, no round is played)', () => {
  const PATH = '/activities/skill-test'
  const slots = (page: Page) => page.getByText(/^\s*\/\/\s*\d\d\s*$/)

  test('SKT-01 hub: 200 with and without a debug query, title, heading, 10 slots, guest label', async ({ page, request, isMobile }) => {
    for (const q of ['', '?debug=anything']) expect((await get(request, PATH + q)).status()).toBe(200)
    await page.goto(PATH)
    await expect(page).toHaveTitle('選手實力評定沙盒 · Skill Test · ForestWork')
    await expect(page.getByRole('heading', { level: 1, name: 'CHOOSE YOUR TRIAL' })).toBeVisible()
    await expect(slots(page)).toHaveCount(10)
    const op = page.getByText('OP: 訪客 · Guest', { exact: true })
    // The operator label is hidden on narrow screens by design; only assert it on desktop.
    if (!isMobile) await expect(op).toBeVisible()
    await expect(op).toHaveAttribute('title', '成績只在 Discord 活動中記錄 · Scores save only inside Discord')
    await expect(page.getByText(/SANDBOX|ENV_STANDALONE/)).toHaveCount(0)
  })

  test('SKT-02 hub load reads the leaderboard with GET only; no score is submitted; no console errors', async ({ page }) => {
    const errors = watchErrors(page)
    const writes: string[] = []
    page.on('request', (r) => { if (!['GET', 'HEAD'].includes(r.method())) writes.push(`${r.method()} ${new URL(r.url()).pathname}`) })
    const board = page.waitForRequest((r) => r.url().includes('/api/activities/leaderboard'))
    await page.goto(PATH)
    expect((await board).method()).toBe('GET')
    await expect(slots(page)).toHaveCount(10)
    expect(writes).toEqual([])
    expect(errors).toEqual([])
  })

  test('SKT-03 trial card artwork loads', async ({ page }) => {
    await page.goto(PATH)
    await expect(slots(page)).toHaveCount(10)
    await expect.poll(() => page.locator('img').evaluateAll((imgs) => imgs.filter((i) => (i as HTMLImageElement).naturalWidth > 0).length)).toBeGreaterThanOrEqual(6)
  })

  test('SKT-04 hub has no text under 12px and does not scroll sideways', async ({ page }) => {
    await page.goto(PATH)
    await expect(slots(page)).toHaveCount(10)
    expect(await smallText(page)).toEqual([])
    await noHScroll(page)
  })

  test('SKT-05 phone 375: hub fits and still lists all slots', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'phone project only')
    await page.setViewportSize({ width: 375, height: 812 })
    await page.goto(PATH)
    await expect(slots(page)).toHaveCount(10)
    await noHScroll(page)
    expect(await smallText(page)).toEqual([])
  })
})
