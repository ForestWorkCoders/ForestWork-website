// The site's ways into the UHC pages (#289): header menus, home card, sitemap. Read-only, desktop and phone projects.
// Written 2026-12-29 against http://127.0.0.1:3217 (local seeded Supabase for UHC-N04's tournaments). No login.
//   UHC-N01 desktop 麥塊系列 menu lists the UHC list and rules pages, same tab
//   UHC-N02 phone menu lists them too, and the rules entry navigates
//   UHC-N03 home card goes to the list page in the same tab, like the SMP card
//   UHC-N04 sitemap lists the two UHC pages and every tournament, each once
//   UHC-N05 desktop keyboard opens the menu, reaches both entries, follows one, and Escape closes it
// N01 and N02 also run axe on the open menu in light and dark.
// Run: BASE_URL=http://127.0.0.1:3217 npx playwright test e2e/minecraftuhc-links.spec.ts
import AxeBuilder from '@axe-core/playwright'
import type { Locator, Page } from '@playwright/test'
import { test, expect } from './fixtures'
import { get, hydrated, isLocal, isPreview, sitemapPaths } from './helpers'

const LIST = '/games/minecraftuhc'
const RULES = '/games/minecraftuhc/rules'

/** axe on the open menu, both colour schemes; fails on serious/critical, attaches every violation to the report. */
async function expectAccessible(page: Page, scope: string) {
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme })
    await expect(page.locator('html')).toHaveClass(new RegExp(colorScheme))
    const { violations } = await new AxeBuilder({ page }).include(scope).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
    await test.info().attach(`a11y-violations-${colorScheme}.json`, { body: JSON.stringify(violations), contentType: 'application/json' })
    expect(violations.filter(v => v.impact === 'serious' || v.impact === 'critical').map(v => `${v.id}: ${v.nodes[0]?.target.join(' ')}`)).toEqual([])
  }
}

async function expectUhcEntries(menu: Locator) {
  for (const [name, href] of [['超極限生存競賽', LIST], ['UHC 賽事規章', RULES]] as const) {
    const link = menu.getByRole('link', { name, exact: true })
    await expect(link).toHaveAttribute('href', href)
    await expect(link).not.toHaveAttribute('target', '_blank')
  }
}

test('UHC-N01 desktop 麥塊系列 menu lists the UHC list and rules pages', async ({ page, isMobile }) => {
  test.skip(isMobile, 'desktop project only')
  await page.goto('/')
  await hydrated(page)
  await test.step('Hover 麥塊系列', () => page.locator('header nav').getByRole('button', { name: '麥塊系列' }).hover())
  await expectUhcEntries(page.locator('header nav'))
  await expectAccessible(page, 'header')
})

test('UHC-N02 phone menu lists the UHC pages and the rules entry navigates', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'phone project only')
  await page.goto('/')
  await hydrated(page)
  await test.step('Open the phone menu', () => page.getByRole('button', { name: '開啟選單' }).click())
  const dialog = page.getByRole('dialog')
  await expectUhcEntries(dialog)
  await expectAccessible(page, '[role="dialog"]')
  await test.step('Follow UHC 賽事規章; the menu closes', async () => {
    await dialog.getByRole('link', { name: 'UHC 賽事規章' }).click()
    await expect(page).toHaveURL(new RegExp(`${RULES}$`))
    await expect(dialog).toBeHidden()
  })
})

test('UHC-N03 home card goes to the list page like the SMP card', async ({ page }) => {
  await page.goto('/')
  await hydrated(page)
  const main = page.getByRole('main')
  const card = main.getByRole('link', { name: 'Minecraft UHC' })
  await expect(card).toHaveAttribute('href', LIST)
  const smp = main.getByRole('link', { name: 'Minecraft SMP' })
  expect(await card.getAttribute('target')).toBe(await smp.getAttribute('target'))
  await test.step('Click the Minecraft UHC card', async () => {
    await card.click()
    await expect(page).toHaveURL(new RegExp(`${LIST}$`))
  })
})

test('UHC-N04 sitemap lists the UHC pages and every tournament once', async ({ request, isMobile }) => {
  test.skip(isMobile, 'HTTP only')
  test.skip(isPreview() && !isLocal(), 'preview deployments are noindex, so their sitemap is empty')
  const res = await get(request, '/api/uhc/tournaments')
  expect(res.status()).toBe(200)
  const { tournaments } = await res.json() as { tournaments: { id: string }[] }
  expect(tournaments.length).toBeGreaterThan(0)
  const paths = await sitemapPaths(request)
  const uhc = paths.filter(p => p.startsWith(LIST)).sort()
  expect(uhc).toEqual([LIST, RULES, ...tournaments.map(t => `${LIST}/tournaments/${t.id}`)].sort())
})

test('UHC-N05 desktop keyboard reaches the UHC entries', async ({ page, isMobile }) => {
  test.skip(isMobile, 'desktop project only')
  await page.goto('/')
  await hydrated(page)
  const nav = page.locator('header nav')
  const trigger = nav.getByRole('button', { name: '麥塊系列' })
  const rules = nav.getByRole('link', { name: 'UHC 賽事規章' })

  await test.step('Enter opens the menu and Escape closes it, focus back on the trigger', async () => {
    await trigger.press('Enter')
    await expect(rules).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(rules).toBeHidden()
    await expect(trigger).toBeFocused()
  })

  await test.step('Tab reaches the list then the rules entry, Enter follows it', async () => {
    await page.keyboard.press('Enter')
    await expect(rules).toBeVisible()
    await page.keyboard.press('Tab')
    await expect(nav.getByRole('link', { name: '超極限生存競賽', exact: true })).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(rules).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(new RegExp(`${RULES}$`))
  })
})
