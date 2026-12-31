// Plazma Burst 2: game page, tournament tabs, match page. Read-only; tournament and match are discovered from the pages.
import { test, expect } from './fixtures'
import { firstPb2Match, firstTournament, get, noHScroll } from './helpers'

const GAME = '/games/plazmaburst'

test.describe('plazma burst game page', () => {
  test('PB-01 game page: title, heading, status tabs, tournament cards, Traditional Chinese name', async ({ page }) => {
    await page.goto(GAME)
    await expect(page).toHaveTitle('超時空戰士2 · Plazma Burst 2 · ForestWork')
    await expect(page.getByRole('heading', { name: '超時空戰士 2 · Plazma Burst 2' })).toBeVisible()
    await expect(page.getByRole('tab')).toHaveCount(3)
    await expect(page.locator('main a[href*="/tournaments/"]').first()).toBeVisible()
  })

  test('PB-02 background is a cover image that loads (fixed from md up, scrolling on phones)', async ({ page, request, isMobile }) => {
    await page.goto(GAME)
    const attachment = isMobile ? 'scroll' : 'fixed'
    const bg = await page.evaluate((want) => {
      const el = [...document.querySelectorAll('body *')].find(e => getComputedStyle(e).backgroundAttachment === want && getComputedStyle(e).backgroundImage.includes('url('))
      if (!el) return null
      const s = getComputedStyle(el)
      return { url: s.backgroundImage.match(/url\("?([^")]+)"?\)/)![1], size: s.backgroundSize }
    }, attachment)
    expect(bg, `no ${attachment} background element`).not.toBeNull()
    expect(bg!.size).toBe('cover')
    expect((await get(request, bg!.url)).status()).toBe(200)
  })

  test('PB-03 rules page renders', async ({ page }) => {
    await page.goto(`${GAME}/rules`)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  })

  test('PB-04 phone: game page does not scroll sideways', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'phone project only')
    await page.setViewportSize({ width: 375, height: 812 })
    await page.goto(GAME)
    await expect(page.getByRole('tab').first()).toBeVisible()
    await noHScroll(page)
  })
})

test.describe('plazma burst tournament', () => {
  let t: string
  test.beforeEach(async ({ request }) => {
    t = await firstTournament(request, 'plazmaburst')
  })

  test('PB-05 tournament page: title, h1, rules link and four tabs', async ({ page }) => {
    await page.goto(t)
    await expect(page).toHaveTitle(/ · Plazma League$/)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Rules · 賽規' })).toHaveAttribute('href', `${GAME}/rules`)
    for (const l of ['賽事資訊 · Information', '參賽隊伍 · Teams', '賽事結果 · Result', '玩家數據 · Player Stats']) {
      await expect(page.getByRole('tab', { name: l })).toBeVisible()
    }
  })

  test('PB-06 teams tab lists teams with their [TAG]', async ({ page }) => {
    await page.goto(`${t}?tab=teams`)
    const teams = page.getByRole('heading', { level: 3, name: /^\[[^\]]+\]/ })
    await expect(teams.first()).toBeVisible()
    expect(await teams.count()).toBeGreaterThanOrEqual(2)
  })

  test('PB-07 result tab: Group Stage / Playoffs switch and bracket round names', async ({ page }) => {
    await page.goto(`${t}?tab=result`)
    await expect(page.getByRole('button', { name: '小組賽 · Group Stage' })).toBeVisible()
    await expect(page.getByRole('button', { name: '季後賽 · Playoffs' })).toBeVisible()
    await page.getByRole('button', { name: '季後賽 · Playoffs' }).click()
    for (const r of ['QUARTER-FINALS', 'SEMI-FINALS', 'FINALS']) await expect(page.getByText(new RegExp(`^${r}$`, 'i'))).toBeVisible()
    await expect(page.getByText('Coming Soon')).toHaveCount(0)
  })

  test('PB-08 stats tab: three podium radars and the player table', async ({ page }) => {
    await page.goto(`${t}?tab=stats`)
    await expect(page.getByRole('heading', { name: /頂尖選手/ })).toBeVisible()
    await expect(page.locator('main canvas')).toHaveCount(3)
    for (const h of ['Rank', 'Player', 'Score', 'Kills', 'Deaths', 'KDR']) {
      await expect(page.getByRole('columnheader', { name: h, exact: true })).toBeVisible()
    }
    expect(await page.getByRole('row').count()).toBeGreaterThanOrEqual(4)
  })

  test('PB-09 phone: tabs readable and no sideways scroll on every tab', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'phone project only')
    await page.setViewportSize({ width: 375, height: 812 })
    for (const tab of ['info', 'teams', 'result', 'stats']) {
      await page.goto(`${t}?tab=${tab}`)
      await expect(page.getByRole('tab').first()).toBeVisible()
      await noHScroll(page)
    }
  })
})

test.describe('plazma burst match page', () => {
  test('PB-10 match page: title pattern, both teams, per-player tables, no overflow', async ({ page }) => {
    const href = await firstPb2Match(page)
    await page.goto(href)
    await expect(page).toHaveTitle(/^.+ vs .+ · .+ · ForestWork$/)
    await expect(page.getByRole('heading', { level: 4 })).toHaveCount(2)
    await expect(page.getByRole('table')).toHaveCount(2)
    await expect(page.getByRole('button', { name: 'All Maps' })).toBeVisible()
    await noHScroll(page)
  })

  test('PB-11 phone: match page stays inside 375px', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'phone project only')
    await page.setViewportSize({ width: 375, height: 812 })
    await page.goto(await firstPb2Match(page))
    await expect(page.getByRole('table').first()).toBeVisible()
    await noHScroll(page)
  })

  test('PB-12 unknown or malformed match id answers 404, not 500', async ({ request, page }) => {
    const t = await firstTournament(request, 'plazmaburst')
    for (const id of ['00000000-0000-0000-0000-000000000000', 'not-a-uuid']) {
      const res = await get(request, `/api${t.replace('/games', '')}/matches/${id}`)
      expect(res.status(), id).toBe(404)
      const doc = await page.goto(`${t}/matches/${id}`)
      expect(doc?.status(), id).toBe(404)
      await expect(page).toHaveTitle('找不到對戰 · Match Not Found · ForestWork')
    }
  })
})
