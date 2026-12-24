// Mahjong Soul: list page, tournament page tabs, sanma stats on the profile Mahjong tab (the standalone page was retired in WL35, #447). Read-only; tournaments are discovered, never hard-coded.
import type { APIRequestContext, Page } from '@playwright/test'
import { test, expect } from './fixtures'
import { firstTournament, get, tournamentPaths, html, hydrated, noHScroll, watchErrors } from './helpers'

const LIST = '/games/mahjongsoul'
// Seed-only (member linked to Mahjong account 10001, supabase/seed/20_mahjong_tournaments.sql): local stack only, never smoke / production.
const PROFILE = '/profiles/900000000000000001?tab=mahjong'
// Smoke runs on production, where the newest tournament may be upcoming or have no linked players or stats: walk the newest few until one has data.
const SCAN = 5
// A real linked profile, read from the first tournament result tab that has one, so it exists on any environment.
async function linkedProfile(request: APIRequestContext) {
  const tried = (await tournamentPaths(request, 'mahjongsoul')).slice(0, SCAN)
  for (const t of tried) {
    const m = (await html(request, `${t}?tab=result`)).match(/\/profiles\/[^"?]+\?tab=mahjong/)
    if (m) return m[0]
  }
  throw new Error(`no linked profile (?tab=mahjong) on the result tab of the newest ${tried.length} tournaments`)
}
// A real player id, read from the first tournament stats response that has one.
async function statsPlayerId(request: APIRequestContext) {
  const tried = (await tournamentPaths(request, 'mahjongsoul')).slice(0, SCAN)
  for (const t of tried) {
    const res = await get(request, `/api/mahjong/tournaments/${t.split('/').pop()}/stats`)
    const rows = res.ok() ? await res.json() : []
    if (Array.isArray(rows) && rows[0]?.player_id) return rows[0].player_id as string | number
  }
  throw new Error(`no player in the stats of the newest ${tried.length} tournaments`)
}
const tabsOf = (page: Page) => page.getByRole('tab')
const details = (page: Page) => page.locator('main a[href*="/tournaments/"]')
const smallText = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('main *')]
      .filter(e => e.children.length === 0 && e.textContent?.trim() && (e as HTMLElement).offsetParent && parseFloat(getComputedStyle(e).fontSize) < 12)
      .map(e => `${e.tagName}:${e.textContent!.trim().slice(0, 20)}`))

test.describe('mahjong list', () => {
  test('MJ-01 list page: title, heading, three status tabs and tournament cards', { tag: '@smoke' }, async ({ page }) => {
    await page.goto(LIST)
    await expect(page).toHaveTitle('雀魂麻將 · Mahjong Soul · ForestWork')
    await expect(page.getByRole('heading', { name: '雀魂麻將 · Mahjong Soul' })).toBeVisible()
    await expect(tabsOf(page)).toHaveCount(3)
    for (const l of ['ONGOING', 'PAST', 'UPCOMING']) await expect(page.getByRole('tab', { name: new RegExp(`^${l}`) })).toBeVisible()
    await expect(details(page).first()).toBeVisible()
  })

  test('MJ-02 Past search filters by name and shows no cards for a nonsense query', async ({ page }) => {
    await page.goto(LIST)
    await page.getByRole('tab', { name: /^PAST/ }).click()
    const search = page.getByPlaceholder('Search Past Tournaments...')
    await search.fill('7月')
    await expect(details(page).first()).toBeVisible()
    const names = await page.locator('main h3').allInnerTexts()
    expect(names.length).toBeGreaterThanOrEqual(1)
    for (const n of names) expect(n).toContain('7月')
    await search.fill('zzzzzzzz')
    await expect(details(page)).toHaveCount(0)
  })

  test('MJ-03 Past list page 2 shows different tournaments', async ({ page }) => {
    await page.goto(LIST)
    await page.getByRole('tab', { name: /^PAST/ }).click()
    const first = await details(page).first().getAttribute('href')
    await page.getByRole('button', { name: 'Page 2' }).click()
    await expect(details(page).first()).not.toHaveAttribute('href', first!)
  })

  test('MJ-04 phone: list tabs and cards fit without sideways scroll', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'phone project only')
    await page.setViewportSize({ width: 375, height: 812 })
    await page.goto(LIST)
    await expect(details(page).first()).toBeVisible()
    await noHScroll(page)
  })

  test('MJ-05 rules and how-to pages render with their PDF links', async ({ page, request }) => {
    await page.goto(`${LIST}/rules`)
    await expect(page.getByRole('heading', { level: 1, name: '賽事通用規則' })).toBeVisible()
    const pdf = page.locator('a[href$=".pdf"]').first()
    await expect(pdf).toBeVisible()
    expect((await get(request, (await pdf.getAttribute('href'))!)).headers()['content-type']).toContain('pdf')
    await page.goto(`${LIST}/how-to`)
    await expect(page.getByRole('heading', { level: 1, name: '參賽教學指南' })).toBeVisible()
  })
})

