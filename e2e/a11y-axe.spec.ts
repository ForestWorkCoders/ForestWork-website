// axe-core sweep over every public page (desktop). Serious + critical violations fail the test.
//
// No rule is disabled. Violations that exist in production TODAY are recorded as findings (A11Y-F*, test.fixme, each one
// asserts the rule is clean on the affected pages). To keep the per-page sweeps able to catch NEW problems, a page's sweep
// ignores only the rule ids listed for that page in KNOWN below; every id there maps to exactly one A11Y-F finding.
// Remove the id from KNOWN and un-fixme the finding when the app is fixed.
import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { test, expect } from './fixtures'
import { PUBLIC_PAGES, firstTournament } from './helpers'

const LANG = 'html-has-lang' // A11Y-F1, every page
// Seeded member linked to a Mahjong account (supabase/seed): the sanma stats now live on the profile Mahjong tab (WL35, #447)
const MAHJONG_TAB = '/profiles/900000000000000001?tab=mahjong'
const KNOWN_LIGHT: Record<string, string[]> = {
  '/brand': ['color-contrast'], // F2
  '/games/ctf': ['color-contrast'], // F2
  '/games/garticphone': ['color-contrast'], // F2
  '/games/mahjongsoul': ['color-contrast'], // F2
  '/games/mahjongsoul/rules': ['color-contrast'], // F2
  '/games/mahjongsoul/how-to': ['color-contrast'], // F2
  '/games/plazmaburst': ['color-contrast'], // F2
  '/games/plazmaburst/rules': ['color-contrast'], // F2
  '/activities/skill-test': ['color-contrast'], // F2
  '/games/minecraftuhc/rules': ['color-contrast'] // F2, the same eyebrow line as the PB2 rules page
}
const KNOWN_DARK: Record<string, string[]> = {
  '/brand': ['color-contrast'] // F2
}

async function violations(page: Page, known: string[] = [], only?: string[]) {
  const builder = new AxeBuilder({ page })
  const res = await (only ? builder.withRules(only) : builder).analyze()
  return res.violations
    .filter(v => (v.impact === 'serious' || v.impact === 'critical') && ![LANG, ...known].includes(v.id))
    .map(v => `${v.id} (${v.impact}) x${v.nodes.length}: ${v.nodes[0].target.join(' ')}`)
}

test.describe('axe (desktop, light)', () => {
  test.use({ colorScheme: 'light' })

  PUBLIC_PAGES.forEach((path, i) => {
    // 13 to 21 are taken by other cases (TEST-CASES.md): pages added after the first twelve start at 22
    const id = i < 12 ? i + 1 : i + 10
    test(`A11Y-${String(id).padStart(2, '0')} axe serious/critical on ${path}`, async ({ page }) => {
      await page.goto(path)
      await expect(page.locator('h1, h2').first()).toBeVisible()
      expect(await violations(page, KNOWN_LIGHT[path])).toEqual([])
    })
  })

  test('A11Y-14 axe serious/critical on Mahjong tournament tabs and PB2 tournament tabs', async ({ page, request }) => {
    const mj = await firstTournament(request, 'mahjongsoul')
    const pb = await firstTournament(request, 'plazmaburst')
    const found: string[] = []
    for (const p of [`${mj}?tab=info`, `${mj}?tab=result`, `${mj}?tab=stats`, `${pb}?tab=result`, `${pb}?tab=stats`]) {
      await page.goto(p)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      found.push(...(await violations(page)).map(v => `${p}: ${v}`))
    }
    expect(found).toEqual([])
  })

  test('A11Y-13 axe serious/critical on the profile Mahjong tab (sanma stats)', async ({ page }) => {
    await page.goto(MAHJONG_TAB)
    await expect(page.getByRole('heading', { name: '極限戰局記錄 · Major Hands' })).toBeVisible()
    expect(await violations(page)).toEqual([])
  })

  test('A11Y-15 axe serious/critical on a Gartic replay page', async ({ page }) => {
    await page.goto('/games/garticphone/2025-07-phase_1')
    await expect(page.getByRole('heading', { level: 2, name: /^Round 1/ })).toBeVisible()
    expect(await violations(page)).toEqual([])
  })
})

test.describe('axe (desktop, dark)', () => {
  test.use({ colorScheme: 'dark' })
  for (const [i, path] of ['/', '/games/mahjongsoul', '/games/plazmaburst', '/brand'].entries()) {
    test(`A11Y-${16 + i} axe serious/critical in dark mode on ${path}`, async ({ page }) => {
      await page.goto(path)
      await expect(page.locator('h1, h2').first()).toBeVisible()
      expect(await violations(page, KNOWN_DARK[path])).toEqual([])
    })
  }
})

// ---- Findings: each runs ONE axe rule on the affected pages and is expected to pass once the app is fixed. ----
test.describe('known accessibility findings', () => {
  const sweep = (rule: string, pages: string[]) => async ({ page }: { page: Page }) => {
    const found: string[] = []
    for (const p of pages) {
      await page.goto(p)
      await expect(page.locator('h1, h2').first()).toBeVisible()
      if (p === MAHJONG_TAB) await expect(page.getByRole('heading', { name: '極限戰局記錄 · Major Hands' })).toBeVisible() // the stats load after the profile
      found.push(...(await violations(page, [], [rule])).map(v => `${p}: ${v}`))
    }
    expect(found).toEqual([])
  }
  const lightPages = (rule: string) => Object.entries(KNOWN_LIGHT).filter(([, r]) => r.includes(rule)).map(([p]) => p)

  test('A11Y-F1 every page sets <html lang>', sweep(LANG, PUBLIC_PAGES))
  // FINDING: low-contrast text (brand eyebrows/code, ctf h1, gartic cards, status-tab sublabels, rules eyebrows, skill-test cards).
  test.fixme('A11Y-F2 colour contrast meets WCAG AA on the listed pages', sweep('color-contrast', lightPages('color-contrast')))
  test('A11Y-F3 giveaway buttons have an accessible name', sweep('button-name', ['/tools/giveaway']))
  test('A11Y-F4 form inputs have labels', sweep('label', ['/games/ctf', MAHJONG_TAB]))
  test('A11Y-F5 icon-only links have a name', sweep('link-name', ['/games/mahjongsoul', '/games/plazmaburst']))
  test('A11Y-F7 PB2 Teams tab images have alt text', async ({ page, request }) => {
    await page.goto(`${await firstTournament(request, 'plazmaburst')}?tab=teams`)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    expect(await violations(page, [], ['image-alt'])).toEqual([])
  })
  // Team tags are neutral text; the team colour stays in the card's left border (decided 2026-12-02).
  test('A11Y-F7b PB2 Teams tab meets AA contrast', async ({ page, request }) => {
    await page.goto(`${await firstTournament(request, 'plazmaburst')}?tab=teams`)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    expect(await violations(page, [], ['color-contrast'])).toEqual([])
  })
  test('A11Y-F6 accessible names contain the visible label', sweep('label-content-name-mismatch', [MAHJONG_TAB, '/activities/skill-test']))
})
