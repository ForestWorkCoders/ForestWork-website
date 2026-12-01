// Gartic Phone replay list + replay page. Read-only. Phone touch swipes are manual (see TEST-CASES.md).
import { test, expect } from '@playwright/test'
import { get, html, noHScroll } from './helpers'

const LIST = '/games/garticphone'
const SESSION = `${LIST}/2025-07-phase_1`
const links = (body: string) => [...body.matchAll(/href="\/games\/garticphone\/([0-9]{4}-[0-9]{2}-phase_[0-9]+)"/g)].map((m) => m[1])

test.describe('gartic list', () => {
  test('GP-01 server HTML lists the sessions (works without JS), no loading placeholder, Traditional mode name', async ({ request }) => {
    const body = await html(request, LIST)
    expect(new Set(links(body)).size).toBeGreaterThanOrEqual(60)
    expect(body).not.toContain('LOADING ARCHIVES')
    expect(body).toContain('動畫接力')
    expect(body).not.toContain('动画接力')
  })

  test('GP-02 list page: heading, newest session first, no /data/index.json request', async ({ page }) => {
    const index: string[] = []
    page.on('request', (r) => { if (r.url().endsWith('/data/index.json')) index.push(r.url()) })
    await page.goto(LIST)
    await expect(page).toHaveTitle('林間靈魂繪師 · ForestWork')
    await expect(page.getByRole('heading', { level: 1, name: '林間靈魂繪師 精彩重現' })).toBeVisible()
    const ids = await page.locator(`a[href^="${LIST}/"]`).evaluateAll((as) => as.map((a) => a.getAttribute('href')!.split('/').pop()!))
    expect(ids.length).toBeGreaterThanOrEqual(60)
    expect(ids[0].slice(0, 7) >= ids[ids.length - 1].slice(0, 7)).toBe(true)
    expect(index).toEqual([])
  })

  test('GP-03 list cards use at most three font sizes each and the page does not overflow', async ({ page }) => {
    await page.goto(LIST)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await noHScroll(page)
    const worst = await page.locator(`a[href^="${LIST}/"]`).evaluateAll((as) =>
      Math.max(...as.slice(0, 20).map((a) => new Set([...a.querySelectorAll('*')].filter((e) => e.children.length === 0 && e.textContent?.trim()).map((e) => getComputedStyle(e).fontSize)).size)))
    expect(worst).toBeLessThanOrEqual(3)
  })

  test('GP-04 data index is served and robots lets it through', async ({ request }) => {
    const res = await get(request, '/data/index.json')
    expect(res.status()).toBe(200)
    const list = await res.json()
    expect(list.length).toBeGreaterThanOrEqual(60)
    expect(list[0]).toEqual(expect.objectContaining({ id: expect.any(String), mode: expect.any(String), chainsCount: expect.any(Number) }))
  })
})

test.describe('gartic replay page', () => {
  test('GP-05 replay page: title carries the round, cover shows, arrows start at the first slide', async ({ page }) => {
    await page.goto(SESSION)
    await expect(page).toHaveTitle(/^\d{4}\/\d{2} Round \d+.* · 林間靈魂繪師 · ForestWork$/)
    await expect(page.getByRole('heading', { level: 2, name: /^Round 1/ })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Previous Frame (Up)' })).toBeDisabled()
    await expect(page.getByRole('button', { name: 'Previous Chain (Left)' })).toBeDisabled()
    await expect(page.getByRole('button', { name: 'Next Frame (Down)' })).toBeEnabled()
    await expect(page.getByRole('button', { name: 'Next Chain (Right)' })).toBeEnabled()
  })

  test('GP-06 Down moves from the cover to the first drawing; Down disables at the last frame', async ({ page }) => {
    await page.goto(SESSION)
    const down = page.getByRole('button', { name: 'Next Frame (Down)' })
    const up = page.getByRole('button', { name: 'Previous Frame (Up)' })
    await expect(down).toBeEnabled()
    await down.click()
    await down.click()
    await expect(up).toBeEnabled()
    await expect(page.locator('section.present section.present img').first()).toBeVisible()
    for (let i = 0; i < 40 && (await down.isEnabled()); i++) await down.click()
    await expect(down).toBeDisabled()
    await expect(up).toBeEnabled()
  })

  test('GP-08 unknown or legacy session ids show the not-found message and generic title', async ({ page, request }) => {
    for (const id of ['2022-05-phase-1', '2022-13-phase_9']) {
      await page.goto(`${LIST}/${id}`)
      await expect(page.getByText('找不到這場對局')).toBeVisible()
      await expect(page).toHaveTitle('林間靈魂繪師 · ForestWork')
    }
    expect((await get(request, '/data/2022-05-phase-1.json')).status()).toBe(404)
  })

  // FINDING (SEO): an unknown session id renders the not-found message but answers HTTP 200 (soft 404).
  test.fixme('GP-09 unknown session id answers HTTP 404', async ({ request }) => {
    expect((await get(request, `${LIST}/2022-13-phase_9`)).status()).toBe(404)
  })

  test('GP-10 phone: list and replay fit 375px; replay card stays in the viewport', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'phone project only')
    await page.setViewportSize({ width: 375, height: 812 })
    await page.goto(LIST)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await noHScroll(page)
    await page.goto(SESSION)
    await page.getByRole('button', { name: 'Next Frame (Down)' }).click()
    await page.getByRole('button', { name: 'Next Frame (Down)' }).click()
    const img = page.locator('section.present section.present img').first()
    await expect(img).toBeVisible()
    const box = (await img.boundingBox())!
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(375)
    expect(box.y + box.height).toBeLessThanOrEqual(812)
    await noHScroll(page)
  })
})
