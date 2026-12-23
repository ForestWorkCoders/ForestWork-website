// Mahjong tournament standings: a player whose month score was cancelled by a penalty ruling shows rank 取消 (feature: result exclusions).
// Date: 2026-12-03. Dev URL: http://localhost:3000 (pnpm dev). Read-only; the phases/posts APIs are MOCKED with page.route.
// Scenarios: MJDQ-01 rank 1,2,3 + DNF + 取消 rows: badge, title, strike-through total, sort order, contiguous ranks, match list;
//            MJDQ-02 tournament with no exclusions renders as before (no 取消); MJDQ-03/04 axe colour-contrast on the standings, light and dark.
// Preconditions: none (no login, no seed data). Navigation is client-side via the Nuxt router (see mahjong-penalties.spec.ts for why:
// page.route cannot intercept requests made by the Nuxt server during SSR). Skips on production until the feature is deployed.
import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { test, expect } from './fixtures'
import { isPreview, watchWrites } from './helpers'

const MONTHLY = '/games/mahjongsoul/tournaments/ce54da96-2df6-433c-a0c8-1c684041ef3e'
const TITLE = '依懲處公告取消當月成績'

const entrant = (name: string) => ({ name })
const standing = (rank: number | 'DNF' | '取消', name: string, total: number) => ({ rank, entrant: entrant(name), stats: { total } })

function phases(withExclusion: boolean) {
  const standings = [
    standing(1, '玩家甲', 30), standing(2, '玩家乙', 20), standing(3, '玩家丙', 10),
    standing('DNF', '玩家丁', 5),
    ...(withExclusion ? [standing('取消', '玩家戊', 99)] : [])
  ]
  const side = (n: string, score: number) => ({ entrant: entrant(n), score })
  return [{
    id: 'MAIN', title: '個人積分賽', stage: 'league', sides: 4, entrant: 'player', final: true,
    columns: [{ key: 'total', label: '總分', main: true }],
    groups: [{
      id: 'g1', standings,
      rounds: [{ id: 'r1', title: 'Round 1', matches: [{
        id: 'm1', url: 'https://game.maj-soul.com/1/?paipu=240501-aaaa-bbbb-cccc-000000000000',
        sides: [side('玩家甲', 30000), side('玩家乙', 25000), side('玩家丙', 20000), side('玩家戊', 15000)]
      }] }]
    }]
  }]
}

type NuxtWindow = { useNuxtApp?: () => { isHydrating: boolean, $router: { push: (to: string) => unknown } } }

async function openResult(page: Page, withExclusion: boolean) {
  // Tournament detail (the page also needs it; the local server may have no database)
  await page.route(/\/api\/mahjong\/tournaments\/[^/?]+(\?.*)?$/, route => route.fulfill({ json: {
    id: 'ce54da96-2df6-433c-a0c8-1c684041ef3e', title: '模擬月賽', tier: 'monthly', region: 'TW', imageUrl: null,
    duration: '2024-05-01 ~ 2024-05-31', status: '已結束 · Ended', organizer: 'ForestWork', dnfThreshold: 4, format: 'monthly',
    created_at: '2024-05-01T00:00:00Z', content_url: null
  } }))
  await page.route('**/api/mahjong/tournaments/*/phases*', route => route.fulfill({ json: phases(withExclusion) }))
  await page.route('**/api/mahjong/tournaments/*/posts*', route => route.fulfill({ json: [] }))
  await page.goto('/games/mahjongsoul')
  await expect(page.getByRole('heading', { name: '雀魂麻將 · Mahjong Soul' })).toBeVisible()
  await page.waitForFunction(() => {
    const n = (window as NuxtWindow).useNuxtApp
    return !!n && !n().isHydrating
  })
  await expect(async () => {
    await page.evaluate(to => (window as NuxtWindow).useNuxtApp!().$router.push(to), MONTHLY)
    await expect(page).toHaveURL(new RegExp(MONTHLY), { timeout: 3_000 })
  }).toPass({ timeout: 20_000 })
  await page.getByRole('tab', { name: '賽事結果 · Result' }).click()
  await expect(page.getByRole('heading', { name: /對局紀錄/ })).toBeVisible()
  await expect(page.getByRole('table').first()).toBeVisible()
}

