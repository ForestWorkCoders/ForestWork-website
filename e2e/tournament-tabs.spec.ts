// Every tab of the Mahjong Soul and Plazma Burst 2 tournament pages renders. Read-only, desktop and phone projects.
// Local stack only. Third-party image and video hosts are stubbed.
import { test, expect } from './fixtures'
import type { Page } from '@playwright/test'
import { hydrated, isLocal, tournamentPaths } from './helpers'

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64')
const panel = (page: Page) => page.getByRole('tabpanel')

test.beforeEach(async ({ page }) => {
  // No third-party traffic: player heads, video thumbnails and players are stand-ins
  await page.route(/^https:\/\/(mc-heads\.net|i\.ytimg\.com)\//, r => r.fulfill({ contentType: 'image/png', body: PNG }))
  await page.route(/^https:\/\/(www\.)?youtube(-nocookie)?\.com\//, r => r.fulfill({ contentType: 'text/html', body: '<title>stub</title>' }))
  test.skip(!isLocal(), 'runs on the local stack only')
})

for (const game of ['mahjongsoul', 'plazmaburst'] as const) {
  test(`TABS-01 ${game} tournament pages: every tab renders`, async ({ page, request }) => {
    test.slow()
    const errors: string[] = []
    page.on('pageerror', e => errors.push(e.message))
    for (const path of (await tournamentPaths(request, game)).slice(0, 4)) {
      await test.step(`tabs of ${path}`, async () => {
        await page.goto(path)
        await hydrated(page)
        await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1)
        const tabs = page.getByRole('tab')
        const names = await page.getByRole('tablist').first().getByRole('tab').allInnerTexts()
        for (const name of names) {
          const tab = tabs.filter({ hasText: name }).first()
          await tab.click()
          await expect(tab).toHaveAttribute('aria-selected', 'true')
          await expect(panel(page).first()).not.toBeEmpty()
          if (name.includes('VODs')) await expect(panel(page).getByText('尚未有影音記錄。')).toBeVisible()
        }
      })
    }
    expect(errors).toEqual([])
  })
}
