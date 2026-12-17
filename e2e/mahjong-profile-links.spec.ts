// Mahjong players link to their profile; the sanma stats page is retired (WL35, #447). Date: 2026-12-16.
// Dev URL: BASE_URL from `pnpm e2e:local` (local production build + local Supabase stack with the invented seed; never prod).
// Scenarios: (a) /games/mahjongsoul/players/sanma?player=<account_id> answers 301 to the linked member's profile Mahjong tab,
//   and 302 to /games/mahjongsoul for a missing, unknown, non-numeric, empty or over-32-bit id; the redirect works in a browser.
//   (b) /profiles/<id>?tab=mahjong opens the Mahjong tab (stats sections present, no 三麻數據 button); ?tab=bogus, no tab and a
//   member without a Mahjong account open the Overview. (c) on a tournament page the names of linked players (standings,
//   match cards, Player Stats) are links to /profiles/<id>?tab=mahjong, unlinked players are plain text, a click lands on the
//   profile Mahjong tab; the stats API returns discordId as a string (linked) or null. (d) the header has no 玩家數據 item.
//   (e) a participant whose discord_id has no discord_users row (BirchGhost, 10006): the sanma link is a 302 to the home page,
//   the stats API gives discordId null and the Teams view and the standings/match cards show the name as plain text.
// Preconditions: supabase/seed/35_mahjong_relay.sql (BirchGhost 10006 with discord_id 900000000000000006 and no discord_users
//   row; 2026 10月 is a relay tournament with teams; BirchGhost plays three matches of 2026 9月); supabase/seed/10_members.sql + 20_mahjong_tournaments.sql: account 10001 (EmberFox) is linked to member
//   900000000000000001 and 10002 (MossKnight) to ...002; 10003-10005 (PineScout, FernWalker, OakWarden) have no Discord link;
//   member ...003 has no Mahjong account. Read-only: GETs and navigation only.
import type { APIRequestContext, Page } from '@playwright/test'
import { test, expect } from './fixtures'
import { firstTournament, get, hydrated, watchErrors } from './helpers'

const SANMA = '/games/mahjongsoul/players/sanma'
const HOME = '/games/mahjongsoul'
const EMBER = '900000000000000001'
const MOSS = '900000000000000002'
const NO_MAHJONG = '900000000000000003'
const GHOST = '900000000000000006' // BirchGhost's discord_id: set on the participant, but no discord_users row exists
const mahjongHref = (id: string) => `/profiles/${id}?tab=mahjong`
const MAHJONG_TAB = /雀魂 · Mahjong/
const OVERVIEW_TAB = /總覽 · Overview/
const STATS_HEADING = '極限戰局記錄 · Major Hands'

/** The Location header as path + query, whatever its host (the server may answer relative or absolute). */
const locationOf = (res: { headers: () => Record<string, string> }) => {
  const loc = res.headers().location
  expect(loc, 'Location header').toBeTruthy()
  const u = new URL(loc!, 'http://placeholder.invalid')
  return u.pathname + u.search
}