const rows = (page: Page) => page.getByRole('table').first().locator('tbody tr')

test.beforeEach(() => {
  test.skip(!isPreview(), 'feature not deployed to production yet')
})

test('MJDQ-01 取消 row: badge with title, struck-through total, sorted last, ranks contiguous, still in match list', async ({ page }) => {
  const writes = watchWrites(page)
  await openResult(page, true)
  const table = page.getByRole('table').first()

  await test.step('the 取消 badge is visible with the penalty tooltip', async () => {
    const badge = table.getByText('取消', { exact: true })
    await expect(badge).toBeVisible()
    await expect(badge).toHaveAttribute('title', TITLE)
  })

  await test.step('the 取消 row total is struck through and the row sorts below the DNF row', async () => {
    await expect(rows(page)).toHaveCount(5)
    const cancelled = rows(page).filter({ hasText: '玩家戊' })
    await expect(cancelled).toHaveCount(1)
    await expect(cancelled.getByText('99', { exact: true })).toHaveCSS('text-decoration-line', 'line-through')
    await expect(cancelled.locator('td').first()).toHaveText('取消')
    const names = await rows(page).evaluateAll(trs => trs.map(tr => tr.textContent ?? ''))
    const idx = (n: string) => names.findIndex(t => t.includes(n))
    expect(idx('玩家丁')).toBe(3)
    expect(idx('玩家戊')).toBe(4)
    await expect(rows(page).nth(3).locator('td').first()).toHaveText('DNF')
  })

  await test.step('ranked players are numbered 1..n with no gap', async () => {
    const ranks = await rows(page).evaluateAll(trs => trs.map(tr => tr.querySelector('td')?.textContent?.trim()))
    expect(ranks).toEqual(['#1', '#2', '#3', 'DNF', '取消'])
  })

  await test.step('the excluded player still appears in the match list', async () => {
    const matches = page.getByRole('heading', { name: /對局紀錄/ }).locator('xpath=ancestor::*[.//a[contains(@href,"paipu=")]][1]')
    await expect(matches.getByText('玩家戊').first()).toBeVisible()
  })
  expect(writes).toEqual([])
})

test('MJDQ-02 no exclusions: standings render as before, no 取消 anywhere', async ({ page }) => {
  await openResult(page, false)
  await expect(rows(page)).toHaveCount(4)
  const ranks = await rows(page).evaluateAll(trs => trs.map(tr => tr.querySelector('td')?.textContent?.trim()))
  expect(ranks).toEqual(['#1', '#2', '#3', 'DNF'])
  await expect(page.locator('main').getByText('取消')).toHaveCount(0)
  await expect(page.locator('[title="' + TITLE + '"]')).toHaveCount(0)
})

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`axe colour-contrast (${scheme})`, () => {
    test.use({ colorScheme: scheme })
    test(`MJDQ-0${scheme === 'light' ? 3 : 4} standings with a 取消 row pass wcag2a/2aa in ${scheme} mode`, async ({ page }) => {
      await openResult(page, true)
      await expect(page.getByRole('table').first().getByText('取消', { exact: true })).toBeVisible()
      await expect(page.locator('html')).toHaveClass(scheme === 'dark' ? /(^|\s)dark(\s|$)/ : /^((?!\bdark\b).)*$/)
      const res = await new AxeBuilder({ page }).include('table').withTags(['wcag2a', 'wcag2aa']).analyze()
      const bad = res.violations.filter(v => v.impact === 'serious' || v.impact === 'critical')
        .map(v => `${v.id}: ${v.nodes.map(n => n.any.map(a => a.message).join(' ')).join(' | ')}`)
      expect(bad).toEqual([])
    })
  })
}
