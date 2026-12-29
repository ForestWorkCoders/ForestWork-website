// Minecraft UHC tournament page (/games/minecraftuhc/tournaments/:id). Read-only, desktop and phone projects.
// Date: 2026-12-29, extended 2026-12-30 (UHC-14, UHC-15, malformed ids). Dev URL: BASE_URL (local production build on http://127.0.0.1:3217).
// Scenarios:
//   UHC-01 header facts (missing ones left out, month-only date as yyyy-mm), initials for a missing logo, breadcrumb and Rules hrefs,
//          logo credit shown when stored and left out when not
//   UHC-02 tabs without data are hidden, default tab, ?tab=
//   UHC-03 teams by colour with captain / spy badges
//   UHC-04 solo round: one open card
//   UHC-05 one round switch for Teams and Result
//   UHC-06 result ranks, disqualified, no-winner line
//   UHC-07 awards table ordered by name, VODs
//   UHC-08 mode poll: share of all votes, chosen option marked by an icon
//   UHC-09 content_md is sanitised
//   UHC-10 an unknown address, the old code of a tournament included, shows the error state; malformed ids are 404 in the API
//   UHC-11 375px: no sideways scroll, no text under 12px, light and dark
//   UHC-12 axe on every state, light and dark
//   UHC-13 a long logo credit wraps inside its cell at 1280px and 375px; no line without a credit; no console errors
//   UHC-14 a member goes by nickname and has a profile_id; a Discord ID without a member is in neither the API nor the HTML;
//          no merged award keys (diamond, mvp, pvm). The pages do not link to profiles yet
//   UHC-15 the logo is asked for as logo/<code>.webp, on the tournament page and the list
// Preconditions: local stack seeded by supabase/seed/90_uhc.sql (invented rows, codes test-*). Skipped anywhere else
// (preview, production, a stack without the seed). Nothing is written.
// The rules page and the series page do not exist yet: only their addresses are checked.
// Run: BASE_URL=http://127.0.0.1:3217 npx playwright test e2e/minecraftuhc-tournament.spec.ts
import AxeBuilder from '@axe-core/playwright'
import { writeFileSync } from 'node:fs'
import type { Page } from '@playwright/test'
import { test, expect } from './fixtures'
import { get, html, hydrated, isLocal, noHScroll, UHC_SEED, uhcSeedPath, watchErrors } from './helpers'

const BASE = '/games/minecraftuhc/tournaments'
const INFO = '賽事資訊 · Information'
const TEAMS = '參賽隊伍 · Teams'
const RESULT = '賽事結果 · Result'
const STATS = '玩家數據 · Player Stats'
const VODS = '比賽影片 · VODs'
const SOLO = '參賽選手 · Players'
const NO_WINNER = '本屆沒有勝者紀錄 · No winner recorded'

test.beforeEach(async ({ request }) => {
  test.skip(!isLocal(), 'invented UHC seed rows exist only on the local stack')
  const res = await get(request, `/api/uhc/tournaments/${UHC_SEED['test-muhc-1']}`)
  test.skip(res.status() === 404, 'supabase/seed/90_uhc.sql is not loaded')
})

async function open(page: Page, path: string) {
  await page.goto(`${BASE}/${uhcSeedPath(path)}`)
  await hydrated(page)
  await expect(page.getByRole('main').getByRole('heading', { level: 1 })).toBeVisible()
}
const panel = (page: Page) => page.getByRole('tabpanel')
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const text = (page: Page, t: string) => page.getByText(t, { exact: true })
const rows = (page: Page) => panel(page).getByRole('row')