test.describe('mahjong tournament', () => {
  let t: string
  test.beforeEach(async ({ request }) => {
    t = await firstTournament(request, 'mahjongsoul')
  })

  test('MJ-06 tournament page: title suffix, h1, breadcrumb, rules link and three tabs', async ({ page }) => {
    await page.goto(t)
    await expect(page).toHaveTitle(/ · ForestWork Mahjong$/)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(page.getByRole('link', { name: '首頁 · Home' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Rules · 賽規' })).toHaveAttribute('href', `${LIST}/rules`)
    await expect(tabsOf(page)).toHaveCount(3)
    for (const l of ['賽事資訊 · Information', '賽事結果 · Result', '玩家數據 · Player Stats']) {
      await expect(page.getByRole('tab', { name: l })).toBeVisible()
    }
  })

  test('MJ-07 info tab: markdown lists keep bullets with a 24px indent', async ({ page }) => {
    await page.goto(`${t}?tab=info`)
    const ul = page.locator('main ul').first()
    await expect(ul).toBeVisible()
    const css = await ul.evaluate(e => ({ type: getComputedStyle(e).listStyleType, pad: getComputedStyle(e).paddingLeft }))
    expect(css).toEqual({ type: 'disc', pad: '24px' })
  })

  test('MJ-07b info tab: raw HTML in the markdown renders, only a YouTube iframe is kept, nothing shows as text', async ({ page }) => {
    await page.route(/youtube\.com/, route => route.abort()) // the embed must not leave the local stack
    await page.goto(`${t}?tab=info`)
    await expect(page.locator('main center').getByRole('heading', { name: 'Seed Banner' })).toBeVisible()
    await expect(page.locator('main iframe')).toHaveCount(1)
    await expect(page.locator('main iframe')).toHaveAttribute('src', 'https://www.youtube.com/embed/seedvideo')
    expect(await page.locator('main').innerText()).not.toMatch(/<center>|<iframe|&lt;/)
  })

  test('MJ-08 result tab: standings table, matches list and replay links', { tag: '@smoke' }, async ({ page }) => {
    await page.goto(`${t}?tab=result`)
    await expect(page.getByRole('table').first()).toBeVisible()
    expect(await page.getByRole('row').count()).toBeGreaterThanOrEqual(2)
    await expect(page.getByRole('heading', { name: /對局紀錄/ })).toBeVisible()
    await expect(page.locator('a[href^="https://game.maj-soul.com/"]').first()).toBeVisible()
  })

  test('MJ-09 stats tab: three podium radars drawn, table headers in Traditional Chinese', async ({ page }) => {
    await page.goto(`${t}?tab=stats`)
    await expect(page.getByRole('heading', { name: /頂尖選手/ })).toBeVisible()
    const canvases = page.locator('main canvas')
    await expect(canvases).toHaveCount(3)
    for (const w of await canvases.evaluateAll(cs => cs.map(c => (c as HTMLCanvasElement).width))) expect(w).toBeGreaterThan(0)
    for (const h of ['選手', '場數', '平均順位', '一位率', '被飛率']) await expect(page.getByRole('columnheader', { name: h, exact: true })).toBeVisible()
  })

  test('MJ-10 stats tab: Playstyle sub-tab headers and no hyphen placeholders in cells', async ({ page }) => {
    await page.goto(`${t}?tab=stats`)
    await page.getByText('打法風格 · Playstyle Stats').click()
    await expect(page.getByRole('columnheader', { name: '和牌率' })).toBeVisible()
    const cells = await page.getByRole('cell').allInnerTexts()
    expect(cells.length).toBeGreaterThan(0)
    expect(cells.filter(c => c.trim() === '-')).toEqual([])
  })

  test('MJ-11 dark mode page background is #0D1117', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' })
    await page.goto(t)
    await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(13, 17, 23)')
  })

  test('MJ-12 server HTML: one Discord embed block, no unresolved component tags', async ({ request }) => {
    const body = await html(request, t)
    expect(body.match(/data-hid="discord:component-embed"/g)).toHaveLength(1)
    expect(body).not.toMatch(/<(Tournament|Mahjong)[A-Z][A-Za-z]*[\s>/]/)
  })

  test('MJ-13 phone: tab labels show in full and the page does not scroll sideways', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'phone project only')
    await page.setViewportSize({ width: 375, height: 812 })
    await page.goto(t)
    for (const l of ['賽事資訊 · Information', '賽事結果 · Result', '玩家數據 · Player Stats']) {
      const tab = page.getByRole('tab', { name: l })
      await tab.scrollIntoViewIfNeeded()
      await expect(tab).toBeVisible()
      expect(await tab.evaluate(e => e.scrollWidth <= e.clientWidth)).toBe(true)
    }
    await noHScroll(page)
  })

  test('MJ-14 no visible text under 12px on list, tournament and profile Mahjong-tab pages', async ({ page }) => {
    for (const p of [LIST, t, PROFILE]) {
      await page.goto(p)
      await expect(page.locator('main h1, main h2').first()).toBeVisible()
      expect(await smallText(page), p).toEqual([])
    }
  })
})

