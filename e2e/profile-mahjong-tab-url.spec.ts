// Profile tabs follow the URL (WL35 leftovers, #447). Date: 2026-12-17.
// Dev URL: BASE_URL from `pnpm e2e:local` (local production build + local Supabase stack with the invented seed; never prod).
// Scenarios: clicking the Mahjong tab sets ?tab=mahjong without adding a history entry; clicking Overview removes the
//   param; other query params survive both clicks; history back/forward (a real navigation between the two URLs) and a direct
//   load select the right tab; ?tab=mahjong on a member without a Mahjong account stays on the Overview.
// Preconditions: supabase/seed/10_members.sql: member 900000000000000001 has a Mahjong account (10001), ...003 has none.
//   Read-only: navigation and clicks only.
import type { Page } from '@playwright/test'
import { test, expect } from './fixtures'
import { hydrated } from './helpers'

const EMBER = '900000000000000001'
const NO_MAHJONG = '900000000000000003'
const MAHJONG_TAB = /雀魂 · Mahjong/
const OVERVIEW_TAB = /總覽 · Overview/
const STATS_HEADING = '極限戰局記錄 · Major Hands'

const search = (page: Page) => new URL(page.url()).searchParams
const historyLength = (page: Page) => page.evaluate(() => history.length)
const selected = async (page: Page, tab: RegExp) => expect(page.getByRole('tab', { name: tab })).toHaveAttribute('aria-selected', 'true')

/** In-app navigation (no page load), as a link click would do it: pushes a history entry like a normal link. */
const routerPush = (page: Page, to: string) => page.evaluate((t) => (window as any).useNuxtApp().$router.push(t), to)

test.describe('profile tab and URL', () => {
  test('PTU-01 clicking Mahjong sets ?tab=mahjong without a new history entry; Overview removes it', async ({ page }) => {
    await page.goto('/games/mahjongsoul') // an earlier page, so "back" has somewhere to go
    await page.goto(`/profiles/${EMBER}`)
    await hydrated(page)
    await selected(page, OVERVIEW_TAB)
    const before = await historyLength(page)

    await test.step('click the Mahjong tab', async () => {
      await page.getByRole('tab', { name: MAHJONG_TAB }).click()
      await selected(page, MAHJONG_TAB)
      await expect(page).toHaveURL(new RegExp(`/profiles/${EMBER}\\?tab=mahjong$`))
      await expect(page.getByRole('heading', { name: STATS_HEADING })).toBeVisible()
      expect(await historyLength(page), 'history.length after Mahjong click').toBe(before)
    })
    await test.step('click Overview: the param is gone', async () => {
      await page.getByRole('tab', { name: OVERVIEW_TAB }).click()
      await selected(page, OVERVIEW_TAB)
      await expect(page).toHaveURL(new RegExp(`/profiles/${EMBER}$`))
      expect(search(page).has('tab')).toBe(false)
      expect(await historyLength(page), 'history.length after Overview click').toBe(before)
    })
    await test.step('Back leaves the profile for the page before it (no tab entries in between)', async () => {
      await page.getByRole('tab', { name: MAHJONG_TAB }).click()
      await expect(page).toHaveURL(/tab=mahjong/)
      await page.goBack()
      await expect(page).toHaveURL(/\/games\/mahjongsoul$/)
    })
  })

  test('PTU-02 other query params are kept when the tab changes', async ({ page }) => {
    await page.goto(`/profiles/${EMBER}?ref=e2e&x=1`)
    await hydrated(page)
    await page.getByRole('tab', { name: MAHJONG_TAB }).click()
    await expect(page).toHaveURL(/tab=mahjong/)
    expect(Object.fromEntries(search(page))).toEqual({ ref: 'e2e', x: '1', tab: 'mahjong' })
    await page.getByRole('tab', { name: OVERVIEW_TAB }).click()
    await selected(page, OVERVIEW_TAB)
    await expect.poll(() => Object.fromEntries(search(page))).toEqual({ ref: 'e2e', x: '1' })
  })

  test('PTU-03 a direct load of ?tab=mahjong selects the Mahjong tab; Overview then removes the param', async ({ page }) => {
    await page.goto(`/profiles/${EMBER}?tab=mahjong&ref=e2e`)
    await hydrated(page)
    await selected(page, MAHJONG_TAB)
    await expect(page.getByRole('tab', { name: OVERVIEW_TAB })).toHaveAttribute('aria-selected', 'false')
    await expect(page.getByRole('heading', { name: STATS_HEADING })).toBeVisible()
    await page.getByRole('tab', { name: OVERVIEW_TAB }).click()
    await selected(page, OVERVIEW_TAB)
    await expect.poll(() => Object.fromEntries(search(page))).toEqual({ ref: 'e2e' })
  })

  test('PTU-04 back and forward between the Overview URL and the ?tab=mahjong URL select the matching tab', async ({ page }) => {
    await page.goto(`/profiles/${EMBER}`)
    await hydrated(page)
    await selected(page, OVERVIEW_TAB)
    await routerPush(page, `/profiles/${EMBER}?tab=mahjong`)
    await selected(page, MAHJONG_TAB)
    await expect(page).toHaveURL(/tab=mahjong/)
    await page.goBack()
    await expect(page).toHaveURL(new RegExp(`/profiles/${EMBER}$`))
    await selected(page, OVERVIEW_TAB)
    await expect(page.getByRole('heading', { name: STATS_HEADING })).toBeHidden()
    await page.goForward()
    await expect(page).toHaveURL(/tab=mahjong/)
    await selected(page, MAHJONG_TAB)
    await expect(page.getByRole('heading', { name: STATS_HEADING })).toBeVisible()
  })

  test('PTU-05 a full-page back/forward across the profile restores the tab of that URL', async ({ page }) => {
    await page.goto(`/profiles/${EMBER}?tab=mahjong`)
    await selected(page, MAHJONG_TAB)
    await page.goto(`/profiles/${EMBER}`)
    await selected(page, OVERVIEW_TAB)
    await page.goBack()
    await expect(page).toHaveURL(/tab=mahjong/)
    await selected(page, MAHJONG_TAB)
    await page.goForward()
    await expect(page).toHaveURL(new RegExp(`/profiles/${EMBER}$`))
    await selected(page, OVERVIEW_TAB)
  })

  test('PTU-06 ?tab=mahjong on a member without a Mahjong account stays on the Overview', async ({ page }) => {
    await page.goto(`/profiles/${NO_MAHJONG}?tab=mahjong`)
    await hydrated(page)
    await expect(page.getByRole('heading', { name: /基本資料/ })).toBeVisible()
    await expect(page.getByRole('tab', { name: MAHJONG_TAB })).toHaveCount(0)
    await expect(page.getByRole('heading', { name: STATS_HEADING })).toHaveCount(0)
  })
})