test('UHC-01 header facts, initials and links', async ({ page }) => {
  await test.step('a tournament without a date has no Duration fact', async () => {
    await open(page, 'test-muhc-1')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('MUHC Seed Cup 1 · Meadow Test')
    for (const v of ['已結束 · Ended', '鷹の紫科技 · 特殊UHC', '1.12.2', '6(+?)', 'Teams of 2']) await expect(text(page, v).first()).toBeVisible()
    await expect(text(page, '時程 · Duration')).toHaveCount(0)
  })
  await test.step('a stored logo credit shows', async () => {
    await expect(text(page, '標誌設計 · Logo')).toBeVisible()
    await expect(text(page, 'Invented Artist Mossfernwillowbrackenthistlecloverleaf')).toBeVisible()
  })
  await test.step('a missing logo shows initials', async () => {
    await expect(text(page, 'ME')).toBeVisible()
    await expect(page.getByRole('img', { name: 'MUHC Seed Cup 1 · Meadow Test' })).toHaveCount(0)
  })
  await test.step('breadcrumb and Rules point at the series and rules pages', async () => {
    const crumbs = page.getByRole('navigation', { name: 'breadcrumb' })
    await expect(crumbs.getByRole('link', { name: 'Minecraft UHC' })).toHaveAttribute('href', '/games/minecraftuhc')
    await expect(page.getByRole('link', { name: 'Rules · 賽規' })).toHaveAttribute('href', '/games/minecraftuhc/rules')
  })
  await test.step('a month-only date reads yyyy-mm', async () => {
    await open(page, 'test-linjian-1')
    await expect(text(page, '2002-03')).toBeVisible()
    await expect(page.getByText('2002-03-01')).toHaveCount(0)
  })
  await test.step('a tournament with only a story shows status and organiser', async () => {
    await open(page, 'test-linjian-2')
    await expect(text(page, '狀態 · Status')).toBeVisible()
    await expect(text(page, '主辦方 · Organizer')).toBeVisible()
    for (const l of ['時程 · Duration', '遊戲版本 · Version', '玩家人數 · Players', '隊伍形式 · Format', '標誌設計 · Logo']) await expect(text(page, l)).toHaveCount(0)
  })
})

test('UHC-02 tabs follow the data, default tab and ?tab=', async ({ page }) => {
  const tabs = page.getByRole('tab')
  const selected = page.getByRole('tab', { selected: true })
  await test.step('all data: five tabs, a finished event opens on Result', async () => {
    await open(page, 'test-muhc-1')
    await expect(tabs).toHaveText([INFO, TEAMS, RESULT, STATS, VODS])
    await expect(selected).toHaveText(RESULT)
  })
  await test.step('clicking a tab writes ?tab=', async () => {
    await page.getByRole('tab', { name: STATS }).click()
    await expect(page).toHaveURL(/\?tab=stats$/)
    await expect(selected).toHaveText(STATS)
  })
  await test.step('?tab= opens that tab', async () => {
    await open(page, 'test-muhc-1?tab=vods')
    await expect(selected).toHaveText(VODS)
  })
  await test.step('an unknown or hidden ?tab= falls back to Result', async () => {
    await open(page, 'test-muhc-1?tab=bogus')
    await expect(selected).toHaveText(RESULT)
    await open(page, 'test-muhc-3?tab=stats')
    await expect(selected).toHaveText(RESULT)
    await expect(tabs).toHaveText([INFO, TEAMS, RESULT])
  })
  await test.step('story only: no tab bar, the story shows', async () => {
    await open(page, 'test-linjian-2')
    await expect(page.getByRole('tablist')).toHaveCount(0)
    await expect(text(page, 'A story with no teams.')).toBeVisible()
  })
})

