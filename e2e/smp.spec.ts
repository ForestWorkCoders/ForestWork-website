// Minecraft SMP page. Read-only. Clicking Coming Soon only changes button text; the clipboard is stubbed first.
import { test, expect } from '@playwright/test'
import { get, noHScroll, stubClipboard } from './helpers'

const PATH = '/games/minecraftsmp'

test.describe('minecraft smp', () => {
  test('SMP-01 page renders: title, heading, three season links to their pages.dev sites in new tabs', async ({ page }) => {
    await page.goto(PATH, { waitUntil: 'load' })
    await expect(page).toHaveTitle('林間SMP · ForestWork')
    await expect(page.getByRole('heading', { level: 1, name: '林間SMP' })).toBeVisible()
    for (const [i, name] of ['第一季', '第二季', '第三季'].entries()) {
      const a = page.getByRole('link', { name })
      await expect(a).toHaveAttribute('href', `https://forestwork-smp-s${i + 1}.pages.dev`)
      await expect(a).toHaveAttribute('target', '_blank')
    }
  })

  test('SMP-02 Coming Soon button changes its text and never writes to the clipboard', async ({ page }) => {
    await stubClipboard(page)
    await page.goto(PATH, { waitUntil: 'load' })
    await page.getByRole('button', { name: 'Coming Soon' }).click()
    await expect(page.getByText('told you to coming soon :(')).toBeVisible()
    expect(await page.evaluate(() => (window as any).__copied)).toEqual([])
  })

  test('SMP-03 hero video does not preload the whole file and is served as mp4; still image served', async ({ page, request }) => {
    await page.goto(PATH, { waitUntil: 'load' })
    const video = page.locator('video')
    await expect(video).toHaveCount(1)
    expect(await video.getAttribute('preload')).not.toBe('auto')
    const src = await video.evaluate((v) => (v as HTMLVideoElement).currentSrc)
    const head = await request.head(src)
    expect(head.status()).toBe(200)
    expect(head.headers()['content-type']).toContain('video/mp4')
    expect((await get(request, '/images/minecraftsmp/hero-still.webp')).status()).toBe(200)
  })

  test.describe('reduced motion', () => {
    test.use({ reducedMotion: 'reduce' })
    test('SMP-04 reduced motion shows the still image and no video element', async ({ page }) => {
      await page.goto(PATH, { waitUntil: 'load' })
      await expect(page.locator('img[src*="hero-still"]')).toHaveCount(1)
      await expect(page.locator('video')).toHaveCount(0)
    })
  })

  test('SMP-05 no horizontal overflow', async ({ page }) => {
    await page.goto(PATH, { waitUntil: 'load' })
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await noHScroll(page)
  })
})