test.describe('retired sanma page redirects', () => {
  test('MPL-01 ?player=<account id> of a linked player is a 301 to that profile (Mahjong tab)', async ({ request }) => {
    const res = await get(request, `${SANMA}?player=10001`, { maxRedirects: 0 })
    expect(res.status()).toBe(301)
    expect(locationOf(res)).toBe(mahjongHref(EMBER))
    const second = await get(request, `${SANMA}?player=10002`, { maxRedirects: 0 })
    expect(second.status()).toBe(301)
    expect(locationOf(second)).toBe(mahjongHref(MOSS))
  })

  test('MPL-15 only a linked account is a 301 (permanent); every other answer is a 302 that browsers do not cache as permanent', async ({ request }) => {
    const answers = new Map<string, number>()
    for (const q of ['10001', '10002', '10003', '10004', '10005', '10006', '999999999', 'abc', '', '99999999999']) {
      const res = await get(request, `${SANMA}?player=${q}`, { maxRedirects: 0 })
      answers.set(q, res.status())
      expect(res.headers()['cache-control'] ?? '', `?player=${q} must not be cached as permanent`).not.toMatch(/immutable|max-age=([1-9]\d{5,})/)
    }
    expect(Object.fromEntries(answers)).toEqual({
      '10001': 301, '10002': 301, '10003': 302, '10004': 302, '10005': 302, '10006': 302,
      '999999999': 302, abc: 302, '': 302, '99999999999': 302
    })
    expect((await get(request, SANMA, { maxRedirects: 0 })).status(), 'no ?player=').toBe(302)
  })

  for (const [label, query] of [
    ['no ?player=', ''],
    ['an unknown account id', '?player=999999999'],
    ['a non-numeric id', '?player=abc'],
    ['an empty ?player=', '?player='],
    ['a number beyond 32 bits', '?player=99999999999'],
    ['an account without a Discord link', '?player=10003'],
    ['an account whose Discord id has no discord_users row', '?player=10006']
  ] as const) {
    test(`MPL-02 ${label} is a 302 to the Mahjong home page`, async ({ request }) => {
      const res = await get(request, `${SANMA}${query}`, { maxRedirects: 0 })
      expect(res.status()).toBe(302)
      expect(locationOf(res)).toBe(HOME)
    })
  }

  test('MPL-03 an old sanma link in a browser lands on the profile with the Mahjong tab selected', async ({ page }) => {
    await page.goto(`${SANMA}?player=10001`)
    await expect(page).toHaveURL(new RegExp(`/profiles/${EMBER}\\?tab=mahjong$`))
    await expect(page.getByRole('tab', { name: MAHJONG_TAB })).toHaveAttribute('aria-selected', 'true')
    await expect(page.getByRole('heading', { name: STATS_HEADING })).toBeVisible()
  })

  test('MPL-04 an old sanma link without a player in a browser lands on the Mahjong home page', async ({ page }) => {
    await page.goto(SANMA)
    await expect(page).toHaveURL(new RegExp(`${HOME}$`))
    await expect(page.locator('main h1, main h2').first()).toBeVisible()
  })

  test('MPL-05 the Mahjong dropdown in the header has no 玩家數據 item and nothing links to the retired page', async ({ page, isMobile }) => {
    test.skip(isMobile, 'desktop project only (hover menu)')
    await page.goto('/')
    await hydrated(page)
    await page.locator('header nav').getByRole('button', { name: '雀魂麻將' }).hover()
    await expect(page.getByRole('link', { name: '如何加入比賽場' }).first()).toBeVisible()
    await expect(page.getByRole('link', { name: '玩家數據' })).toHaveCount(0)
    await expect(page.locator('a[href*="players/sanma"]')).toHaveCount(0)
  })
})

test.describe('profile ?tab=mahjong', () => {
  test('MPL-06 opens on the Mahjong tab with the stats sections and no 三麻數據 button', async ({ page }) => {
    const errors = watchErrors(page)
    await page.goto(`/profiles/${EMBER}?tab=mahjong`)
    await expect(page.getByRole('tab', { name: MAHJONG_TAB })).toHaveAttribute('aria-selected', 'true')
    await expect(page.getByRole('tab', { name: OVERVIEW_TAB })).toHaveAttribute('aria-selected', 'false')
    const panel = page.getByRole('tabpanel', { name: '雀魂 · Mahjong' })
    await expect(panel.getByRole('heading', { name: /榮譽與成就 · Achievements/ })).toBeVisible()
    for (const h of ['基礎戰績矩陣 · Basic Performance', '累計順位戰績 · Rank Distribution', '四維選手畫像 · Performance Radar', STATS_HEADING]) {
      await expect(page.getByRole('heading', { name: h })).toBeVisible()
    }
    await expect.poll(() => page.locator('canvas').count()).toBeGreaterThanOrEqual(1)
    await expect(page.getByRole('link', { name: /三麻數據/ })).toHaveCount(0)
    await expect(page.getByRole('button', { name: /三麻數據/ })).toHaveCount(0)
    expect(errors).toEqual([])
  })

  for (const [label, path] of [
    ['an unknown tab value', `/profiles/${EMBER}?tab=bogus`],
    ['no tab', `/profiles/${EMBER}`]
  ] as const) {
    test(`MPL-07 ${label} opens the Overview`, async ({ page }) => {
      await page.goto(path)
      await expect(page.getByRole('tab', { name: OVERVIEW_TAB })).toHaveAttribute('aria-selected', 'true')
      await expect(page.getByRole('tab', { name: MAHJONG_TAB })).toHaveAttribute('aria-selected', 'false')
      await expect(page.getByRole('heading', { name: STATS_HEADING })).toHaveCount(0)
    })
  }

  test('MPL-08 ?tab=mahjong on a member without a Mahjong account opens the Overview and shows no Mahjong tab', async ({ page }) => {
    await page.goto(`/profiles/${NO_MAHJONG}?tab=mahjong`)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(page.getByRole('heading', { name: /基本資料/ })).toBeVisible()
    await expect(page.getByRole('tab', { name: MAHJONG_TAB })).toHaveCount(0)
    await expect(page.getByRole('heading', { name: STATS_HEADING })).toHaveCount(0)
  })
})

