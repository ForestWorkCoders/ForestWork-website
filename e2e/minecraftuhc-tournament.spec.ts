// Minecraft UHC tournament page (/games/minecraftuhc/tournaments/:id). Read-only, desktop and phone projects.
// Date: 2026-12-29, rewritten 2026-12-30 for the rebuilt page. Dev URL: BASE_URL (local production build on http://127.0.0.1:3231).
// Scenarios:
//   UHC-01 header facts (missing ones left out, month-only date as yyyy-mm), initials for a missing logo, breadcrumb and Rules hrefs
//   UHC-02 tabs without data are hidden, default tab, ?tab=
//   UHC-03 teams by colour with captain / spy badges, profile links only with a profile_id
//   UHC-04 solo round: one open full-width card
//   UHC-05 one round switch for Teams and Result
//   UHC-06 final result: ranks, DQ, team colour dot, players under the team, no-winner line
//   UHC-07 final result: number columns only when the round has numbers
//   UHC-08 mode poll
//   UHC-09 content_md is sanitised
//   UHC-21 event timeline: rows, winner row, video links 10 s early, no section without events
//   UHC-22 player stats: award table, shared award rowspan, details column, player's card
//   UHC-10 unknown and malformed addresses are 404 with a not-found page; a failed load has a Retry
//   UHC-11 360px (phone project, inside UHC-12): no sideways scroll, no text under 12px, solo result table does not scroll,
//          light and dark
//   UHC-12 axe on every state, light and dark, 1280px (desktop) and 360px (phone); heading-order, page-has-heading-one
//   UHC-13 a long logo credit wraps inside its cell; no line without a credit
//   UHC-14 a member goes by nickname and has a profile_id; no Discord ID without a member; no merged award keys
//   UHC-15 the logo is asked for as logo/<code>.webp, on the tournament page and the list
//   UHC-16 VODs: four groups, in-page player only after a click, others are cards
//   UHC-17 information: centred title and subtitle, rules, poll, story, section borders, banner
//   UHC-18 no broken images in any tab; fake player UUIDs ask mc-heads.net for nothing
//   UHC-19 keyboard: tabs, round switch, team card, time link, play button
//   UHC-20 Mahjong Soul and PB2 tournament pages: every tab renders
//   UHC-24 event timeline rough times (2026-12-31): one wider time column, "~120 min" on one line, a normal column without
//          a rough time, the play-icon link by keyboard, 360px (phone project), axe on the section in light and dark
//   UHC-25 a lost connection is the last timeline node, with its time, icon and video link, and no winner line
//   UHC-26 map seed on the information tab: exact text, copy button (click and keyboard), none without a seed, a seed
//          alone gives the tab, 360px (phone project), axe on the panel in light and dark
// The seed has no picture files, no YouTube intro/montage and no shared award: those states are made by changing the API
// answer (or serving a 1px picture) in the browser and navigating client side. Third-party image and video hosts are stubbed.
// Preconditions: local stack seeded by supabase/seed/90_uhc.sql (invented rows, codes test-*). Skipped anywhere else
// (preview, production, a stack without the seed). Nothing is written.
// The rules page and the series page do not exist yet: only their addresses are checked.
// Run: BASE_URL=http://127.0.0.1:3231 npx playwright test e2e/minecraftuhc-tournament.spec.ts
import AxeBuilder from '@axe-core/playwright'
import { writeFileSync } from 'node:fs'
import type { Page } from '@playwright/test'
import { test, expect, runFile } from './fixtures'
import { get, html, hydrated, isLocal, noHScroll, tournamentPaths, UHC_SEED, uhcSeedPath, watchErrors } from './helpers'

const BASE = '/games/minecraftuhc/tournaments'
const INFO = '賽事資訊 · Information'
const TEAMS = '參賽隊伍 · Teams'
const RESULT = '賽事結果 · Result'
const STATS = '玩家數據 · Player Stats'
const VODS = '比賽影片 · VODs'
const SOLO = '參賽選手 · Players'
const NO_WINNER = '本屆沒有勝者紀錄 · No winner recorded'
const FINAL = '最終結果 · Final Result'
const TIMELINE = '事件時間軸 · Event Timeline'
const CARD = '玩家賀圖 · Player\'s Card'
const NOT_FOUND = '找不到賽事 · Tournament not found'
const LOAD_FAILED = '無法載入賽事資料 · Couldn\'t load this tournament'
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64')

