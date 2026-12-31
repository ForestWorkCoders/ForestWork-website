// Minecraft UHC tournament list (/games/minecraftuhc). Read-only, desktop and phone projects.
// Date: 2026-12-29. Dev URL: BASE_URL (local production build on http://127.0.0.1:3217).
// Scenarios:
//   UHC-L01 three tabs, Past selected and listing every tournament: 林間UHC, 星塔盃, MUHC, newest season first
//   UHC-L02 row facts (N 人, version, date, month-only date as yyyy-mm), missing values left out, initials for a missing logo
//   UHC-L03 search by tournament name, player display name, played-as name and member name (any case), no-match message
//   UHC-L04 seven rows a page; a new search goes back to page 1
//   UHC-L05 DETAILS opens the tournament page, its breadcrumb comes back; sidebar links
//   UHC-L06 375px: no sideways scroll, no text under 12px, light and dark
//   UHC-L07 axe on every state, light and dark
//   UHC-L08 the sidebar logo and the background are the files in the repo, with no console errors or failed requests for them
// Known, pre-existing (A11Y-F2 in a11y-axe.spec.ts): in light mode the small text under the three tab labels is below
// 4.5:1. It is the shared TournamentList, the same on /games/plazmaburst and /games/mahjongsoul. Only those nodes are
// let through; they are still listed in the attached violations and in the test's annotations.
// Preconditions: local stack seeded by supabase/seed/90_uhc.sql (invented rows, codes test-*). Skipped anywhere else
// (preview, production, a stack without the seed). Nothing is written. The stack may also hold real tournaments: rows
// are only asserted after a search that matches invented ones, or by their seed ids.
// The rules page does not exist yet: only its address is checked.
// Run: BASE_URL=http://127.0.0.1:3217 npx playwright test e2e/minecraftuhc-list.spec.ts
import AxeBuilder from '@axe-core/playwright'
import { writeFileSync } from 'node:fs'
import type { Page } from '@playwright/test'
import { test, expect, runFile } from './fixtures'
import { get, hydrated, isLocal, noHScroll, UHC_SEED, watchErrors } from './helpers'

const LIST = '/games/minecraftuhc'
const NO_MATCH = '找不到符合條件的歷史賽事'
const PAGE_SIZE = 7
// Newest season first inside each series, series in the order 林間UHC, 星塔盃, MUHC
const SEED_IDS = ['test-linjian-2', 'test-linjian-1', 'test-xingta-1', ...[6, 5, 4, 3, 2, 1].map(n => `test-muhc-${n}`)].map(c => UHC_SEED[c]!)
// What "Seed" finds: every invented title but the 星塔盃 one, which the list names by its series only
const SEED_NAMES = [
  '林間UHC Seed Woods 2', '林間UHC Seed Woods 1',
  ...[6, 5, 4, 3, 2].map(n => `MUHC Seed Cup ${n}`), 'MUHC Seed Cup 1 · Meadow Test'
]

test.beforeEach(async ({ request }) => {
  test.skip(!isLocal(), 'invented UHC seed rows exist only on the local stack')
  const res = await get(request, `/api/uhc/tournaments/${UHC_SEED['test-muhc-4']}`)
  test.skip(res.status() === 404, 'supabase/seed/90_uhc.sql is not loaded')
})

const main = (page: Page) => page.getByRole('main')
const panel = (page: Page) => page.getByRole('tabpanel')
const search = (page: Page) => panel(page).getByRole('textbox', { name: 'Search Past Tournaments...' })
const details = (page: Page) => panel(page).getByRole('link', { name: / DETAILS$/ })
const titles = (page: Page) => panel(page).getByRole('heading', { level: 3 })
const pageButton = (page: Page, n: number) => panel(page).getByRole('button', { name: `Page ${n}`, exact: true })
/** The card of one tournament: the innermost box holding both its title and its DETAILS link */
const row = (page: Page, name: string) => panel(page).locator('div')
  .filter({ has: page.getByRole('heading', { name, exact: true }) })
  .filter({ has: page.getByRole('link', { name: `${name} DETAILS`, exact: true }) })
  .last()

async function open(page: Page) {
  await page.goto(LIST)
  await hydrated(page)
  await expect(search(page)).toBeVisible()
}

