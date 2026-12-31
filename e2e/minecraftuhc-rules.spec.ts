// Minecraft UHC general rules page (/games/minecraftuhc/rules). Read-only, desktop and phone projects.
// Date: 2026-12-29. Dev URL: BASE_URL (local production build on http://127.0.0.1:3217).
// Scenarios:
//   UHC-R01 the page answers 200; the PDF is served as application/pdf with the published bytes (sha256)
//   UHC-R02 「賽規 · Rules」 on the list page opens the rules page
//   UHC-R03 「Rules · 賽規」 on a tournament page opens the rules page
//   UHC-R04 desktop: PDF frame shown, mobile fallback hidden, download button saves under its own name (desktop project)
//   UHC-R05 375px: mobile button points at the PDF, frame hidden, no sideways scroll (phone project)
//   UHC-R06 breadcrumb goes back to /games/minecraftuhc
//   UHC-R07 axe, 1280px and 375px, light and dark (desktop project)
// Known, pre-existing (F2 in a11y-axe.spec.ts): color-contrast on the eyebrow line 「Minecraft UHC · Rulebook」, same as
// the Plazma Burst rules page. Only that node is let through.
// Preconditions: none, except R03: local stack seeded by supabase/seed/90_uhc.sql (skipped anywhere else). Nothing is written.
// What the frame draws is not asserted: the headless browser has no PDF viewer.
// Run: BASE_URL=http://127.0.0.1:3217 npx playwright test e2e/minecraftuhc-rules.spec.ts
import AxeBuilder from '@axe-core/playwright'
import { createHash } from 'node:crypto'
import type { Page } from '@playwright/test'
import { test, expect } from './fixtures'
import { get, hydrated, isLocal, noHScroll, UHC_SEED } from './helpers'

const LIST = '/games/minecraftuhc'
const RULES = '/games/minecraftuhc/rules'
const PDF = '/docs/UHCRule2024.pdf'
const PDF_SHA256 = '34191452a7ef638dfa59c8c1143efe5e46274d19320a91a42f532527c33e1f04'
const PDF_NAME = 'Minecraft UHC General Rules.pdf'
const EYEBROW = 'Minecraft UHC · Rulebook'
const PHONE = { width: 375, height: 812 }

const heading = (page: Page) => page.getByRole('heading', { level: 1, name: '賽事通用規則' })
const frame = (page: Page) => page.getByTitle('Minecraft UHC General Rules')
const downloadButton = (page: Page) => page.getByRole('link', { name: '下載 PDF 版' })
const mobileButton = (page: Page) => page.getByRole('link', { name: '全螢幕開啟規則' })

async function open(page: Page, path = RULES) {
  await page.goto(path)
  await hydrated(page)
}

/** Both rules links open in a new tab */
async function opensRulesTab(page: Page, linkName: string) {
  const popup = page.waitForEvent('popup')
  await page.getByRole('main').getByRole('link', { name: linkName }).click()
  const tab = await popup
  await expect(tab).toHaveURL(new RegExp(`${RULES}$`))
  await expect(heading(tab)).toBeVisible()
}

test('UHC-R01 page and PDF are served', async ({ request }) => {
  await test.step('the page answers 200', async () => {
    expect((await get(request, RULES)).status()).toBe(200)
  })
  await test.step('the PDF is served as application/pdf with the published bytes', async () => {
    const res = await get(request, PDF)
    expect(res.status()).toBe(200)
    expect(res.headers()['content-type']).toBe('application/pdf')
    expect(createHash('sha256').update(await res.body()).digest('hex')).toBe(PDF_SHA256)
  })
})

test('UHC-R02 the list page link opens the rules', async ({ page }) => {
  await test.step('open the tournament list', async () => {
    await open(page, LIST)
  })
  await test.step('click 「賽規 · Rules」', async () => {
    await opensRulesTab(page, '賽規 · Rules')
  })
})

test('UHC-R03 the tournament page link opens the rules', async ({ page, request }) => {
  test.skip(!isLocal(), 'invented UHC seed rows exist only on the local stack')
  const seed = await get(request, `/api/uhc/tournaments/${UHC_SEED['test-muhc-3']}`)
  test.skip(seed.status() === 404, 'supabase/seed/90_uhc.sql is not loaded')
  await test.step('open a tournament page', async () => {
    await open(page, `${LIST}/tournaments/${UHC_SEED['test-muhc-3']}`)
  })
  await test.step('click 「Rules · 賽規」', async () => {
    await opensRulesTab(page, 'Rules · 賽規')
  })
})