test.beforeEach(async ({ page, request }) => {
  // No third-party traffic: player heads, video thumbnails and players are stand-ins
  await page.route(/^https:\/\/(mc-heads\.net|i\.ytimg\.com)\//, r => r.fulfill({ contentType: 'image/png', body: PNG }))
  await page.route(/^https:\/\/(www\.)?youtube(-nocookie)?\.com\//, r => r.fulfill({ contentType: 'text/html', body: '<title>stub</title>' }))
  test.skip(!isLocal(), 'invented UHC seed rows exist only on the local stack')
  const res = await get(request, `/api/uhc/tournaments/${UHC_SEED['test-muhc-1']}`)
  test.skip(res.status() === 404, 'supabase/seed/90_uhc.sql is not loaded')
})

async function open(page: Page, path: string) {
  await page.goto(`${BASE}/${uhcSeedPath(path)}`)
  await hydrated(page)
  await expect(page.getByRole('main').getByRole('heading', { level: 1 })).toBeVisible()
  await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1)
}
type Data = {
  videos: { url: string, title: string, kind?: string, embed?: boolean }[]
  awards: { award: string, name: string, amount: number | null, detail: string | null }[]
  events: { round: number, type: string, video_url: string | null, video_s: number | null, clock_s: number | null, clock_approx: boolean }[]
  teams: { players: { player_uuid: string, kills: number | null }[] }[]
  banner: string | null
  rules: { name: string, note: string }[]
  terrain: string | null
  map_size: string | null
  map_seed: string | null
  content_md: string | null
  poll: object | null
}

/** Opens a seed tournament with its API answer changed (or failed): a client-side visit, so the browser does the fetch */
async function openChanged(page: Page, code: string, tab: string, change: ((data: Data) => void) | 500) {
  const id = UHC_SEED[code]!
  await page.route(new RegExp(`/api/uhc/tournaments/${id}$`), async (route) => {
    if (change === 500) return route.fulfill({ status: 500, json: { statusCode: 500 } })
    const response = await route.fetch()
    const data = await response.json() as Data
    change(data)
    await route.fulfill({ response, json: data })
  })
  await page.goto('/games/minecraftuhc')
  await hydrated(page)
  await page.evaluate(to => window.useNuxtApp().$router.push(to), `${BASE}/${id}?tab=${tab}`)
  await expect(page).toHaveURL(new RegExp(id))
  await expect(page.getByRole('main').getByRole('heading', { level: 1 })).toBeVisible()
}

/** Forces lazy pictures to load, then lists none that stayed on the page without pixels */
async function noBrokenImages(page: Page) {
  await page.evaluate(() => document.querySelectorAll('img').forEach(i => i.loading = 'eager'))
  await expect.poll(() => page.evaluate(() => [...document.images]
    // the seed story of test-xingta-1 has a picture that is broken on purpose (the onerror probe of UHC-09)
    .filter(i => (!i.complete || !i.naturalWidth) && !i.src.startsWith('https://example.invalid/')).map(i => i.src))).toEqual([])
}

const sectionTitle = (page: Page, name: string) => panel(page).getByRole('heading', { level: 2, name })
const playerCard = (page: Page) => panel(page).getByRole('img', { name: CARD })
const panel = (page: Page) => page.getByRole('tabpanel')
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const text = (page: Page, t: string) => page.getByText(t, { exact: true })
const rows = (page: Page) => panel(page).getByRole('row')
/** The standings' data rows: the table component also puts an empty separator row in the head */
const ranked = (page: Page) => panel(page).locator('tbody').getByRole('row')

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
    for (const t of ['captain', 'OldAcorn', 'Birch']) await expect(text(page, t)).toBeVisible()
    await expect(panel(page).getByText(/Acorn\s+OldAcorn/)).toBeVisible()
    await expect(text(page, 'spy')).toBeHidden()
  })
  await test.step('the blue card shows its spy; only the member name is a link', async () => {
    await button(page, '蓝队 · Blue').click()
    await expect(text(page, 'spy')).toBeVisible()
    // Daisy is linked to a seed member, so she goes by the member's nickname
    await expect(panel(page).getByRole('link', { name: 'MossKnight' })).toHaveAttribute('href', '/profiles/900000000000000002')
    await expect(text(page, 'Cedar')).toBeVisible()
    await expect(panel(page).getByRole('link')).toHaveCount(1)
  })
})