test('UHC-03 teams by colour with captain and spy badges', async ({ page }) => {
  await open(page, 'test-muhc-1?tab=teams')
  const teams: [string, string][] = [['红队 · Red', 'rgb(239, 68, 68)'], ['蓝队 · Blue', 'rgb(59, 130, 246)'], ['绿队 · Green', 'rgb(34, 197, 94)']]
  await test.step('one closed card per team in its colour', async () => {
    for (const [name, colour] of teams) {
      await expect(button(page, name)).toHaveAttribute('aria-expanded', 'false')
      await expect(button(page, name)).toHaveCSS('border-left-color', colour)
    }
  })
  await test.step('the red card shows its captain and the name played under', async () => {
    await button(page, '红队 · Red').click()
    await expect(button(page, '红队 · Red')).toHaveAttribute('aria-expanded', 'true')
    for (const t of ['captain', 'OldAcorn']) await expect(text(page, t)).toBeVisible()
    for (const n of ['Acorn', 'Birch']) await expect(page.getByRole('img', { name: n })).toBeVisible()
    await expect(text(page, 'spy')).toBeHidden()
  })
  await test.step('the blue card shows its spy', async () => {
    await button(page, '蓝队 · Blue').click()
    await expect(text(page, 'spy')).toBeVisible()
    // Daisy is linked to a seed member, so she goes by the member's nickname
    for (const n of ['Cedar', 'MossKnight']) await expect(page.getByRole('img', { name: n })).toBeVisible()
  })
})