test('UHC-L01 tabs, and every tournament in Past in series order', async ({ page, request }) => {
  const listed: { id: string }[] = (await (await get(request, '/api/uhc/tournaments')).json()).tournaments
  await test.step('three tabs, Past selected', async () => {
    await open(page)
    await expect(page.getByRole('tab')).toHaveText([/進行中的比賽/, /已結束的比賽/, /即將開始的比賽/])
    await expect(page.getByRole('tab', { selected: true })).toHaveText(/已結束的比賽/)
  })
  await test.step('all pages together hold every tournament once, the invented ones in order', async () => {
    const hrefs: string[] = []
    const pages = Math.ceil(listed.length / PAGE_SIZE)
    for (let n = 1; n <= pages; n++) {
      if (n > 1) await pageButton(page, n).click()
      await expect(details(page)).toHaveCount(Math.min(PAGE_SIZE, listed.length - (n - 1) * PAGE_SIZE))
      // The count can match the page before: wait for a link not seen yet
      await expect.poll(async () => hrefs.includes((await details(page).first().getAttribute('href'))!)).toBe(false)
      hrefs.push(...await details(page).evaluateAll(as => as.map(a => a.getAttribute('href')!)))
    }
    const ids = hrefs.map(h => h.split('/').pop()!)
    expect([...ids].sort()).toEqual(listed.map(t => t.id).sort())
    expect(ids.filter(id => SEED_IDS.includes(id))).toEqual(SEED_IDS)
  })
})

test('UHC-L02 row facts, missing values and initials', async ({ page }) => {
  await open(page)
  await search(page).fill('Seed')
  const rows: [string, RegExp][] = [
    // Every value, the date month only
    ['林間UHC Seed Woods 1', /^SE\s*林間UHC Seed Woods 1\s*3 人\s*1\.17\.1\s*2002-03\s*DETAILS$/],
    ['MUHC Seed Cup 4', /^SE\s*MUHC Seed Cup 4\s*2 人\s*1\.16\.5\s*2005-06-07\s*DETAILS$/],
    // Missing values leave nothing behind
    ['MUHC Seed Cup 6', /^SE\s*MUHC Seed Cup 6\s*1\.20\.1\s*DETAILS$/],
    ['MUHC Seed Cup 5', /^SE\s*MUHC Seed Cup 5\s*2006-07-08\s*DETAILS$/],
    ['林間UHC Seed Woods 2', /^SE\s*林間UHC Seed Woods 2\s*DETAILS$/]
  ]
  await test.step('each row shows what it has and nothing else, with initials for the missing logo', async () => {
    for (const [name, expected] of rows) {
      await expect(row(page, name), name).toHaveText(expected)
      await expect(row(page, name).getByRole('img'), name).toHaveCount(0)
    }
  })
  await test.step('the initials come from the theme when there is one', async () => {
    await search(page).fill('meadow test')
    await expect(row(page, 'MUHC Seed Cup 1 · Meadow Test')).toHaveText(/^ME\s*MUHC Seed Cup 1 · Meadow Test\s*6\(\+\?\) 人\s*1\.12\.2\s*DETAILS$/)
  })
})

test('UHC-L03 search by name and by player', async ({ page }) => {
  await open(page)
  await test.step('tournament name, any case', async () => {
    await search(page).fill('sEEd wOOds')
    await expect(titles(page)).toHaveText(['林間UHC Seed Woods 2', '林間UHC Seed Woods 1'])
  })
  await test.step('player display name', async () => {
    await search(page).fill('TEST-gorse')
    await expect(titles(page)).toHaveText(['MUHC Seed Cup 4'])
  })
  await test.step('the name played under', async () => {
    await search(page).fill('test-HEATH')
    await expect(titles(page)).toHaveText(['MUHC Seed Cup 4'])
  })
  // supabase/seed: Daisy is linked to the member MossKnight, who sits in test-muhc-1 and test-xingta-1
  await test.step('the member name the tournament page shows', async () => {
    await search(page).fill('mossKNIGHT')
    await expect(details(page)).toHaveCount(2)
    await expect(row(page, 'MUHC Seed Cup 1 · Meadow Test')).toBeVisible()
  })
  await test.step('no match shows the message and no rows', async () => {
    await search(page).fill('test-nobody-zzz')
    await expect(panel(page).getByText(NO_MATCH, { exact: true })).toBeVisible()
    await expect(details(page)).toHaveCount(0)
    await expect(panel(page).getByRole('navigation')).toHaveCount(0)
  })
  await test.step('clearing the search brings the list back', async () => {
    await search(page).fill('')
    await expect(details(page)).toHaveCount(PAGE_SIZE)
    await expect(panel(page).getByText(NO_MATCH)).toHaveCount(0)
  })
})