test('UHC-04 a solo round is one open full-width card', async ({ page }) => {
  await open(page, 'test-linjian-1?tab=teams')
  await test.step('one open card lists every player', async () => {
    await expect(panel(page).getByRole('button')).toHaveCount(1)
    await expect(button(page, SOLO)).toHaveAttribute('aria-expanded', 'true')
    for (const n of ['Acorn', 'Birch', 'Cedar']) await expect(text(page, n)).toBeVisible()
  })
  await test.step('the card takes the whole width of the tab', async () => {
    const card = (await button(page, SOLO).boundingBox())!
    const tab = (await panel(page).boundingBox())!
    // the tab pads 24px a side
    expect(card.width).toBeGreaterThanOrEqual(tab.width - 52)
  })
  await test.step('it closes on click', async () => {
    await button(page, SOLO).click()
    await expect(button(page, SOLO)).toHaveAttribute('aria-expanded', 'false')
    await expect(text(page, 'Acorn')).toBeHidden()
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
    await expect(ranked(page)).toHaveText([/#1\s*Birch/])
  })
  await test.step('pick round three on Result, Teams follows', async () => {
    await button(page, '第三回合').click()
    await expect(ranked(page).first()).toHaveText(/#1\s*Cedar/)
    await page.getByRole('tab', { name: TEAMS }).click()
    await expect(button(page, '第三回合')).toHaveAttribute('aria-pressed', 'true')
    await expect(text(page, 'Cedar')).toBeVisible()
  })
  await test.step('one round: no switch', async () => {
    await open(page, 'test-muhc-1?tab=result')
    await expect(page.getByRole('button', { name: /回合/ })).toHaveCount(0)
  })
})

test('UHC-06 final result: ranks, DQ, team dot and no-winner line', async ({ page }) => {
  await test.step('heading, rank, no rank and disqualified, players under their team', async () => {
    await open(page, 'test-muhc-1?tab=result')
    await expect(sectionTitle(page, FINAL)).toBeVisible()
    await expect(ranked(page)).toHaveText([/#1.*红队 · Red.*Acorn.*Birch/, /-.*蓝队 · Blue.*Cedar.*MossKnight/, /取消資格 · DQ.*绿队 · Green.*Elm.*Fern/])
    await expect(text(page, NO_WINNER)).toHaveCount(0)
  })
  await test.step('each team has a dot in its colour', async () => {
    for (const [i, colour] of ['rgb(239, 68, 68)', 'rgb(59, 130, 246)', 'rgb(34, 197, 94)'].entries()) {
      await expect(ranked(page).nth(i).locator('p span[aria-hidden="true"]')).toHaveCSS('background-color', colour)
    }
  })
  await test.step('named teams go by name', async () => {
    await open(page, 'test-xingta-1?tab=result')
    await expect(ranked(page)).toHaveText([/#1.*Seed Owls/, /#2.*Seed Otters/, /DQ.*Seed Moles/])
  })
  await test.step('no placement at all: the no-winner line', async () => {
    await open(page, 'test-muhc-3?tab=result')
    await expect(text(page, NO_WINNER)).toBeVisible()
    await expect(ranked(page)).toHaveText([/-\s*Acorn/, /-\s*Birch/])
  })
})

test('UHC-07 number columns only when the round has numbers', async ({ page }) => {
  const headers = panel(page).getByRole('columnheader')
  await test.step('survival, kills and total', async () => {
    await open(page, 'test-linjian-1?tab=result')
    await expect(headers).toHaveText(['#', 'PLAYER', '生存 · Survival', '擊殺 · Kills', '總分 · Total'])
    await expect(ranked(page)).toHaveText([/#1\s*Acorn\s*3\s*2\s*5/, /#2\s*Birch\s*2\s*0\s*2/, /#3\s*Cedar\s*1\s*0\s*1/])
  })
  await test.step('no numbers: rank and name only', async () => {
    await open(page, 'test-muhc-1?tab=result')
    await expect(headers).toHaveText(['#', 'TEAM'])
  })
  await test.step('a row without kills has no total', async () => {
    await openChanged(page, 'test-linjian-1', 'result', d => d.teams.at(-1)!.players[0]!.kills = null)
    await expect(ranked(page)).toHaveText([/#1\s*Acorn\s*3\s*2\s*5/, /#2\s*Birch\s*2\s*0\s*2/, /#3\s*Cedar\s*1\s*-\s*-/])
  })
  await test.step('no kills at all: survival only, no total column', async () => {
    await openChanged(page, 'test-linjian-1', 'result', d => d.teams.forEach(t => t.players.forEach(p => p.kills = null)))
    await expect(headers).toHaveText(['#', 'PLAYER', '生存 · Survival'])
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

test('UHC-10 unknown and malformed addresses are 404, a failed load can retry', async ({ page }) => {
  const uuid = UHC_SEED['test-muhc-1']!
  const unknown = ['test-nope', 'test-muhc-1', '123', uuid.slice(0, -1), `${uuid}0`, uuid.replaceAll('-', ''), `${uuid.slice(0, -1)}g`, '00000000-0000-4000-9000-999999999999']
  for (const id of unknown) {
    await test.step(`${id}: document 404, not-found page, no retry`, async () => {
      const response = await page.goto(`${BASE}/${id}`)
      expect(response!.status()).toBe(404)
      await hydrated(page)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText([NOT_FOUND])
      await expect(page.getByRole('button', { name: /Retry/ })).toHaveCount(0)
      await expect(page.getByRole('alert').getByRole('link', { name: '返回 · Back to Minecraft UHC' })).toHaveAttribute('href', '/games/minecraftuhc')
      expect((await page.request.get(`/api/uhc/tournaments/${id}`)).status()).toBe(404)
    })
  }
  await test.step('a server error is not "not found": it keeps Retry', async () => {
    await openChanged(page, 'test-muhc-1', 'result', 500)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText([LOAD_FAILED])
    await expect(page.getByRole('button', { name: '重新載入 · Retry' })).toBeVisible()
  })
})

// Every state worth a layout check and an axe scan
const STATES: { path: string, ready: (page: Page) => Promise<void> }[] = [
  { path: 'test-muhc-1?tab=info', ready: p => expect(text(p, 'An invented story.')).toBeVisible() },
  { path: 'test-muhc-1?tab=teams', ready: async (p) => {
    for (const n of ['红队 · Red', '蓝队 · Blue']) await button(p, n).click()
    await expect(text(p, 'spy')).toBeVisible()
  } },
  { path: 'test-muhc-1?tab=result', ready: p => expect(ranked(p)).toHaveCount(3) },
  { path: 'test-linjian-1?tab=result', ready: p => expect(ranked(p)).toHaveCount(3) },
  { path: 'test-linjian-1?tab=teams', ready: p => expect(button(p, SOLO)).toBeVisible() },
  { path: 'test-linjian-1?tab=stats', ready: p => expect(rows(p)).toHaveCount(6) },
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

/** Boxes of the open tab that scroll sideways */
const scrollers = (page: Page) => panel(page).evaluate(root => [...root.querySelectorAll('*')]
  .filter(e => ['auto', 'scroll'].includes(getComputedStyle(e).overflowX) && e.scrollWidth > e.clientWidth + 1)
  .map(e => `${e.tagName} ${e.scrollWidth}>${e.clientWidth}`))

/** UHC-11, on the phone. The layout checks are soft, so they do not hide the axe result */
async function phoneLayout(page: Page, path: string, scheme: string) {
  await expect(page.locator('html')).toHaveClass(new RegExp(scheme))
  await settled(page)
  await noHScroll(page, true)
  expect.soft(await smallText(page), `${path} (${scheme}): text under 12px`).toEqual([])
  if (path.endsWith('tab=result')) expect.soft(await scrollers(page), `${path} (${scheme}): scrolls sideways`).toEqual([])
}

/** The UHC-12 states that are not a plain visit: the not-found page and the in-page video players */
async function scanExtraStates(page: Page, scheme: string, scan: (state: string) => Promise<void>) {
  await test.step(`scan the not-found page (${scheme})`, async () => {
    await page.goto(`${BASE}/test-nope`)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(NOT_FOUND)
    await scan('test-nope')
  })
  await test.step(`scan the video players (${scheme})`, async () => {
    await openChanged(page, 'test-muhc-1', 'vods', youtube)
    await scan('vods with players')
    await button(page, '播放 · Play: Seed intro').click()
    await expect(panel(page).getByTitle('Seed intro')).toBeVisible()
    await scan('vods playing')
    // only the changed API answer goes: the third-party stubs must stay for the dark-scheme pass
    await page.unroute(new RegExp(`/api/uhc/tournaments/${UHC_SEED['test-muhc-1']}$`))
  })
}

test('UHC-11, UHC-12 phone layout and axe: no serious, critical or page-heading violations in any state, light and dark', async ({ page }, info) => {
  test.slow()
  // desktop scans at 1280px, the phone project at 360px
  if (info.project.name === 'phone') await page.setViewportSize({ width: 360, height: 780 })
  const all: { scheme: string, width: number, state: string, id: string, impact: string, count: number, example: string }[] = []
  const scan = async (scheme: string, state: string) => {
    await settled(page)
    const res = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice']).exclude('iframe').analyze()
    for (const v of res.violations) all.push({ scheme, width: page.viewportSize()!.width, state, id: v.id, impact: v.impact ?? '', count: v.nodes.length, example: v.nodes[0]!.target.join(' ') })
  }
  // the player's frame is YouTube's (stubbed here), so it is left out of the scan; its title is asserted in UHC-16
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme })
    for (const s of STATES) {
      await test.step(`scan ${s.path} (${scheme})`, async () => {
        await open(page, s.path)
        await s.ready(page)
        if (info.project.name === 'phone') await phoneLayout(page, s.path, scheme)
        await scan(scheme, s.path)
      })
    }
    await scanExtraStates(page, scheme, state => scan(scheme, state))
  }
  const json = JSON.stringify(all, null, 2)
  await info.attach('a11y-violations', { body: json, contentType: 'application/json' })
  if (info.project.name === 'desktop') writeFileSync(runFile('a11y-violations.json'), json)
  const bad = all.filter(v => v.impact === 'serious' || v.impact === 'critical' || v.id === 'page-has-heading-one' || v.id === 'heading-order')
  expect(bad).toEqual([])
})

test('UHC-13 a long logo credit wraps inside its cell, none without one', async ({ page, isMobile }) => {
  test.skip(isMobile, 'sets both widths itself, so one project is enough')
  const errors = watchErrors(page)
  const credit = text(page, 'Invented Artist Mossfernwillowbrackenthistlecloverleaf')
  for (const width of [1280, 360]) {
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

test('UHC-14 members, Discord IDs without a member, and award keys', async ({ request, isMobile }) => {
  test.skip(isMobile, 'API and server HTML only: the viewport changes nothing')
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

/** Gives the intro, stream and montage videos of test-muhc-1 an invented YouTube id */
function youtube(data: Data) {
  for (const v of data.videos) {
    if (v.kind === 'archive') continue
    v.url = `https://youtu.be/${v.kind!.padEnd(11, 'A')}`
    v.embed = true
  }
}

test('UHC-21 event timeline', async ({ page }) => {
  const section = page.locator('section').filter({ has: page.getByRole('heading', { name: TIMELINE }) })
  const items = section.getByRole('listitem')
  await test.step('deaths, match events and the winners, in order', async () => {
    await open(page, 'test-muhc-1?tab=result')
    await expect(sectionTitle(page, TIMELINE)).toBeVisible()
    await expect(items).toHaveText([
      /1:40\s*Elm\s*被擊殺 · Killed by\s*Acorn/,
      /3:20\s*Cedar\s*死於岩漿 · Died in lava/,
      /^\s*40:00\s*邊界開始收縮 · The border starts to shrink/,
      /^\s*50:00\s*怪物清除 · Mobs are cleared/,
      /^\s*玩家開始發光，時間暫停 · Players start to glow, time stops\s*$/,
      /^\s*~43 min\s*怪物清除 · Mobs are cleared/,
      /^\s*玩家開始發光，時間暫停 · Players start to glow, time stops\s*$/,
      /3:20\s*Acorn\s*Birch\s*獲勝 · Won/
    ])
  })
  await test.step('only the moments with a video are links, 10 seconds early', async () => {
    await expect(section.getByRole('link', { name: /開啟影片/ })).toHaveCount(3)
    await expect(section.getByRole('link', { name: '~43 min 開啟影片 · Open the video' })).toHaveAttribute('href', 'https://example.com/seed-archive?t=2690s')
    await expect(section.getByRole('link', { name: '開啟影片 · Open the video', exact: true })).toHaveAttribute('href', 'https://example.com/seed-archive?t=2890s')
    await expect(section.getByRole('link', { name: '1:40 開啟影片 · Open the video' })).toHaveAttribute('href', 'https://example.com/seed-archive?t=150s')
  })
  await test.step('a moment in the first 10 seconds starts at 0', async () => {
    await openChanged(page, 'test-muhc-1', 'result', d => d.events[0]!.video_s = 4)
    await expect(section.getByRole('link', { name: '1:40 開啟影片 · Open the video' })).toHaveAttribute('href', 'https://example.com/seed-archive?t=0s')
  })
  await test.step('no events: no section', async () => {
    await page.unrouteAll()
    await open(page, 'test-linjian-1?tab=result')
    await expect(sectionTitle(page, FINAL)).toBeVisible()
    await expect(page.getByRole('heading', { name: TIMELINE })).toHaveCount(0)
  })
})

test('UHC-25 event timeline: a lost connection is the last node, without a winner line', async ({ page }, info) => {
  // the phone project runs at the narrowest width the site supports
  if (info.project.name === 'phone') await page.setViewportSize({ width: 360, height: 780 })
  const errors = watchErrors(page)
  const section = page.locator('section').filter({ has: page.getByRole('heading', { name: TIMELINE }) })
  const last = section.getByRole('listitem').last()
  const link = last.getByRole('link', { name: '~50 min 開啟影片 · Open the video', exact: true })

  await test.step('the last node is the lost connection, with its rough time, icon and video link, and nobody won', async () => {
    await openChanged(page, 'test-muhc-1', 'result', d => d.events.push({
      round: 1, type: 'connection_lost', clock_s: 3000, clock_approx: true, video_url: 'https://example.com/seed-archive', video_s: 3100
    }))
    await expect(last).toHaveText(/^\s*~50 min\s*連線中斷 · Lost connection\s*$/)
    await expect(section.getByText('獲勝 · Won')).toHaveCount(0)
    await expect(link).toHaveAttribute('href', 'https://example.com/seed-archive?t=3090s')
    await expect(last.locator('[class*="lucide"][class*="wifi-off"]')).toBeVisible()
    await noHScroll(page)
  })
  await test.step('Tab reaches the link and Enter opens the video', async () => {
    await page.context().route('https://example.com/**', r => r.fulfill({ contentType: 'text/html', body: '<title>stub</title>' }))
    await section.getByRole('link', { name: '開啟影片 · Open the video', exact: true }).focus()
    await page.keyboard.press('Tab')
    await expect(link).toBeFocused()
    const opened = page.waitForEvent('popup')
    await page.keyboard.press('Enter')
    const video = await opened
    await expect(video).toHaveURL('https://example.com/seed-archive?t=3090s')
    await video.close()
  })
  await test.step('axe finds nothing serious in the section, light and dark', async () => {
    const all = []
    for (const scheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: scheme })
      await expect(page.locator('html')).toHaveClass(new RegExp(scheme))
      await settled(page)
      await noHScroll(page)
      const res = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).include('section:has(ol)').analyze()
      expect(res.passes.map(p => p.id), 'the section was scanned').toContain('link-name')
      all.push(...res.violations.map(v => ({ scheme, id: v.id, impact: v.impact ?? '', count: v.nodes.length, example: v.nodes[0]!.target.join(' ') })))
    }
    await info.attach('a11y-violations', { body: JSON.stringify(all, null, 2), contentType: 'application/json' })
    expect(all.filter(v => v.impact === 'serious' || v.impact === 'critical')).toEqual([])
  })
  expect(errors).toEqual([])
})

test('UHC-22 player stats: award table and player\'s card', async ({ page }) => {
  const headers = panel(page).getByRole('columnheader')
  await test.step('award, player and details; the missing picture leaves no card', async () => {
    const asked = page.waitForRequest(r => r.url().endsWith('/seed/mvp.webp'))
    await open(page, 'test-muhc-1?tab=stats')
    await asked
    await expect(headers).toHaveText(['獎項 · Award', '玩家 · Player', '詳情 · Details'])
    await expect(rows(page)).toHaveText([/獎項/, /礦工\s*Cedar\s*12/, /第一滴血\s*Acorn\s*Invented reason/])
    await expect(page.getByRole('heading', { name: CARD })).toHaveCount(0)
    await expect(playerCard(page)).toHaveCount(0)
  })
  await test.step('the other award labels', async () => {
    await open(page, 'test-linjian-1?tab=stats')
    await expect(panel(page).getByRole('rowheader')).toHaveText(['PvP戰神', '殺怪王', '金蘋果消耗王', '弓箭神射手', '坦克'])
  })
  await test.step('a shared award is one cell over its winners; no details, no column; the picture shows', async () => {
    await page.route(/\/seed\/mvp\.webp$/, r => r.fulfill({ contentType: 'image/png', body: PNG }))
    await openChanged(page, 'test-muhc-1', 'stats', (d) => {
      for (const a of d.awards) Object.assign(a, { award: 'miner', amount: null, detail: null })
    })
    await expect(headers).toHaveText(['獎項 · Award', '玩家 · Player'])
    await expect(panel(page).getByRole('rowheader')).toHaveText(['礦工'])
    await expect(panel(page).getByRole('rowheader')).toHaveAttribute('rowspan', '2')
    await expect(rows(page)).toHaveText([/獎項/, /礦工\s*Acorn/, /^\s*Cedar\s*$/])
    await expect(sectionTitle(page, CARD)).toBeVisible()
    await expect(playerCard(page)).toBeVisible()
  })
})

test('UHC-16 VOD groups; players load only after a click', async ({ page }) => {
  const groups = ['介紹影片 · Intro', '實況轉播 · Stream', '賽事存檔 · Stream Archives', '精華 · Montage']
  const section = (name: string) => page.locator('section').filter({ has: page.getByRole('heading', { name }) })
  const frames: string[] = []
  page.on('request', (r) => {
    if (/youtube(-nocookie)?\.com/.test(r.url())) frames.push(r.url())
  })
  await test.step('four groups, links where there is no YouTube video to embed', async () => {
    await open(page, 'test-muhc-1?tab=vods')
    await expect(panel(page).getByRole('heading', { level: 2 })).toHaveText(groups)
    for (const [i, name] of ['Seed intro', 'Seed stream', 'Seed archive', 'Seed montage'].entries()) {
      await expect(section(groups[i]!).getByRole('link', { name })).toHaveAttribute('href', new RegExp(`^https://example.com/`))
    }
    await expect(panel(page).getByRole('button')).toHaveCount(0)
  })
  await test.step('intro and montage with embed have a play button; nothing from YouTube yet', async () => {
    await openChanged(page, 'test-muhc-1', 'vods', youtube)
    for (const n of ['Seed intro', 'Seed montage']) await expect(button(page, `播放 · Play: ${n}`)).toBeVisible()
    await expect(panel(page).getByRole('button')).toHaveCount(2)
    await expect(section(groups[1]!).getByRole('link', { name: 'Seed stream' })).toHaveAttribute('href', 'https://youtu.be/streamAAAAA')
    await expect(panel(page).getByTitle('Seed intro')).toHaveCount(0)
    expect(frames).toEqual([])
  })
  await test.step('play starts the no-cookie player in the page', async () => {
    await button(page, '播放 · Play: Seed intro').click()
    await expect(panel(page).getByTitle('Seed intro')).toHaveAttribute('src', 'https://www.youtube-nocookie.com/embed/introAAAAAA?autoplay=1')
    await expect(panel(page).getByTitle('Seed montage')).toHaveCount(0)
  })
  await test.step('a video without a title gets a default one', async () => {
    await page.unrouteAll()
    await page.route(/^https:\/\/i\.ytimg\.com\//, r => r.fulfill({ contentType: 'image/png', body: PNG }))
    await open(page, 'test-xingta-1?tab=vods')
    await expect(panel(page).getByRole('link', { name: /比賽影片/ })).toHaveAttribute('href', 'https://youtu.be/AAAAAAAAAAA')
  })
})

test('UHC-17 information: title, sections and banner', async ({ page }) => {
  const borders = async () => {
    for (const h of await panel(page).getByRole('heading', { level: 2 }).all()) {
      if (await h.evaluate(e => getComputedStyle(e).textAlign) !== 'center') await expect(h, await h.innerText()).toHaveCSS('border-bottom-width', '1px')
    }
  }
  await test.step('centred title and one line of version, terrain, map size and format', async () => {
    const asked = page.waitForRequest(r => r.url().endsWith('/seed/banner.webp'))
    await open(page, 'test-muhc-1?tab=info')
    await asked
    await expect(sectionTitle(page, 'Meadow Test')).toHaveCSS('text-align', 'center')
    await expect(text(page, '1.12.2 · Invented plains · 1024 · Teams of 2')).toBeVisible()
    for (const t of ['特殊規則 · Special Rules', '故事 · Story']) await expect(sectionTitle(page, t)).toBeVisible()
    await expect(panel(page).getByRole('row', { name: 'Test Rule An invented rule.' })).toBeVisible()
    await borders()
    await noBrokenImages(page)
  })
  await test.step('the poll, and no story without one', async () => {
    await open(page, 'test-muhc-2?tab=info')
    await expect(sectionTitle(page, 'Seed Cup 2')).toBeVisible()
    await expect(sectionTitle(page, '模式投票 · Mode Poll')).toBeVisible()
    await expect(page.getByRole('heading', { name: '故事 · Story' })).toHaveCount(0)
    await borders()
  })
  await test.step('a banner that loads is shown', async () => {
    // the banner is asked for with CORS (the 360° viewer reads its pixels); the real bucket sends this header
    await page.route(/\/seed\/banner\.webp$/, r => r.fulfill({ contentType: 'image/png', body: PNG, headers: { 'access-control-allow-origin': '*' } }))
    await openChanged(page, 'test-muhc-1', 'info', () => {})
    // decorative (alt=""), so it has no role to find it by
    await expect(panel(page).locator('img[src$="/seed/banner.webp"]')).toBeVisible()
  })
})

test('UHC-18 no broken images, no head requests for players without an account', async ({ page }) => {
  test.slow()
  const heads: string[] = []
  page.on('request', (r) => {
    if (r.url().includes('mc-heads.net')) heads.push(r.url())
  })
  for (const code of ['test-muhc-1', 'test-muhc-2', 'test-linjian-1', 'test-xingta-1']) {
    await test.step(`every tab of ${code}`, async () => {
      await open(page, code)
      const tabs = page.getByRole('tab')
      for (let i = 0; i < await tabs.count(); i++) {
        await tabs.nth(i).click()
        await expect(tabs.nth(i)).toHaveAttribute('aria-selected', 'true')
        await expect(panel(page)).not.toBeEmpty()
        // open every closed team card: an opened one drops out of the match
        const closed = panel(page).getByRole('button', { expanded: false })
        while (await closed.count()) await closed.first().click()
        await noBrokenImages(page)
      }
    })
  }
  expect(heads).toEqual([])
  await test.step('control: a player with an account does ask for a head', async () => {
    const asked = page.waitForRequest(/mc-heads\.net\/avatar\/11111111-2222-4333-8444-555555555555\/64$/)
    await openChanged(page, 'test-muhc-1', 'result', d => d.teams[0]!.players[0]!.player_uuid = '11111111-2222-4333-8444-555555555555')
    await asked
  })
})

test('UHC-19 keyboard', async ({ page }) => {
  await test.step('arrow keys move between tabs', async () => {
    await open(page, 'test-muhc-1')
    await page.getByRole('tab', { name: RESULT }).focus()
    await page.keyboard.press('ArrowRight')
    await expect(page.getByRole('tab', { name: STATS })).toBeFocused()
    await expect(page.getByRole('tab', { name: STATS })).toHaveAttribute('aria-selected', 'true')
    await page.keyboard.press('ArrowLeft')
    await expect(page.getByRole('tab', { name: RESULT })).toHaveAttribute('aria-selected', 'true')
  })
  await test.step('Tab reaches the time link in the timeline', async () => {
    const link = page.getByRole('link', { name: '1:40 開啟影片 · Open the video' })
    for (let i = 0; i < 40 && !await link.evaluate(e => e === document.activeElement); i++) await page.keyboard.press('Tab')
    await expect(link).toBeFocused()
  })
  await test.step('Enter and Space open and close a team card', async () => {
    await open(page, 'test-muhc-1?tab=teams')
    const red = button(page, '红队 · Red')
    await red.focus()
    await page.keyboard.press('Enter')
    await expect(red).toHaveAttribute('aria-expanded', 'true')
    await page.keyboard.press('Space')
    await expect(red).toHaveAttribute('aria-expanded', 'false')
  })
  await test.step('the round switch takes Enter', async () => {
    await open(page, 'test-muhc-2?tab=result')
    await button(page, '第二回合').focus()
    await page.keyboard.press('Enter')
    await expect(button(page, '第二回合')).toHaveAttribute('aria-pressed', 'true')
    await expect(ranked(page).first()).toHaveText(/Birch/)
  })
  await test.step('Enter on play starts the player and moves focus into it', async () => {
    await openChanged(page, 'test-muhc-1', 'vods', youtube)
    await button(page, '播放 · Play: Seed intro').focus()
    await page.keyboard.press('Enter')
    await expect(panel(page).getByTitle('Seed intro')).toBeFocused()
  })
})

for (const game of ['mahjongsoul', 'plazmaburst'] as const) {
  test(`UHC-20 ${game} tournament pages: every tab renders`, async ({ page, request }) => {
    test.slow()
    const errors: string[] = []
    page.on('pageerror', e => errors.push(e.message))
    for (const path of (await tournamentPaths(request, game)).slice(0, 4)) {
      await test.step(`tabs of ${path}`, async () => {
        await page.goto(path)
        await hydrated(page)
        await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1)
        const tabs = page.getByRole('tab')
        const names = await page.getByRole('tablist').first().getByRole('tab').allInnerTexts()
        for (const name of names) {
          const tab = tabs.filter({ hasText: name }).first()
          await tab.click()
          await expect(tab).toHaveAttribute('aria-selected', 'true')
          await expect(panel(page).first()).not.toBeEmpty()
          if (name.includes('VODs')) await expect(panel(page).getByText('尚未有影音記錄。')).toBeVisible()
        }
      })
    }
    expect(errors).toEqual([])
  })
}

test('UHC-24 event timeline: rough times, one time column and the play-icon link', async ({ page }, info) => {
  // the phone project runs at the narrowest width the site supports
  if (info.project.name === 'phone') await page.setViewportSize({ width: 360, height: 780 })
  const section = page.locator('section').filter({ has: page.getByRole('heading', { name: TIMELINE }) })
  const link = (time: string) => section.getByRole('link', { name: `${time} 開啟影片 · Open the video`, exact: true })
  const play = section.getByRole('link', { name: '開啟影片 · Open the video', exact: true })
  /** Left edge and width of a linked time, a plain time, the rough time and the play icon */
  const column = async (rough: string) => {
    const boxes = []
    for (const slot of [link('1:40'), section.getByText('40:00', { exact: true }), link(rough), play]) {
      await expect(slot).toBeVisible()
      const { x, width } = (await slot.boundingBox())!
      boxes.push({ x: Math.round(x), width: Math.round(width) })
    }
    return boxes
  }
  const oneColumn = (boxes: { x: number, width: number }[], width: number) => expect(boxes).toEqual(boxes.map(() => ({ x: boxes[0]!.x, width })))
  const oneLine = (time: string) => expect.poll(() => link(time).evaluate(e => e.getBoundingClientRect().height <= parseFloat(getComputedStyle(e).lineHeight) && e.scrollWidth <= e.clientWidth), `${time} wraps or overflows`).toBe(true)

  await test.step('the rough time reads in whole minutes, on one line', async () => {
    await open(page, 'test-muhc-1?tab=result')
    await expect(link('~43 min')).toHaveText('~43 min')
    await oneLine('~43 min')
  })
  await test.step('every time and the play icon share one wider column, with no sideways scroll', async () => {
    await expect(play).toHaveText('')
    oneColumn(await column('~43 min'), 80)
    await noHScroll(page)
  })
  await test.step('Tab reaches the play-icon link and Enter opens the video at that moment', async () => {
    await page.context().route('https://example.com/**', r => r.fulfill({ contentType: 'text/html', body: '<title>stub</title>' }))
    await link('~43 min').focus()
    await page.keyboard.press('Tab')
    await expect(play).toBeFocused()
    const opened = page.waitForEvent('popup')
    await page.keyboard.press('Enter')
    const video = await opened
    await expect(video).toHaveURL('https://example.com/seed-archive?t=2890s')
    await video.close()
  })
  await test.step('axe finds nothing serious in the section, light and dark', async () => {
    const all = []
    for (const scheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: scheme })
      await expect(page.locator('html')).toHaveClass(new RegExp(scheme))
      await settled(page)
      const res = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice']).include('section:has(ol)').analyze()
      expect(res.passes.map(p => p.id), 'the section was scanned').toContain('link-name')
      all.push(...res.violations.map(v => ({ scheme, id: v.id, impact: v.impact ?? '', count: v.nodes.length, example: v.nodes[0]!.target.join(' ') })))
    }
    await info.attach('a11y-violations', { body: JSON.stringify(all, null, 2), contentType: 'application/json' })
    expect(all.filter(v => v.impact === 'serious' || v.impact === 'critical')).toEqual([])
  })
  await test.step('"~120 min" fits the same column on one line', async () => {
    await openChanged(page, 'test-muhc-1', 'result', d => d.events.filter(e => e.clock_approx).forEach(e => e.clock_s = 7200))
    await expect(link('~120 min')).toHaveText('~120 min')
    await oneLine('~120 min')
    oneColumn(await column('~120 min'), 80)
    await noHScroll(page)
  })
  await test.step('a list without a rough time keeps the narrower column', async () => {
    await page.unrouteAll()
    await openChanged(page, 'test-muhc-1', 'result', d => d.events.forEach(e => e.clock_approx = false))
    oneColumn(await column('43:45'), 48)
  })
})

test('UHC-26 map seed: shown and copied, none without one', async ({ page, context }, info) => {
  if (info.project.name === 'phone') await page.setViewportSize({ width: 360, height: 780 })
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  // the seed has no picture files: stand-ins keep the console clean
  await page.route(/\/storage\/v1\/object\/public\/minecraft-uhc\//, r => r.fulfill({ contentType: 'image/png', body: PNG, headers: { 'access-control-allow-origin': '*' } }))
  const errors = watchErrors(page)
  const seed = '-8123456789012345679'
  const label = text(page, '地圖種子 · Map Seed')
  const copy = button(page, '複製地圖種子 · Copy map seed')
  const done = text(page, '已複製 · Copied')
  const clipboard = () => page.evaluate(() => navigator.clipboard.readText())

  await test.step('the exact seed, and a click copies it', async () => {
    await open(page, 'test-muhc-1?tab=info')
    await expect(label).toBeVisible()
    await expect(text(page, seed)).toBeVisible()
    await copy.click()
    await expect(done).toBeVisible()
    expect(await clipboard()).toBe(seed)
    await expect(done).toHaveCount(0)
  })
  await test.step('Tab reaches the button and Enter copies', async () => {
    await page.evaluate(() => navigator.clipboard.writeText(''))
    await page.getByRole('tab', { name: INFO }).focus()
    for (let i = 0; i < 10 && !await copy.evaluate(e => e === document.activeElement); i++) await page.keyboard.press('Tab')
    await expect(copy).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(done).toBeVisible()
    expect(await clipboard()).toBe(seed)
  })
  await test.step('axe finds nothing serious in the panel and nothing scrolls sideways, light and dark', async () => {
    const all = []
    for (const scheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: scheme })
      await expect(page.locator('html')).toHaveClass(new RegExp(scheme))
      await settled(page)
      await noHScroll(page)
      const res = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice']).include('[role="tabpanel"]').analyze()
      all.push(...res.violations.map(v => ({ scheme, id: v.id, impact: v.impact ?? '', count: v.nodes.length, example: v.nodes[0]!.target.join(' ') })))
    }
    await info.attach('a11y-violations', { body: JSON.stringify(all, null, 2), contentType: 'application/json' })
    expect(all.filter(v => v.impact === 'serious' || v.impact === 'critical')).toEqual([])
  })
  await test.step('a tournament without a seed has no line and no button', async () => {
    await open(page, 'test-muhc-3?tab=info')
    await expect(text(page, 'Nobody won this invented cup.')).toBeVisible()
    await expect(label).toHaveCount(0)
    await expect(copy).toHaveCount(0)
  })
  await test.step('a seed alone gives the information tab', async () => {
    await openChanged(page, 'test-muhc-3', 'info', (d) => {
      Object.assign(d, { banner: null, rules: [], terrain: null, map_size: null, content_md: null, poll: null, map_seed: seed })
    })
    await expect(page.getByRole('tab', { name: INFO })).toHaveAttribute('aria-selected', 'true')
    await expect(text(page, seed)).toBeVisible()
  })
  expect(errors).toEqual([])
})