test.describe('player names on tournament pages', () => {
  let t: string
  let tid: string
  test.beforeAll(async ({ request }) => {
    t = await firstTournament(request, 'mahjongsoul')
    tid = t.split('/').pop()!
  })

  const main = (page: Page) => page.locator('main')
  const nameLink = (page: Page, name: string) => main(page).getByRole('link', { name, exact: true })

  test('MPL-09 result tab: linked players in the standings are links to the profile Mahjong tab, unlinked ones are plain text', async ({ page }) => {
    await page.goto(`${t}?tab=result`)
    const table = page.getByRole('table').first()
    await expect(table).toBeVisible()
    await test.step('linked players are links with the profile Mahjong-tab href', async () => {
      await expect(table.getByRole('link', { name: 'EmberFox', exact: true })).toHaveAttribute('href', mahjongHref(EMBER))
      await expect(table.getByRole('link', { name: 'MossKnight', exact: true })).toHaveAttribute('href', mahjongHref(MOSS))
    })
    await test.step('unlinked players are visible but not links', async () => {
      await expect(table.getByText('PineScout', { exact: true })).toBeVisible()
      await expect(table.getByRole('link', { name: 'PineScout' })).toHaveCount(0)
      await expect(table.getByRole('link', { name: 'OakWarden' })).toHaveCount(0)
    })
  })

  test('MPL-10 result tab: match cards link linked players the same way', async ({ page }) => {
    await page.goto(`${t}?tab=result`)
    await expect(page.getByRole('heading', { name: /對局紀錄/ })).toBeVisible()
    const links = main(page).locator(`a[href="${mahjongHref(EMBER)}"]`)
    await expect(links.first()).toBeVisible()
    expect(await links.count(), 'EmberFox appears in the standings and in match cards').toBeGreaterThanOrEqual(2)
    await expect(main(page).locator('a[href^="/profiles/"]:not([href$="?tab=mahjong"])')).toHaveCount(0)
  })

  test('MPL-11 stats tab: Player Stats table names link for linked players only', async ({ page }) => {
    await page.goto(`${t}?tab=stats`)
    await expect(page.getByRole('columnheader', { name: '選手', exact: true })).toBeVisible()
    const table = page.getByRole('table').filter({ has: page.getByRole('columnheader', { name: '選手', exact: true }) }).first()
    await expect(table.getByRole('link', { name: 'EmberFox', exact: true })).toHaveAttribute('href', mahjongHref(EMBER))
    await expect(table.getByRole('link', { name: 'MossKnight', exact: true })).toHaveAttribute('href', mahjongHref(MOSS))
    await expect(table.getByText('PineScout', { exact: true })).toBeVisible()
    await expect(table.getByRole('link', { name: 'PineScout' })).toHaveCount(0)
  })

  test('MPL-12 clicking a linked name opens that player\'s profile on the Mahjong tab', async ({ page }) => {
    await page.goto(`${t}?tab=stats`)
    await hydrated(page)
    const link = nameLink(page, 'EmberFox').first()
    await expect(link).toBeVisible()
    await link.click()
    await expect(page).toHaveURL(new RegExp(`/profiles/${EMBER}\\?tab=mahjong$`))
    await expect(page.getByRole('tab', { name: MAHJONG_TAB })).toHaveAttribute('aria-selected', 'true')
    await expect(page.getByRole('heading', { name: STATS_HEADING })).toBeVisible()
  })

  test('MPL-13 stats API: discordId is a string for linked players and null for unlinked ones', async ({ request }) => {
    for (const kind of ['stats', 'playstyle'] as const) {
      const res = await get(request, `/api/mahjong/tournaments/${tid}/${kind}`)
      expect(res.status(), kind).toBe(200)
      const rows: { nickname: string, discordId: unknown }[] = await res.json()
      const by = new Map(rows.map(r => [r.nickname, r.discordId]))
      expect(by.get('EmberFox'), `${kind} EmberFox`).toBe(EMBER)
      expect(by.get('MossKnight'), `${kind} MossKnight`).toBe(MOSS)
      expect(by.get('PineScout'), `${kind} PineScout`).toBeNull()
      for (const r of rows) expect(r.discordId === null || typeof r.discordId === 'string', `${kind} ${r.nickname}`).toBe(true)
    }
  })

  test('MPL-14 the players API for a linked player lists opponents with a string discordId or null', async ({ request }) => {
    const res = await get(request, '/api/mahjong/players/10001/sanma')
    expect(res.status()).toBe(200)
    const body = await res.json()
    for (const o of body.frequentOpponents as { discordId: unknown }[]) expect(o.discordId === null || typeof o.discordId === 'string').toBe(true)
  })
})