test('UHC-04 a solo round is one open card', async ({ page }) => {
  await open(page, 'test-linjian-1?tab=teams')
  await test.step('one open card lists every player', async () => {
    await expect(panel(page).getByRole('button')).toHaveCount(1)
    await expect(button(page, SOLO)).toHaveAttribute('aria-expanded', 'true')
    for (const n of ['Acorn', 'Birch', 'Cedar']) await expect(text(page, n)).toBeVisible()
  })
  await test.step('it closes on click', async () => {
    await button(page, SOLO).click()
    await expect(button(page, SOLO)).toHaveAttribute('aria-expanded', 'false')
    await expect(text(page, 'Acorn')).toBeHidden()
  })
  await test.step('the result lists players', async () => {
    await page.getByRole('tab', { name: RESULT }).click()
    await expect(panel(page).getByRole('columnheader', { name: 'PLAYER' })).toBeVisible()
    await expect(rows(page)).toHaveText([/RANK\s*PLAYER/, /#1\s*Acorn/, /#2\s*Birch/, /#3\s*Cedar/])
  })
})

test('UHC-05 the round switch is shared by Teams and Result', async ({ page }) => {
  await open(page, 'test-muhc-2?tab=teams')
  await test.step('round one first', async () => {
    await expect(button(page, '第一回合')).toHaveAttribute('aria-pressed', 'true')
    await expect(text(page, 'Acorn')).toBeVisible()
  })
  await test.step('pick round two on Teams', async () => {
    await button(page, '第二回合').click()
    await expect(text(page, 'Birch')).toBeVisible()
    await expect(text(page, 'Acorn')).toHaveCount(0)
  })
  await test.step('Result keeps round two', async () => {
    await page.getByRole('tab', { name: RESULT }).click()
    await expect(button(page, '第二回合')).toHaveAttribute('aria-pressed', 'true')
    // A solo round lists the player, not the team colour
    await expect(rows(page)).toHaveText([/RANK\s*PLAYER/, /#1\s*Birch/])
  })
  await test.step('pick round three on Result, Teams follows', async () => {
    await button(page, '第三回合').click()
    await expect(rows(page).nth(1)).toHaveText(/#1\s*Cedar/)
    await page.getByRole('tab', { name: TEAMS }).click()
    await expect(button(page, '第三回合')).toHaveAttribute('aria-pressed', 'true')
    await expect(text(page, 'Cedar')).toBeVisible()
  })
})

test('UHC-06 result ranks, disqualified and no-winner line', async ({ page }) => {
  await test.step('rank, no rank and disqualified', async () => {
    await open(page, 'test-muhc-1?tab=result')
    await expect(rows(page)).toHaveText([/RANK\s*TEAM/, /#1\s*红队/, /-\s*蓝队/, /取消資格 · DQ\s*绿队/])
    await expect(text(page, NO_WINNER)).toHaveCount(0)
  })
  await test.step('named teams go by name', async () => {
    await open(page, 'test-xingta-1?tab=result')
    await expect(rows(page)).toHaveText([/RANK\s*TEAM/, /#1\s*Seed Owls/, /#2\s*Seed Otters/, /DQ\s*Seed Moles/])
  })
  await test.step('no placement at all: the no-winner line', async () => {
    await open(page, 'test-muhc-3?tab=result')
    await expect(text(page, NO_WINNER)).toBeVisible()
    await expect(rows(page)).toHaveText([/RANK\s*PLAYER/, /-\s*Acorn/, /-\s*Birch/])
  })
})

test('UHC-07 awards ordered by name, and VODs', async ({ page }) => {
  await test.step('awards: one row per player, ordered by name', async () => {
    await open(page, 'test-muhc-1?tab=stats')
    await expect(rows(page)).toHaveText([/PLAYER\s*AWARDS/, /Acorn\s*第一滴血\s*Invented reason/, /Cedar\s*矿工\s*12/])
  })
  await test.step('the merged and new award labels', async () => {
    await open(page, 'test-linjian-1?tab=stats')
    for (const l of ['PvP战神', '殺怪王', '金蘋果消耗王', '弓箭神射手', '坦克']) await expect(panel(page).getByText(l, { exact: true })).toBeVisible()
    await open(page, 'test-muhc-1?tab=stats')
  })
  await test.step('VODs: a titled video', async () => {
    await page.getByRole('tab', { name: VODS }).click()
    await expect(panel(page).getByRole('link', { name: 'Seed stream' })).toHaveAttribute('href', 'https://example.com/seed-video')
  })
  await test.step('VODs: a video without a title gets a default one', async () => {
    await open(page, 'test-xingta-1?tab=vods')
    await expect(panel(page).getByRole('link', { name: /比賽影片/ })).toHaveAttribute('href', 'https://youtu.be/AAAAAAAAAAA')
  })
})

test('UHC-08 mode poll', async ({ page }) => {
  await open(page, 'test-muhc-2?tab=info')
  const options = panel(page).getByRole('listitem')
  await test.step('each option shows its share of all votes', async () => {
    await expect(options).toHaveText([/Meadow rule[\s\S]*75%\s*3 票/, /Rain rule[\s\S]*25%\s*1 票/])
    await expect(panel(page).getByText('4 票 · 投票已結束 Poll closed · 2001-01-27')).toBeVisible()
  })
  await test.step('the chosen option has a named icon, the other has none', async () => {
    await expect(options.nth(0).getByRole('img', { name: '入選 · Chosen' })).toBeVisible()
    await expect(options.nth(1).getByRole('img')).toHaveCount(0)
  })
})

test('UHC-09 content_md is sanitised', async ({ page }) => {
  await open(page, 'test-xingta-1?tab=info')
  await test.step('the Markdown renders', async () => {
    await expect(panel(page).getByRole('heading', { name: 'Invented schedule' })).toBeVisible()
    await expect(panel(page).getByRole('row', { name: '40 Invented border' })).toBeVisible()
  })
  await test.step('script and onerror are gone and never ran', async () => {
    const img = panel(page).getByRole('img', { name: 'Invented picture' })
    // Wait for the broken picture to have failed: that is when an onerror would have fired
    await expect.poll(() => img.evaluate(e => (e as HTMLImageElement).complete)).toBe(true)
    await expect(img).not.toHaveAttribute('onerror')
    await expect(panel(page).locator('script')).toHaveCount(0)
    expect(await page.evaluate(() => '__uhcSeedXss' in window)).toBe(false)
  })
})

test('UHC-10 unknown id shows the error state', async ({ page }) => {
  await page.goto(`${BASE}/test-nope`)
  await hydrated(page)
  await expect(page.getByRole('alert')).toContainText('無法載入賽事資料 · Couldn\'t load this tournament')
  await expect(page.getByRole('button', { name: '重新載入 · Retry' })).toBeVisible()
  await test.step('a code is not an address', async () => {
    await page.goto(`${BASE}/test-muhc-1`)
    await expect(page.getByRole('alert')).toBeVisible()
    expect((await page.request.get('/api/uhc/tournaments/test-muhc-1')).status()).toBe(404)
  })
  await test.step('malformed and unknown ids are 404', async () => {
    const uuid = UHC_SEED['test-muhc-1']!
    for (const id of ['123', uuid.slice(0, -1), `${uuid}0`, uuid.replaceAll('-', ''), `${uuid.slice(0, -1)}g`, '00000000-0000-4000-9000-999999999999']) {
      expect((await page.request.get(`/api/uhc/tournaments/${id}`)).status(), id).toBe(404)
    }
  })
})

// Every state worth a layout check and an axe scan
const STATES: { path: string, ready: (page: Page) => Promise<void> }[] = [
  { path: 'test-muhc-1?tab=info', ready: p => expect(text(p, 'An invented story.')).toBeVisible() },
  { path: 'test-muhc-1?tab=teams', ready: async (p) => {
    for (const n of ['红队 · Red', '蓝队 · Blue']) await button(p, n).click()
    await expect(text(p, 'spy')).toBeVisible()
  } },
  { path: 'test-muhc-1?tab=result', ready: p => expect(rows(p)).toHaveCount(4) },
  { path: 'test-muhc-1?tab=stats', ready: p => expect(rows(p)).toHaveCount(3) },
  { path: 'test-muhc-1?tab=vods', ready: p => expect(panel(p).getByRole('link', { name: 'Seed stream' })).toBeVisible() },
  { path: 'test-muhc-2?tab=info', ready: p => expect(text(p, 'Invented vote')).toBeVisible() },
  { path: 'test-muhc-2?tab=teams', ready: p => expect(button(p, '第一回合')).toBeVisible() },
  { path: 'test-muhc-3', ready: p => expect(text(p, NO_WINNER)).toBeVisible() },
  { path: 'test-xingta-1?tab=info', ready: p => expect(panel(p).getByRole('heading', { name: 'Invented schedule' })).toBeVisible() },
  { path: 'test-linjian-2', ready: p => expect(text(p, 'A story with no teams.')).toBeVisible() }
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
  test(`UHC-11 375px: no sideways scroll, no text under 12px (${scheme})`, async ({ page }) => {
    test.slow()
    await page.emulateMedia({ colorScheme: scheme })
    await page.setViewportSize({ width: 375, height: 812 })
    for (const s of STATES) {
      await test.step(`check ${s.path}`, async () => {
        await open(page, s.path)
        await s.ready(page)
        await expect(page.locator('html')).toHaveClass(new RegExp(scheme))
        await settled(page)
        await noHScroll(page)
        expect(await smallText(page), s.path).toEqual([])
      })
    }
  })
}

test('UHC-12 axe: no serious or critical violations in any state, light and dark', async ({ page }, info) => {
  test.slow()
  const all: { scheme: string, state: string, id: string, impact: string, count: number, example: string }[] = []
  const scan = async (scheme: string, state: string) => {
    await settled(page)
    const res = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice']).analyze()
    for (const v of res.violations) all.push({ scheme, state, id: v.id, impact: v.impact ?? '', count: v.nodes.length, example: v.nodes[0]!.target.join(' ') })
  }
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme })
    for (const s of STATES) {
      await test.step(`scan ${s.path} (${scheme})`, async () => {
        await open(page, s.path)
        await s.ready(page)
        await scan(scheme, s.path)
      })
    }
    await test.step(`scan the error state (${scheme})`, async () => {
      await page.goto(`${BASE}/test-nope`)
      await expect(page.getByRole('alert')).toBeVisible()
      await scan(scheme, 'test-nope')
    })
  }
  const json = JSON.stringify(all, null, 2)
  await info.attach('a11y-violations', { body: json, contentType: 'application/json' })
  if (info.project.name === 'desktop') writeFileSync('e2e/a11y-violations.json', json)
  expect(all.filter(v => v.impact === 'serious' || v.impact === 'critical')).toEqual([])
})

test('UHC-13 a long logo credit wraps inside its cell, none without one', async ({ page }) => {
  const errors = watchErrors(page)
  const credit = text(page, 'Invented Artist Mossfernwillowbrackenthistlecloverleaf')
  for (const width of [1280, 375]) {
    await test.step(`the long credit stays in its column at ${width}px`, async () => {
      await page.setViewportSize({ width, height: 812 })
      await open(page, 'test-muhc-1')
      await expect(credit).toBeVisible()
      await settled(page)
      await noHScroll(page)
      // The header card hides overflow, so no sideways scroll alone would not catch a clipped name
      expect(await credit.evaluate(e => e.scrollWidth - e.clientWidth), 'text wider than its cell').toBeLessThanOrEqual(0)
      const box = (await credit.boundingBox())!
      const neighbour = (await text(page, 'Teams of 2').boundingBox())!
      expect(box.x, 'overlaps the Format fact').toBeGreaterThanOrEqual(neighbour.x + neighbour.width)
      expect(box.x + box.width, 'runs off the screen').toBeLessThanOrEqual(width)
    })
  }
  await test.step('a tournament without a credit has no Logo fact', async () => {
    await open(page, 'test-muhc-3')
    await expect(text(page, '隊伍形式 · Format')).toBeVisible()
    await expect(text(page, '標誌設計 · Logo')).toHaveCount(0)
  })
  expect(errors).toEqual([])
})

test('UHC-14 members, Discord IDs without a member, and award keys', async ({ request }) => {
  // supabase/seed: Daisy is linked to the member MossKnight; Fern's Discord ID has no member
  const MEMBER = '900000000000000002'
  const NOT_A_MEMBER = '900000000000000099'
  const uuid = UHC_SEED['test-muhc-1']!
  const body = await (await get(request, `/api/uhc/tournaments/${uuid}`)).text()
  const players: { name: string, profile_id: string | null }[] = (JSON.parse(body) as { teams: { players: { name: string, profile_id: string | null }[] }[] }).teams.flatMap(t => t.players)
  await test.step('the member goes by nickname and carries a profile_id', async () => {
    expect(players.find(p => p.name === 'MossKnight')?.profile_id).toBe(MEMBER)
  })
  await test.step('the non-member has a plain name and no profile_id', async () => {
    expect(players.find(p => p.name === 'Fern')).toMatchObject({ profile_id: null })
  })
  await test.step('the non-member Discord ID is in neither the API nor the page HTML', async () => {
    expect(body).not.toContain(NOT_A_MEMBER)
    const page = await html(request, `${BASE}/${uuid}`)
    expect(page).toContain('Fern')
    expect(page).not.toContain(NOT_A_MEMBER)
  })
  await test.step('no seed tournament gives a merged award key', async () => {
    for (const id of Object.values(UHC_SEED)) {
      const { awards } = await (await get(request, `/api/uhc/tournaments/${id}`)).json() as { awards: { award: string }[] }
      expect(awards.filter(a => ['diamond', 'mvp', 'pvm'].includes(a.award)), id).toEqual([])
    }
  })
})

test('UHC-15 the logo file is named by the tournament code', async ({ page }) => {
  const logo = (code: string) => page.waitForRequest(r => r.url().endsWith(`/storage/v1/object/public/minecraft-uhc/logo/${code}.webp`))
  await test.step('on the tournament page', async () => {
    const asked = logo('test-muhc-1')
    await open(page, 'test-muhc-1')
    await asked
  })
  await test.step('on the list', async () => {
    const asked = logo('test-muhc-3')
    await page.goto('/games/minecraftuhc')
    await hydrated(page)
    await page.getByRole('textbox', { name: 'Search Past Tournaments...' }).fill('Seed Cup 3')
    await asked
  })
})
