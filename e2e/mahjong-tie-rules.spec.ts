// Mahjong tournament standings: players level on total points are ordered by the regular tie-break chain (server side) and
// players still level share a rank number (feature: tie rules, WL25c). The UI renders what /phases returns.
// Date: 2026-12-04. Dev URL: http://localhost:3000 (pnpm dev). Read-only; the tournament/phases/posts APIs are MOCKED with page.route,
// so this spec proves the UI shows a tie row ordered as given with shared ranks (the chain itself is covered by tests/mahjongTieBreak.test.ts).
// Scenarios: MJTR-01 standings with a tie: ranks 1,1,3,4 then DNF and 取消 at the bottom, tied rows have equal totals, order as given;
//            MJTR-02 standings without ties show ranks 1,2,3 as before; MJTR-03 axe colour-contrast on the tie standings.
// Preconditions: none (no login, no seed data). Navigation is client-side via the Nuxt router (see mahjong-penalties.spec.ts for why:
// page.route cannot intercept requests made by the Nuxt server during SSR). Skips on production until the feature is deployed.
import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { test, expect } from './fixtures'
import { isPreview, watchWrites } from './helpers'

const MONTHLY = '/games/mahjongsoul/tournaments/ce54da96-2df6-433c-a0c8-1c684041ef3e'

type Rank = number | 'DNF' | '取消'
const standing = (rank: Rank, name: string, total: number, games: number) => ({ rank, entrant: { name }, stats: { total, games } })

function phases(withTie: boolean) {
  const standings = withTie
    ? [
        // 玩家甲 and 玩家乙 are level on total and on every tie-break: shared rank 1, next rank is 3
        standing(1, '玩家甲', 30, 4), standing(1, '玩家乙', 30, 4), standing(3, '玩家丙', 20, 4), standing(4, '玩家丁', 10, 4),
        standing('DNF', '玩家戊', 5, 2), standing('取消', '玩家己', 99, 4)
      ]
    : [standing(1, '玩家甲', 30, 4), standing(2, '玩家乙', 20, 4), standing(3, '玩家丙', 10, 4)]
  return [{
    id: 'MAIN', title: '個人積分賽', stage: 'league', sides: 4, entrant: 'player', final: true,
    columns: [{ key: 'total', label: '總分', main: true }, { key: 'games', label: '場數' }],
    groups: [{ id: 'g1', standings, rounds: [] }]
  }]
}

type NuxtWindow = { useNuxtApp?: () => { isHydrating: boolean, $router: { push: (to: string) => unknown } } }

async function openResult(page: Page, withTie: boolean) {
  await page.route(/\/api\/mahjong\/tournaments\/[^/?]+(\?.*)?$/, route => route.fulfill({ json: {
    id: 'ce54da96-2df6-433c-a0c8-1c684041ef3e', title: '模擬月賽', tier: 'monthly', region: 'TW', imageUrl: null,
    duration: '2024-05-01 ~ 2024-05-31', status: '已結束 · Ended', organizer: 'ForestWork', dnfThreshold: 4, format: 'monthly',
    created_at: '2024-05-01T00:00:00Z', content_url: null
  } }))
  await page.route('**/api/mahjong/tournaments/*/phases*', route => route.fulfill({ json: phases(withTie) }))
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
  await expect(page.getByRole('table').first()).toBeVisible()
}

const rows = (page: Page) => page.getByRole('table').first().locator('tbody tr')
const cell = (page: Page, i: number) => rows(page).evaluateAll((trs, n) => trs.map(tr => tr.querySelectorAll('td')[n]?.textContent?.trim()), i)

test.beforeEach(() => {
  test.skip(!isPreview(), 'feature not deployed to production yet')
})

test('MJTR-01 tie: shared rank 1,1,3,4, rows in the given order, DNF and 取消 stay at the bottom', async ({ page }) => {
  const writes = watchWrites(page)
  await openResult(page, true)

  await test.step('two players level on total share rank #1 and the next rank is #3', async () => {
    await expect(rows(page)).toHaveCount(6)
    expect(await cell(page, 0)).toEqual(['#1', '#1', '#3', '#4', 'DNF', '取消'])
  })

  await test.step('rows keep the order the API gave and tied rows have equal totals', async () => {
    const text = await rows(page).evaluateAll(trs => trs.map(tr => tr.textContent ?? ''))
    ;['玩家甲', '玩家乙', '玩家丙', '玩家丁', '玩家戊', '玩家己'].forEach((n, i) => expect(text[i]).toContain(n))
    const totals = await cell(page, 2)
    expect(totals[0]).toBe('30')
    expect(totals[1]).toBe(totals[0])
  })

  await test.step('the DNF row and the 取消 row keep their place at the bottom', async () => {
    await expect(rows(page).nth(4).locator('td').first()).toHaveText('DNF')
    await expect(rows(page).nth(5).locator('td').first()).toHaveText('取消')
  })
  expect(writes).toEqual([])
})

test('MJTR-02 no ties: ranks 1,2,3 as before', async ({ page }) => {
  await openResult(page, false)
  await expect(rows(page)).toHaveCount(3)
  expect(await cell(page, 0)).toEqual(['#1', '#2', '#3'])
})

test('MJTR-03 standings with a tie pass wcag2a/2aa (colour-contrast included)', async ({ page }) => {
  await openResult(page, true)
  await expect(rows(page)).toHaveCount(6)
  const res = await new AxeBuilder({ page }).include('table').withTags(['wcag2a', 'wcag2aa']).analyze()
  const bad = res.violations.filter(v => v.impact === 'serious' || v.impact === 'critical')
    .map(v => `${v.id}: ${v.nodes.map(n => n.any.map(a => a.message).join(' ')).join(' | ')}`)
  expect(bad).toEqual([])
})