test.describe('a participant whose discord_id has no discord_users row (BirchGhost, 10006)', () => {
  // Tournament ids are not hard-coded: they are looked up by title in the list API.
  const tournamentId = async (request: APIRequestContext, title: string) => {
    const res = await get(request, '/api/mahjong/tournaments')
    expect(res.status()).toBe(200)
    const { past } = await res.json() as { past: { id: string, title: string }[] }
    const found = past.find(t => t.title === title)
    expect(found, `tournament "${title}" in the seed`).toBeTruthy()
    return found!.id
  }
  const RELAY = '2026 10月 月賽' // format relay: has the Teams tab
  const REGULAR = '2026 9月 月賽' // BirchGhost's matches

  test('MPL-16 stats API: discordId is null for the unlinked row, still a string for linked players; no endpoint leaks the id', async ({ request }) => {
    const id = await tournamentId(request, REGULAR)
    const res = await get(request, `/api/mahjong/tournaments/${id}/stats`)
    expect(res.status()).toBe(200)
    const by = new Map((await res.json() as { nickname: string, discordId: unknown }[]).map(r => [r.nickname, r.discordId]))
    expect(by.has('BirchGhost'), 'stats lists BirchGhost').toBe(true)
    expect(by.get('BirchGhost')).toBeNull()
    expect(by.get('EmberFox')).toBe(EMBER)
    // The seed has no per-round data for these matches, so the playstyle list is empty: it must at least not carry the id
    const playstyle = await get(request, `/api/mahjong/tournaments/${id}/playstyle`)
    expect(playstyle.status()).toBe(200)
    expect(await playstyle.text()).not.toContain(GHOST)
  })

  test('MPL-17 teams API: discordId is null for BirchGhost, a string for linked members', async ({ request }) => {
    const id = await tournamentId(request, RELAY)
    const res = await get(request, `/api/mahjong/tournaments/${id}/teams`)
    expect(res.status()).toBe(200)
    const players = (await res.json() as { players: { name: string, discordId: unknown }[] }[]).flatMap(t => t.players)
    const by = new Map(players.map(p => [p.name, p.discordId]))
    expect(by.get('EmberFox')).toBe(EMBER)
    expect(by.get('MossKnight')).toBe(MOSS)
    expect(by.get('PineScout')).toBeNull()
    expect(by.get('BirchGhost')).toBeNull()
  })

  test('MPL-18 phases API (standings and match cards): no discordId for BirchGhost anywhere', async ({ request }) => {
    const id = await tournamentId(request, REGULAR)
    const res = await get(request, `/api/mahjong/tournaments/${id}/phases`)
    expect(res.status()).toBe(200)
    expect(await res.text()).not.toContain(GHOST)
  })

  test('MPL-19 Teams view: BirchGhost is plain text, linked members are links', async ({ page, request }) => {
    const id = await tournamentId(request, RELAY)
    await page.goto(`/games/mahjongsoul/tournaments/${id}?tab=teams`)
    const teams = page.getByRole('tabpanel').or(page.locator('main'))
    await expect(page.getByRole('heading', { name: 'Seed Team Alpha' })).toBeVisible()
    await test.step('linked members link to their Mahjong tab', async () => {
      await expect(teams.getByRole('link', { name: 'EmberFox', exact: true }).first()).toHaveAttribute('href', mahjongHref(EMBER))
      await expect(teams.getByRole('link', { name: 'MossKnight', exact: true }).first()).toHaveAttribute('href', mahjongHref(MOSS))
    })
    await test.step('BirchGhost (discord_id without a member row) and an unlinked player are plain text', async () => {
      await expect(teams.getByText('BirchGhost', { exact: true })).toBeVisible()
      await expect(teams.getByRole('link', { name: 'BirchGhost' })).toHaveCount(0)
      await expect(teams.getByText('PineScout', { exact: true })).toBeVisible()
      await expect(teams.getByRole('link', { name: 'PineScout' })).toHaveCount(0)
      await expect(page.locator(`main a[href*="${GHOST}"]`)).toHaveCount(0)
    })
  })

  test('MPL-20 Result tab: BirchGhost is plain text in the standings and in every match card', async ({ page, request }) => {
    const id = await tournamentId(request, REGULAR)
    await page.goto(`/games/mahjongsoul/tournaments/${id}?tab=result`)
    await expect(page.getByRole('heading', { name: /對局紀錄/ })).toBeVisible()
    await expect(page.locator('main').getByText('BirchGhost', { exact: true }).first()).toBeVisible()
    await expect(page.locator('main').getByRole('link', { name: 'BirchGhost' })).toHaveCount(0)
    await expect(page.locator(`main a[href*="${GHOST}"]`)).toHaveCount(0)
    await expect(page.locator('main').getByRole('link', { name: 'EmberFox', exact: true }).first()).toHaveAttribute('href', mahjongHref(EMBER))
  })
})
