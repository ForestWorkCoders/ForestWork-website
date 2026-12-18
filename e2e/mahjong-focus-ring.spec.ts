// Keyboard focus ring on linked Mahjong player names (WL35 leftovers, #447). Date: 2026-12-17.
// Dev URL: BASE_URL from `pnpm e2e:local` (local production build + local Supabase stack with the invented seed; never prod).
// Scenarios: Tab to a linked name in the Teams view and in a match card (Result tab): the focused link has a solid outline of
//   non-zero width, drawn inward (negative offset), the whole ring lies inside every clipping ancestor (overflow hidden,
//   truncate, scroll containers) and focusing it moves nothing (link, its card and the page height keep their boxes).
//   The repo's specs use no toHaveScreenshot baselines, so the ring is checked by geometry; the wl35l-* PNGs are for review.
// Preconditions: supabase/seed/35_mahjong_relay.sql (2026 10月 is a relay tournament, EmberFox is in Seed Team Alpha) and
//   supabase/seed/30_mahjong_matches.sql (EmberFox plays in the 2026 11月 match cards). Read-only: GETs, navigation, key presses.
import type { Locator, Page } from '@playwright/test'
import { test, expect } from './fixtures'
import { firstTournament, get, hydrated } from './helpers'

const NAME = 'EmberFox'

type Box = { x: number, y: number, width: number, height: number }
type Ring = { style: string, width: number, offset: number, color: string, link: Box, ring: Box, clips: { tag: string, overflow: string, box: Box }[] }

/** Presses Tab until `link` has focus (from a click-free page start: the first Tab goes to the first control). */
async function tabTo(page: Page, link: Locator) {
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  for (let i = 0; i < 150; i++) {
    await page.keyboard.press('Tab')
    if (await link.evaluate(el => el === document.activeElement)) return
  }
  throw new Error('Tab never reached the link')
}

/** Outline geometry of the focused element: the outline's outer rectangle is the border box grown by width + offset. */
const readRing = (link: Locator) => link.evaluate((el): Ring => {
  const cs = getComputedStyle(el)
  const width = parseFloat(cs.outlineWidth)
  const offset = parseFloat(cs.outlineOffset)
  const r = el.getBoundingClientRect()
  const grow = width + offset
  const box = (b: DOMRect): Box => ({ x: b.x, y: b.y, width: b.width, height: b.height })
  const clips: Ring['clips'] = []
  for (let p = el.parentElement; p && p !== document.documentElement; p = p.parentElement) {
    const s = getComputedStyle(p)
    if (s.overflowX !== 'visible' || s.overflowY !== 'visible') clips.push({ tag: p.tagName.toLowerCase(), overflow: `${s.overflowX}/${s.overflowY}`, box: box(p.getBoundingClientRect()) })
  }
  return {
    style: cs.outlineStyle, width, offset, color: cs.outlineColor, link: box(r), clips,
    ring: { x: r.x - grow, y: r.y - grow, width: r.width + 2 * grow, height: r.height + 2 * grow }
  }
})

const inside = (inner: Box, outer: Box) =>
  inner.x >= outer.x - 0.01 && inner.y >= outer.y - 0.01 &&
  inner.x + inner.width <= outer.x + outer.width + 0.01 && inner.y + inner.height <= outer.y + outer.height + 0.01

/** The outline is solid, wide enough to see, drawn inward and inside every clipping ancestor. */
function expectVisibleRing(r: Ring) {
  expect(r.style, 'outline-style').toBe('solid')
  expect(r.width, 'outline-width').toBeGreaterThan(0)
  expect(r.offset, 'outline-offset is negative (drawn inside the link)').toBeLessThan(0)
  expect(r.color, 'outline-color is not transparent').not.toMatch(/rgba\(\s*0,\s*0,\s*0,\s*0\s*\)|transparent/)
  expect(r.ring.width).toBeGreaterThan(0)
  for (const c of r.clips) expect(inside(r.ring, c.box), `ring ${JSON.stringify(r.ring)} inside clipping <${c.tag}> (${c.overflow}) ${JSON.stringify(c.box)}`).toBe(true)
}

/** Box in page coordinates: Tab scrolls the focused link into view, which must not read as a layout shift. */
const boxOf = (l: Locator) => l.evaluate((el): Box => {
  const r = el.getBoundingClientRect()
  return { x: r.x + scrollX, y: r.y + scrollY, width: r.width, height: r.height }
})

async function checkFocus(page: Page, link: Locator, card: Locator) {
  await expect(link).toBeVisible()
  await link.scrollIntoViewIfNeeded()
  const quiet = { link: await boxOf(link), card: await boxOf(card), page: await page.evaluate(() => document.documentElement.scrollHeight) }
  const unfocused = await readRing(link)
  expect(unfocused.style === 'none' || unfocused.width === 0 || unfocused.style !== 'solid', 'no ring before focus').toBe(true)

  await tabTo(page, link)
  await expect(link).toBeFocused()
  await test.step('the ring is visible and not clipped', async () => expectVisibleRing(await readRing(link)))
  await test.step('focusing moved nothing', async () => {
    expect(await boxOf(link)).toEqual(quiet.link)
    expect(await boxOf(card)).toEqual(quiet.card)
    expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(quiet.page)
  })
}

test.describe('focus ring on linked player names', () => {
  test('MFR-01 Teams view: the ring around a linked name is fully visible', async ({ page, request }) => {
    const res = await get(request, '/api/mahjong/tournaments')
    const { past } = await res.json() as { past: { id: string, title: string }[] }
    const relay = past.find(t => t.title === '2026 10月 月賽')!
    await page.goto(`/games/mahjongsoul/tournaments/${relay.id}?tab=teams`)
    await hydrated(page)
    await expect(page.getByRole('heading', { name: 'Seed Team Alpha' })).toBeVisible()
    const link = page.getByRole('link', { name: NAME, exact: true }).first()
    const card = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Seed Team Alpha' }) }).locator('div').filter({ has: page.getByRole('heading', { name: 'Seed Team Alpha' }) }).last()
    await checkFocus(page, link, card)
  })

  test('MFR-02 match card: the ring around a linked name is fully visible', async ({ page, request }) => {
    const t = await firstTournament(request, 'mahjongsoul')
    await page.goto(`${t}?tab=result`)
    await hydrated(page)
    await expect(page.getByRole('heading', { name: /對局紀錄/ })).toBeVisible()
    // A match card is the list of its sides; the standings are a table, so a link inside a list is in a card
    const list = page.locator('main').getByRole('list').filter({ has: page.getByRole('link', { name: NAME, exact: true }) }).first()
    await checkFocus(page, list.getByRole('link', { name: NAME, exact: true }), list)
  })
})