test('UHC-R04 desktop shows the PDF frame and the download button', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'desktop layout')
  for (const scheme of ['light', 'dark'] as const) {
    await test.step(`open the rules in ${scheme} mode: frame shown, mobile fallback hidden`, async () => {
      await page.emulateMedia({ colorScheme: scheme })
      await open(page)
      await expect(page.locator('html')).toHaveClass(new RegExp(scheme))
      await expect(heading(page)).toBeVisible()
      await expect(frame(page)).toBeVisible()
      await expect(frame(page)).toHaveAttribute('src', `${PDF}#toolbar=0&navpanes=0&scrollbar=0`)
      await expect(mobileButton(page)).toBeHidden()
      await expect(page.getByRole('heading', { name: 'Read the rules on Mobile Devices' })).toBeHidden()
      await noHScroll(page)
    })
  }
  await test.step('the download button saves the PDF under its own name', async () => {
    await expect(downloadButton(page)).toHaveAttribute('href', PDF)
    await expect(downloadButton(page)).toHaveAttribute('download', PDF_NAME)
    const download = page.waitForEvent('download')
    await downloadButton(page).click()
    expect((await download).suggestedFilename()).toBe(PDF_NAME)
  })
})

for (const scheme of ['light', 'dark'] as const) {
  test(`UHC-R05 375px shows the mobile button, no sideways scroll (${scheme})`, async ({ page, isMobile }) => {
    test.skip(!isMobile, 'sets 375px itself, so the phone project is enough')
    await test.step('open the rules on a 375px screen', async () => {
      await page.emulateMedia({ colorScheme: scheme })
      await page.setViewportSize(PHONE)
      await open(page)
      await expect(page.locator('html')).toHaveClass(new RegExp(scheme))
    })
    await test.step('the mobile button points at the PDF and the frame is hidden', async () => {
      await expect(mobileButton(page)).toBeVisible()
      await expect(mobileButton(page)).toHaveAttribute('href', PDF)
      await expect(mobileButton(page)).toHaveAttribute('target', '_blank')
      await expect(frame(page)).toBeHidden()
      await expect(downloadButton(page)).toBeVisible()
    })
    await test.step('nothing scrolls sideways', async () => {
      await noHScroll(page)
    })
  })
}

test('UHC-R06 breadcrumb goes back to the list', async ({ page }) => {
  await test.step('open the rules', async () => {
    await open(page)
  })
  await test.step('click 「賽事大廳 · Tournaments」 in the breadcrumb', async () => {
    await page.getByRole('navigation', { name: 'breadcrumb' }).getByRole('link', { name: '賽事大廳 · Tournaments' }).click()
    await expect(page).toHaveURL(new RegExp(`${LIST}$`))
    await expect(page.getByRole('textbox', { name: 'Search Past Tournaments...' })).toBeVisible()
  })
})

test('UHC-R07 axe: only the known eyebrow contrast, light and dark', async ({ page, isMobile }, info) => {
  test.skip(isMobile, 'sets 375px too, so one project is enough')
  test.slow()
  const all: { scheme: string, width: number, id: string, impact: string, count: number, example: string }[] = []
  const unexpected: string[] = []
  const sizes = [page.viewportSize()!, PHONE]
  for (const scheme of ['light', 'dark'] as const) {
    for (const size of sizes) {
      await test.step(`scan at ${size.width}px (${scheme})`, async () => {
        await page.emulateMedia({ colorScheme: scheme })
        await page.setViewportSize(size)
        await open(page)
        await expect(heading(page)).toBeVisible()
        await expect(page.locator('html')).toHaveClass(new RegExp(scheme))
        // Let the fade-in end, so contrast is the resting one (the spinner behind the frame never ends)
        await page.evaluate(() => Promise.all(document.getAnimations()
          .filter(a => a.effect?.getTiming().iterations !== Infinity)
          .map(a => a.finished.catch(() => null))))
        const res = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
        for (const v of res.violations) {
          all.push({ scheme, width: size.width, id: v.id, impact: v.impact ?? '', count: v.nodes.length, example: v.nodes[0]!.target.join(' ') })
          if (v.impact !== 'serious' && v.impact !== 'critical') continue
          for (const n of v.nodes) {
            if (v.id === 'color-contrast' && n.html.startsWith('<span') && n.html.includes(EYEBROW)) continue
            unexpected.push(`${scheme} ${size.width}px ${v.id} ${n.target.join(' ')}`)
          }
        }
      })
    }
  }
  await info.attach('a11y-violations', { body: JSON.stringify(all, null, 2), contentType: 'application/json' })
  info.annotations.push({ type: 'axe', description: JSON.stringify(all) })
  expect(unexpected).toEqual([])
})