test('UHC-L04 seven rows a page, a new search starts at page 1', async ({ page }) => {
  await open(page)
  await test.step('go to page 2 of the whole list, then search', async () => {
    await expect(details(page)).toHaveCount(PAGE_SIZE)
    await pageButton(page, 2).click()
    await expect(pageButton(page, 2)).toHaveAttribute('aria-current', 'page')
    await search(page).fill('Seed')
    await expect(pageButton(page, 1)).toHaveAttribute('aria-current', 'page')
    await expect(titles(page)).toHaveText(SEED_NAMES.slice(0, PAGE_SIZE))
  })
  await test.step('page 2 holds the rest', async () => {
    await pageButton(page, 2).click()
    await expect(titles(page)).toHaveText(SEED_NAMES.slice(PAGE_SIZE))
  })
  await test.step('a result that fits one page has no page buttons', async () => {
    await search(page).fill('Seed Woods')
    await expect(details(page)).toHaveCount(2)
    await expect(panel(page).getByRole('navigation')).toHaveCount(0)
  })
})

test('UHC-L05 DETAILS, breadcrumb back, sidebar links', async ({ page }) => {
  await open(page)
  await test.step('sidebar links: partner records and rules', async () => {
    await expect(main(page).getByRole('link', { name: '半島UHC 戰報 · Partner records' })).toHaveAttribute('href', 'https://eaglepb2.gitbook.io/uhc_report/')
    await expect(main(page).getByRole('link', { name: '賽規 · Rules' })).toHaveAttribute('href', '/games/minecraftuhc/rules')
  })
  await test.step('DETAILS opens the tournament page', async () => {
    await search(page).fill('Seed Cup 3')
    await panel(page).getByRole('link', { name: 'MUHC Seed Cup 3 DETAILS', exact: true }).click()
    await expect(page).toHaveURL(new RegExp(`${LIST}/tournaments/${UHC_SEED['test-muhc-3']}$`))
    await expect(main(page).getByRole('heading', { level: 1 })).toHaveText('MUHC Seed Cup 3')
  })
  await test.step('its breadcrumb comes back to the list', async () => {
    await page.getByRole('navigation', { name: 'breadcrumb' }).getByRole('link', { name: 'Minecraft UHC' }).click()
    await expect(page).toHaveURL(/\/games\/minecraftuhc$/)
    await expect(search(page)).toBeVisible()
  })
})

test('UHC-L08 sidebar logo and background from the repo', async ({ page, request }) => {
  const errors = watchErrors(page)
  const failed: string[] = []
  page.on('requestfailed', r => r.url().includes('/images/minecraftuhc/') && failed.push(r.url()))
  page.on('response', r => r.url().includes('/images/minecraftuhc/') && r.status() >= 400 && failed.push(`${r.status()} ${r.url()}`))
  await open(page)
  await test.step('the sidebar logo loads', async () => {
    const logo = main(page).getByRole('img', { name: '超極限生存競賽 · Minecraft UHC' })
    await expect(logo).toHaveAttribute('src', '/images/minecraftuhc/logo.webp')
    await expect.poll(() => logo.evaluate(e => (e as HTMLImageElement).naturalWidth)).toBe(512)
  })
  await test.step('the background is served', async () => {
    await expect(page.locator('[class*="minecraftuhc/bg.webp"]')).toHaveCSS('background-image', /\/images\/minecraftuhc\/bg\.webp/)
    expect((await get(request, '/images/minecraftuhc/bg.webp')).headers()['content-type']).toBe('image/webp')
  })
  await test.step('no console errors, no failed request for either file', async () => {
    expect(errors).toEqual([])
    expect(failed).toEqual([])
  })
})