test.describe('sanma stats on the profile Mahjong tab', () => {
  const sectionHeading = (page: Page, name: string) => page.getByRole('heading', { name })

  test('SAN-01 profile Mahjong tab: sections, charts, ladder tile; achievements first, ends with Major Hands', { tag: '@smoke' }, async ({ page, request }) => {
    const errors = watchErrors(page)
    const profile = await linkedProfile(request)
    await page.goto(profile)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(page.getByRole('tab', { name: /雀魂 · Mahjong/ })).toHaveAttribute('aria-selected', 'true')
    for (const h of ['榮譽與成就 · Achievements', '基礎戰績矩陣 · Basic Performance', '累計順位戰績 · Rank Distribution', '四維選手畫像 · Performance Radar', '近期競技走勢 · Recent Form']) {
      await expect(sectionHeading(page, h)).toBeVisible()
    }
    await expect(page.getByText('天梯等級')).toBeVisible()
    await expect.poll(() => page.locator('canvas').count()).toBeGreaterThanOrEqual(1)
    await expect(page.getByRole('tabpanel').getByRole('heading', { level: 2 }).last()).toHaveText('極限戰局記錄 · Major Hands')
    expect(errors).toEqual([])
  })

  test('SAN-02 the range buttons and the month / filter inputs have labels', async ({ page }) => {
    await page.goto(PROFILE)
    await expect(page.getByLabel('起始月份')).toBeVisible()
    await expect(page.getByLabel('結束月份')).toBeVisible()
    await expect(page.getByRole('checkbox', { name: /排除邀請賽/ })).toBeVisible()
    for (const r of ['生涯全部', '近12個月', '2026全年', '2025全年', '2024全年']) await expect(page.getByRole('button', { name: r })).toBeVisible()
  })

  test('SAN-03 opponents are links to their profile; keyboard Enter opens it on the Mahjong tab', async ({ page }) => {
    await page.goto(PROFILE)
    await expect(sectionHeading(page, '最常同桌宿敵 · Frequent Opponents')).toBeVisible()
    await hydrated(page)
    const opp = page.getByRole('tabpanel').getByRole('link', { name: /前往該選手的個人檔案/ }).first()
    await expect(opp).toBeVisible()
    const href = await opp.getAttribute('href')
    expect(href).toMatch(/^\/profiles\/\d+\?tab=mahjong$/)
    await opp.focus()
    await expect(opp).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(new RegExp(`${href!.replace('?', '\\?')}$`))
    await expect(page.getByRole('tab', { name: /雀魂 · Mahjong/ })).toHaveAttribute('aria-selected', 'true')
  })

  test('SAN-04 phone: no sideways scroll at 375', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'phone project only')
    await page.setViewportSize({ width: 375, height: 812 })
    await page.goto(PROFILE)
    await expect(sectionHeading(page, '極限戰局記錄 · Major Hands')).toBeVisible()
    await noHScroll(page)
  })

  test('SAN-05 the player endpoint returns placements and radar', { tag: '@smoke' }, async ({ request }) => {
    const res = await get(request, `/api/mahjong/players/${await statsPlayerId(request)}/sanma`)
    expect(res.status()).toBe(200)
    expect(await res.json()).toEqual(expect.objectContaining({ basicStats: expect.any(Object), placements: expect.any(Object), radarStats: expect.any(Object) }))
  })
})