// Every state worth a layout check and an axe scan. Each one shows invented rows only, or none
const STATES: { name: string, go: (page: Page) => Promise<void> }[] = [
  { name: 'search page 1', go: async (p) => {
    await search(p).fill('Seed')
    await expect(details(p)).toHaveCount(PAGE_SIZE)
  } },
  { name: 'search page 2', go: async (p) => {
    await search(p).fill('Seed')
    await pageButton(p, 2).click()
    await expect(details(p)).toHaveCount(1)
  } },
  { name: 'no match', go: async (p) => {
    await search(p).fill('test-nobody-zzz')
    await expect(panel(p).getByText(NO_MATCH)).toBeVisible()
  } },
  { name: 'ongoing, empty', go: async (p) => {
    await p.getByRole('tab', { name: /進行中的比賽/ }).click()
    await expect(panel(p).getByText('目前沒有進行中的賽事')).toBeVisible()
  } },
  { name: 'upcoming, empty', go: async (p) => {
    await p.getByRole('tab', { name: /即將開始的比賽/ }).click()
    await expect(panel(p).getByText('目前沒有即將開始的賽事')).toBeVisible()
  } }
]

/** Lets the finite fade-ins and colour transitions end, so sizes and contrast are the resting ones */
const settled = (page: Page) => page.evaluate(() => Promise.all(document.getAnimations()
  .filter(a => a.effect?.getTiming().iterations !== Infinity)
  .map(a => a.finished.catch(() => null))))

const smallText = (page: Page) => page.evaluate(() =>
  [...document.querySelectorAll('main *')]
    .filter(e => e.children.length === 0 && e.textContent?.trim() && (e as HTMLElement).offsetParent && parseFloat(getComputedStyle(e).fontSize) < 12)
    .map(e => `${e.tagName}:${e.textContent!.trim().slice(0, 20)}`))

for (const scheme of ['light', 'dark'] as const) {
  test(`UHC-L06 375px: no sideways scroll, no text under 12px (${scheme})`, async ({ page }) => {
    test.slow()
    await page.emulateMedia({ colorScheme: scheme })
    await page.setViewportSize({ width: 375, height: 812 })
    for (const s of STATES) {
      await test.step(`check ${s.name}`, async () => {
        await open(page)
        await s.go(page)
        await expect(page.locator('html')).toHaveClass(new RegExp(scheme))
        await settled(page)
        await noHScroll(page)
        expect(await smallText(page), s.name).toEqual([])
      })
    }
  })
}

test('UHC-L07 axe: no serious or critical violations in any state, light and dark', async ({ page }, info) => {
  test.slow()
  const all: { scheme: string, state: string, id: string, impact: string, count: number, example: string }[] = []
  const unexpected: string[] = []
  let knownNodes = 0
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme })
    for (const s of STATES) {
      await test.step(`scan ${s.name} (${scheme})`, async () => {
        await open(page)
        await s.go(page)
        await settled(page)
        const res = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice']).analyze()
        for (const v of res.violations) {
          all.push({ scheme, state: s.name, id: v.id, impact: v.impact ?? '', count: v.nodes.length, example: v.nodes[0]!.target.join(' ') })
          if (v.impact !== 'serious' && v.impact !== 'critical') continue
          for (const n of v.nodes) {
            const target = n.target.join(' ')
            // axe's own selector: a div inside one of the three tab buttons
            if (scheme === 'light' && v.id === 'color-contrast' && /-trigger-(ongoing|past|upcoming)\b.*opacity-80/.test(target)) knownNodes++
            else unexpected.push(`${scheme} ${s.name} ${v.id} ${target}`)
          }
        }
      })
    }
  }
  const json = JSON.stringify(all, null, 2)
  await info.attach('a11y-violations', { body: json, contentType: 'application/json' })
  if (info.project.name === 'desktop') writeFileSync(runFile('a11y-violations.json'), json)
  if (knownNodes) info.annotations.push({ type: 'known', description: `A11Y-F2, shared tab descriptions, light: color-contrast on ${knownNodes} nodes across the scans` })
  expect(unexpected).toEqual([])
})
