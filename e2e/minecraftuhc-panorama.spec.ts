// Feature: the 360° banner viewer on the Minecraft UHC tournament page, Information tab (#289).
// Date: 2026-12-30. Dev URL: BASE_URL (local production build on http://127.0.0.1:3232).
// Scenarios (desktop = 1280px, phone = 360px):
//   PAN-01 SSR visit: flat picture, then the viewer; hint, name, focus ring; no layout shift; picture asked for once
//   PAN-02 client-side visit: space held while the viewer loads; no layout shift; picture asked for once
//   PAN-03 arrow keys turn the view and do not scroll
//   PAN-04 (desktop) mouse drag turns the view; the wheel over it scrolls the page
//   PAN-05 (phone) real touch: sideways swipe turns the view, vertical swipe scrolls the page
//   PAN-06 the yaw wraps: a full turn and the seam, no black area
//   PAN-07 fallback: no WebGL2, and a lost context: flat picture, nothing focusable
//   PAN-08 fallback: missing picture (404): no viewer, no broken image
//   PAN-09 leaving the tab and coming back many times
//   PAN-10 no 360 banner: flat picture, no canvas, viewer chunk neither requested nor linked
//   PAN-11 axe on the ready state, light and dark
//   PAN-12 (phone) a second finger neither moves the view nor ends the first finger's drag (QA-FW-WL18j-01)
//   PAN-13 the viewer's code fails to download: flat picture, nothing focusable, no error page (QA-FW-WL18j-03)
//   PAN-14 the hint leaves after the first turn, stays away, and covers at most half the banner on a phone
//   PAN-15 (phone) a slanted scroll swipe scrolls and leaves view and hint; a sideways one turns without a jump (QA-FW-WL18j-10)
// Preconditions: local stack seeded by supabase/seed/90_uhc.sql (test-muhc-1 has banner_360). Skipped anywhere else.
// The seed has no picture file, so a 2:1 grid drawn in the browser is served in its place. Nothing is written.
// Run: BASE_URL=http://127.0.0.1:3232 npx playwright test e2e/minecraftuhc-panorama.spec.ts
import AxeBuilder from '@axe-core/playwright'
import { writeFileSync } from 'node:fs'
import type { BrowserContext, Locator, Page } from '@playwright/test'
import { test, expect } from './fixtures'
import { get, html, hydrated, isLocal, noHScroll, UHC_SEED, watchErrors } from './helpers'

const BASE = '/games/minecraftuhc/tournaments'
const ID = UHC_SEED['test-muhc-1']!
const PAGE_360 = `${BASE}/${ID}?tab=info`
const INFO = '賽事資訊 · Information'
const RESULT = '賽事結果 · Result'
const NAME = 'Meadow Test · 360° 全景 panorama'
const FULL_NAME = `${NAME} · 拖曳或用方向鍵環顧 · drag or use arrow keys to look around`
const BANNER = /\/seed\/banner\.webp$/
/** Only the viewer's chunk holds this shader line; three.js also mentions webglcontextlost */
const VIEWER_MARK = 'uniform sampler2D picture'

const panel = (page: Page) => page.getByRole('tabpanel')
const viewer = (page: Page) => page.getByRole('application', { name: NAME })
/** Short below the sm breakpoint, so match the common part */
const hint = (page: Page) => page.getByText(/拖曳環顧 · Drag/)
const title = (page: Page) => panel(page).getByRole('heading', { level: 2, name: 'Meadow Test' })
/** Decorative (alt=""), so it has no role to find it by */
const flat = (page: Page) => panel(page).locator('img[src$="/seed/banner.webp"]')
const scrollY = (page: Page) => page.evaluate(() => Math.round(window.scrollY))

test.beforeEach(async ({ page, request }, info) => {
  test.skip(!isLocal(), 'invented UHC seed rows exist only on the local stack')
  const res = await get(request, `/api/uhc/tournaments/${ID}`)
  test.skip(res.status() === 404, 'supabase/seed/90_uhc.sql is not loaded')
  if (info.project.name === 'phone') await page.setViewportSize({ width: 360, height: 780 })
})

/** A 2:1 grid, a different colour in every column, with no black in it (black on screen means a hole) */
async function gridPng(page: Page) {
  const data = await page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = 2048
    c.height = 1024
    const x = c.getContext('2d')!
    x.font = '48px sans-serif'
    for (let i = 0; i < 16; i++) {
      for (let j = 0; j < 8; j++) {
        x.fillStyle = `hsl(${i * 22.5},80%,${j % 2 ? 45 : 65}%)`
        x.fillRect(i * 128, j * 128, 128, 128)
        x.fillStyle = '#fff'
        x.fillText(`${i},${j}`, i * 128 + 20, j * 128 + 70)
      }
    }
    return c.toDataURL('image/png').split(',')[1]!
  })
  return Buffer.from(data, 'base64')
}

/** Serves the grid as the seed banner and returns the list of requests made for it */
async function serveBanner(page: Page) {
  const body = await gridPng(page)
  const asked: string[] = []
  page.on('request', (r) => {
    if (BANNER.test(r.url())) asked.push(r.url())
  })
  await page.route(BANNER, r => r.fulfill({ contentType: 'image/png', body, headers: { 'access-control-allow-origin': '*' } }))
  return asked
}

/** Holds the viewer's chunk back until release(), so the state before the viewer can be measured */
async function holdViewer(page: Page) {
  let release!: () => void
  const gate = new Promise<void>(resolve => release = resolve)
  const state = { held: 0, release }
  await page.route(/\/_nuxt\/[^/]+\.js$/, async (route) => {
    const response = await route.fetch()
    if ((await response.text()).includes(VIEWER_MARK)) {
      state.held++
      await gate
    }
    await route.fulfill({ response })
  })
  return state
}

async function ready(page: Page) {
  await expect(viewer(page)).toBeVisible()
}

async function openViewer(page: Page) {
  const asked = await serveBanner(page)
  await page.goto(PAGE_360)
  await hydrated(page)
  await ready(page)
  await viewer(page).evaluate(e => e.scrollIntoView({ block: 'center', behavior: 'instant' }))
  return asked
}

/** A client-side visit, so the browser fetches the API (and a test can change the answer) */
async function visit(page: Page, path: string) {
  await page.goto('/games/minecraftuhc')
  await hydrated(page)
  await page.evaluate(to => window.useNuxtApp().$router.push(to), path)
  await expect(page.getByRole('main').getByRole('heading', { level: 1, name: /Seed Cup/ })).toBeVisible()
}

/** Lets the finite fade-ins and colour transitions end */
const settled = (page: Page) => page.evaluate(() => Promise.all(document.getAnimations()
  .filter(a => a.effect?.getTiming().iterations !== Infinity)
  .map(a => a.finished.catch(() => null))))

/** The picture only: the hint over it leaves on the first turn */
const shot = (l: Locator) => l.screenshot({ animations: 'disabled', style: 'canvas + p { visibility: hidden }' })

/** Share of pixels that differ between two shots, and share of near-black pixels in the second (hint strip left out) */
function compare(page: Page, a: Buffer, b: Buffer) {
  return page.evaluate(async ([one, two]) => {
    const read = async (s: string) => {
      const i = new Image()
      i.src = `data:image/png;base64,${s}`
      await i.decode()
      const c = document.createElement('canvas')
      c.width = i.width
      c.height = i.height
      const x = c.getContext('2d')!
      x.drawImage(i, 0, 0)
      return x.getImageData(0, 0, i.width, i.height)
    }
    const [p, q] = [await read(one!), await read(two!)]
    if (p.width !== q.width || p.height !== q.height) return { changed: 1, black: 0 }
    let changed = 0
    let black = 0
    let counted = 0
    // rounded corners and the focus ring live in the outer 14px
    const inside = (x: number, y: number) => x >= 14 && y >= 14 && x < q.width - 14 && y < q.height - 44
    for (let y = 0; y < p.height; y++) {
      for (let x = 0; x < p.width; x++) {
        const k = (y * p.width + x) * 4
        if ([0, 1, 2].some(n => Math.abs(p.data[k + n]! - q.data[k + n]!) > 24)) changed++
        if (!inside(x, y)) continue
        counted++
        if (Math.max(q.data[k]!, q.data[k + 1]!, q.data[k + 2]!) < 40) black++
      }
    }
    return { changed: changed / (p.width * p.height), black: black / counted }
  }, [a.toString('base64'), b.toString('base64')])
}

async function turned(page: Page, before: Buffer) {
  await expect.poll(async () => (await compare(page, before, await shot(viewer(page)))).changed).toBeGreaterThan(0.1)
}

async function press(page: Page, key: string, times: number) {
  for (let i = 0; i < times; i++) await page.keyboard.press(key)
}

async function tabToViewer(page: Page) {
  await page.getByRole('tab', { name: INFO }).focus()
  for (let i = 0; i < 5 && !await viewer(page).evaluate(e => e === document.activeElement); i++) await page.keyboard.press('Tab')
  await expect(viewer(page)).toBeFocused()
  await expect(viewer(page)).toHaveCSS('outline-style', 'solid')
  await expect(viewer(page)).toHaveCSS('outline-width', '2px')
}

test('PAN-01 SSR visit: flat picture, then the viewer', async ({ page }) => {
  const errors = watchErrors(page)
  const asked = await serveBanner(page)
  const chunk = await holdViewer(page)
  let before!: { x: number, y: number, width: number, height: number }
  let headingBefore!: number
  await test.step('the flat picture shows while the viewer is still loading', async () => {
    await page.goto(PAGE_360, { waitUntil: 'domcontentloaded' })
    await expect(flat(page)).toBeVisible()
    await expect.poll(() => flat(page).evaluate(e => (e as HTMLImageElement).naturalWidth)).toBe(2048)
    await expect.poll(() => chunk.held).toBeGreaterThan(0)
    await expect(hint(page)).toHaveCount(0)
    await expect(viewer(page)).toHaveCount(0)
    await page.evaluate(() => document.fonts.ready)
    before = (await flat(page).boundingBox())!
    headingBefore = (await title(page).boundingBox())!.y - before.y
  })
  await test.step('the viewer takes over with a hint', async () => {
    chunk.release()
    await hydrated(page)
    await ready(page)
    await expect(hint(page)).toBeVisible()
    await expect(viewer(page)).toHaveAccessibleName(FULL_NAME)
    await expect(viewer(page)).toHaveAttribute('tabindex', '0')
  })
  await test.step('nothing moved or changed size', async () => {
    const after = (await viewer(page).boundingBox())!
    expect(after.width).toBeCloseTo(before.width, 0)
    expect(after.height).toBeCloseTo(before.height, 0)
    const picture = (await flat(page).boundingBox())!
    expect((await title(page).boundingBox())!.y - picture.y).toBeCloseTo(headingBefore, 0)
    await noHScroll(page)
  })
  await test.step('Tab reaches the viewer and it shows a focus ring', () => tabToViewer(page))
  await test.step('the picture was asked for once, with no errors', async () => {
    await page.waitForLoadState('networkidle')
    expect(asked).toHaveLength(1)
    expect(errors).toEqual([])
  })
})

test('PAN-02 client-side visit: the flat picture holds the space while the viewer loads', async ({ page }) => {
  const errors = watchErrors(page)
  const asked = await serveBanner(page)
  const chunk = await holdViewer(page)
  let headingBefore!: number
  const gap = async () => (await title(page).boundingBox())!.y - (await panel(page).boundingBox())!.y
  await test.step('open the Result tab client-side: the viewer is not loaded yet', async () => {
    await visit(page, `${BASE}/${ID}?tab=result`)
    await page.waitForLoadState('networkidle')
    expect(chunk.held).toBe(0)
  })
  await test.step('on Information the flat picture shows and the heading sits below it', async () => {
    await page.getByRole('tab', { name: INFO }).click()
    await expect.poll(() => chunk.held).toBeGreaterThan(0)
    await expect(flat(page)).toBeVisible()
    await expect(title(page)).toBeVisible()
    await expect(hint(page)).toHaveCount(0)
    await page.evaluate(() => document.fonts.ready)
    await settled(page)
    headingBefore = await gap()
    expect(headingBefore).toBeGreaterThan(100)
  })
  await test.step('the viewer fills the box without moving the heading', async () => {
    chunk.release()
    await ready(page)
    await expect.poll(gap).toBeCloseTo(headingBefore, 0)
  })
  await test.step('the picture was asked for once, with no errors', async () => {
    await page.waitForLoadState('networkidle')
    expect(asked).toHaveLength(1)
    expect(errors).toEqual([])
  })
})

test('PAN-03 arrow keys turn the view and do not scroll the page', async ({ page }) => {
  await openViewer(page)
  await viewer(page).focus()
  const y = await scrollY(page)
  for (const [key, back] of [['ArrowRight', 'ArrowLeft'], ['ArrowLeft', 'ArrowRight'], ['ArrowUp', 'ArrowDown'], ['ArrowDown', 'ArrowUp']] as const) {
    await test.step(`${key} turns, ${back} turns back`, async () => {
      const start = await shot(viewer(page))
      await press(page, key, 4)
      await turned(page, start)
      await press(page, back, 4)
      await expect.poll(async () => (await compare(page, start, await shot(viewer(page)))).changed).toBeLessThan(0.01)
    })
  }
  expect(await scrollY(page)).toBe(y)
})

test('PAN-04 mouse drag turns the view; the wheel scrolls the page', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'mouse')
  await openViewer(page)
  const box = (await viewer(page).boundingBox())!
  const mid = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  await test.step('drag sideways', async () => {
    const start = await shot(viewer(page))
    await page.mouse.move(mid.x, mid.y)
    await page.mouse.down()
    await page.mouse.move(mid.x - 250, mid.y, { steps: 10 })
    await page.mouse.up()
    await turned(page, start)
  })
  await test.step('drag up and down', async () => {
    const start = await shot(viewer(page))
    await page.mouse.move(mid.x, mid.y)
    await page.mouse.down()
    await page.mouse.move(mid.x, mid.y + 150, { steps: 10 })
    await page.mouse.up()
    await turned(page, start)
  })
  await test.step('after release, moving the mouse turns nothing', async () => {
    const start = await shot(viewer(page))
    await page.mouse.move(mid.x + 200, mid.y - 50, { steps: 5 })
    expect((await compare(page, start, await shot(viewer(page)))).changed).toBeLessThan(0.001)
  })
  await test.step('the wheel over the viewer scrolls the page and leaves the view', async () => {
    const start = await shot(viewer(page))
    const y = await scrollY(page)
    await page.mouse.wheel(0, 120)
    await expect.poll(() => scrollY(page)).toBeGreaterThan(y)
    expect((await compare(page, start, await shot(viewer(page)))).changed).toBeLessThan(0.01)
  })
})

/** One finger from the middle of the viewer, in many small moves. Raw touch events: the browser's own gesture handling
 *  then honours touch-action and cancels the pointer when it pans, as on a phone.
 *  (Input.synthesizeScrollGesture does not scroll in headless Chromium, not even from a heading.) */
async function swiper(page: Page) {
  const cdp = await page.context().newCDPSession(page)
  const frame = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => resolve(null))))
  return async (dx: number, dy: number, moves = 12) => {
    const box = (await viewer(page).boundingBox())!
    const at = { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at] })
    for (let i = 1; i <= moves; i++) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: at.x + dx * i / moves, y: at.y + dy * i / moves }] })
      await frame()
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  }
}

test('PAN-05 touch: sideways turns the view, up and down scrolls the page', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'touch')
  await openViewer(page)
  const swipe = await swiper(page)
  await test.step('swipe left: the view turns, the page stays', async () => {
    const start = await shot(viewer(page))
    const y = await scrollY(page)
    await swipe(-130, 0)
    await turned(page, start)
    expect(await scrollY(page)).toBe(y)
  })
  await test.step('swipe up: the page scrolls, the view stays', async () => {
    const start = await shot(viewer(page))
    const y = await scrollY(page)
    await swipe(0, -150)
    await expect.poll(() => scrollY(page)).toBeGreaterThan(y + 50)
    expect((await compare(page, start, await shot(viewer(page)))).changed).toBeLessThan(0.01)
  })
})

test('PAN-06 the yaw wraps: a full turn and the seam, no black area', async ({ page }) => {
  await openViewer(page)
  await viewer(page).focus()
  const start = await shot(viewer(page))
  let seam!: Buffer
  await test.step('half a turn right looks at the seam, with no black', async () => {
    // 36 steps of 5 degrees
    await press(page, 'ArrowRight', 36)
    seam = await shot(viewer(page))
    const d = await compare(page, start, seam)
    expect(d.changed).toBeGreaterThan(0.1)
    expect(d.black).toBeLessThan(0.001)
  })
  await test.step('the other half comes back to the start', async () => {
    await press(page, 'ArrowRight', 36)
    expect((await compare(page, start, await shot(viewer(page)))).changed).toBeLessThan(0.01)
  })
  await test.step('half a turn left shows the same seam', async () => {
    await press(page, 'ArrowLeft', 36)
    expect((await compare(page, seam, await shot(viewer(page)))).changed).toBeLessThan(0.01)
  })
  await test.step('turning on and on keeps drawing', async () => {
    for (let i = 0; i < 6; i++) {
      const before = await shot(viewer(page))
      await press(page, 'ArrowLeft', 25)
      const d = await compare(page, before, await shot(viewer(page)))
      expect(d.changed, `turn ${i}`).toBeGreaterThan(0.1)
      expect(d.black, `turn ${i}`).toBeLessThan(0.001)
    }
  })
})

/** The flat picture alone: no hint, nothing to focus */
async function expectFlat(page: Page) {
  await expect(flat(page)).toBeVisible()
  await expect.poll(() => flat(page).evaluate(e => (e as HTMLImageElement).naturalWidth)).toBe(2048)
  await expect(hint(page)).toHaveCount(0)
  await expect(viewer(page)).toHaveCount(0)
  expect(await panel(page).locator('canvas').evaluate((c: HTMLElement) => {
    c.focus()
    return document.activeElement === c
  })).toBe(false)
}

test('PAN-07 fallback: no WebGL2, or a lost context', async ({ page }) => {
  const errors = watchErrors(page)
  await serveBanner(page)
  await test.step('a lost context goes back to the flat picture', async () => {
    await page.goto(PAGE_360)
    await hydrated(page)
    await ready(page)
    await viewer(page).evaluate(c => (c as HTMLCanvasElement).getContext('webgl2')!.getExtension('WEBGL_lose_context')!.loseContext())
    await expectFlat(page)
  })
  await page.addInitScript(() => {
    const real = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      if (type !== 'webgl2') return (real as (...a: unknown[]) => unknown).call(this, type, ...rest)
      document.documentElement.dataset.noWebgl2 = 'asked'
      return null
    } as typeof real
  })
  for (const [how, go] of [['SSR', async () => {
    await page.goto(PAGE_360)
    await hydrated(page)
  }], ['client-side', () => visit(page, PAGE_360)]] as const) {
    await test.step(`without WebGL2, ${how} visit: the flat picture stays`, async () => {
      await go()
      await expect(page.locator('html')).toHaveAttribute('data-no-webgl2', 'asked')
      await expectFlat(page)
    })
  }
  expect(errors).toEqual([])
})

test('PAN-08 fallback: a missing picture leaves no viewer and no broken image', async ({ page }) => {
  const url = (await (await get(page.request, `/api/uhc/tournaments/${ID}`)).json() as { banner: string }).banner
  const errors = watchErrors(page, url)
  await page.route(BANNER, r => r.fulfill({ status: 404, body: '', headers: { 'access-control-allow-origin': '*' } }))
  for (const [how, go] of [['SSR', async () => {
    await page.goto(PAGE_360)
    await hydrated(page)
  }], ['client-side', () => visit(page, PAGE_360)]] as const) {
    await test.step(`${how} visit`, async () => {
      await go()
      await expect(title(page)).toBeVisible()
      await expect(flat(page)).toHaveCount(0)
      await expect(panel(page).locator('canvas')).toHaveCount(0)
      await expect(hint(page)).toHaveCount(0)
      await expect(viewer(page)).toHaveCount(0)
    })
  }
  expect(errors).toEqual([])
})

test('PAN-09 leaving the tab and coming back', async ({ page }) => {
  const errors = watchErrors(page)
  const warnings: string[] = []
  page.on('console', (m) => {
    if (/WebGL context/i.test(m.text())) warnings.push(m.text())
  })
  await openViewer(page)
  // more rounds than the browser's limit of 16 live contexts
  for (let i = 0; i < 20; i++) {
    await test.step(`round ${i + 1}`, async () => {
      await page.getByRole('tab', { name: RESULT }).click()
      await expect(viewer(page)).toHaveCount(0)
      await page.getByRole('tab', { name: INFO }).click()
      await ready(page)
    })
  }
  await test.step('the last viewer still turns', async () => {
    await viewer(page).focus()
    const start = await shot(viewer(page))
    await press(page, 'ArrowRight', 6)
    await turned(page, start)
  })
  expect(errors).toEqual([])
  expect(warnings.filter(w => /too many/i.test(w))).toEqual([])
})

/** File name of the viewer's chunk: the script with the shader that a 360° page downloads */
async function viewerChunk(context: BrowserContext) {
  const page = await context.newPage()
  await serveBanner(page)
  const found = page.waitForResponse(async r => /\/_nuxt\/.*\.js$/.test(r.url()) && (await r.text()).includes(VIEWER_MARK))
  await page.goto(PAGE_360)
  const name = (await found).url().split('/').pop()!
  await page.close()
  return name
}

test('PAN-10 without a 360° banner the viewer is neither asked for nor linked', async ({ page, request, context }) => {
  const chunk = await viewerChunk(context)
  const scripts: Promise<string>[] = []
  page.on('response', (r) => {
    if (/\/_nuxt\/.*\.js$/.test(r.url())) scripts.push(r.text().then(t => t.includes(VIEWER_MARK) ? r.url() : '', () => ''))
  })
  const noViewer = async () => {
    await page.waitForLoadState('networkidle')
    await expect(page.locator(`link[href*="${chunk}"], script[src*="${chunk}"]`)).toHaveCount(0)
    await expect(page.locator('canvas[role="application"]')).toHaveCount(0)
    expect(scripts.length).toBeGreaterThan(0)
    expect((await Promise.all(scripts)).filter(Boolean)).toEqual([])
  }
  for (const path of ['/', '/games/minecraftuhc', `${BASE}/${UHC_SEED['test-muhc-2']}?tab=info`]) {
    await test.step(`${path}: server-rendered visit`, async () => {
      expect(await html(request, path)).not.toContain(chunk)
      await page.goto(path)
      await hydrated(page)
      await noViewer()
    })
  }
  await test.step('banner_360 false: the flat picture, no canvas', async () => {
    await serveBanner(page)
    await page.route(new RegExp(`/api/uhc/tournaments/${ID}$`), async (route) => {
      const response = await route.fetch()
      await route.fulfill({ response, json: { ...await response.json(), banner_360: false } })
    })
    await visit(page, PAGE_360)
    await expect(flat(page)).toBeVisible()
    await expect.poll(() => flat(page).evaluate(e => (e as HTMLImageElement).naturalWidth)).toBe(2048)
    await expect(panel(page).locator('canvas')).toHaveCount(0)
    await expect(hint(page)).toHaveCount(0)
    await noViewer()
  })
})

test('PAN-11 axe on the ready state, light and dark', async ({ page }, info) => {
  const all: { scheme: string, id: string, impact: string, count: number, example: string }[] = []
  await serveBanner(page)
  for (const scheme of ['light', 'dark'] as const) {
    await test.step(`scan (${scheme})`, async () => {
      await page.emulateMedia({ colorScheme: scheme })
      await page.goto(PAGE_360)
      await hydrated(page)
      await ready(page)
      await expect(page.locator('html')).toHaveClass(new RegExp(scheme))
      await settled(page)
      const res = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice']).analyze()
      for (const v of res.violations) all.push({ scheme, id: v.id, impact: v.impact ?? '', count: v.nodes.length, example: v.nodes[0]!.target.join(' ') })
    })
  }
  // kept with the run's artifacts: e2e/a11y-violations.json belongs to the tournament spec
  const json = JSON.stringify(all, null, 2)
  writeFileSync(info.outputPath('a11y-violations.json'), json)
  await info.attach('a11y-violations', { body: json, contentType: 'application/json' })
  expect(all.filter(v => v.impact === 'serious' || v.impact === 'critical' || /heading/.test(v.id))).toEqual([])
})

test('PAN-12 touch: only the first finger turns the view', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'touch')
  await openViewer(page)
  const cdp = await page.context().newCDPSession(page)
  const box = (await viewer(page).boundingBox())!
  const y = Math.round(box.y + box.height / 2)
  const first = { id: 1, x: Math.round(box.x + 30), y }
  const second = { id: 2, x: Math.round(box.x + box.width - 30), y }
  const touch = async (type: 'touchStart' | 'touchMove' | 'touchEnd', ...touchPoints: typeof first[]) => {
    await cdp.send('Input.dispatchTouchEvent', { type, touchPoints })
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => resolve(null))))
  }
  const changed = async (from: Buffer) => (await compare(page, from, await shot(viewer(page)))).changed
  await viewer(page).evaluate(c => c.addEventListener('pointerup', () => c.dataset.ups = `${Number(c.dataset.ups ?? 0) + 1}`))
  let start!: Buffer
  await test.step('the first finger starts a drag', async () => {
    await touch('touchStart', first)
    for (let i = 0; i < 2; i++) await touch('touchMove', Object.assign(first, { x: first.x + 20 }))
    start = await shot(viewer(page))
  })
  await test.step('a second finger lands, the first moves 1px and back: the view is where it was', async () => {
    await touch('touchStart', first, second)
    await touch('touchMove', { ...first, x: first.x + 1 }, second)
    await touch('touchMove', first, second)
    expect(await changed(start)).toBeLessThan(0.01)
  })
  await test.step('the second finger moves: nothing turns', async () => {
    await touch('touchMove', first, { ...second, x: second.x - 40 })
    await touch('touchMove', first, { ...second, x: second.x - 80 })
    expect(await changed(start)).toBeLessThan(0.01)
  })
  await test.step('the second finger lifts: the first still drags', async () => {
    // Chromium lifts just the points listed in a touchEnd
    await touch('touchEnd', second)
    await expect(viewer(page)).toHaveAttribute('data-ups', '1')
    await touch('touchMove', { ...first, x: first.x + 100 })
    await turned(page, start)
    await touch('touchEnd')
  })
})

/** Fails every download of the viewer's chunk, and counts them and the page loads */
async function blockViewer(page: Page) {
  const seen = { blocked: 0, documents: 0, crashes: [] as string[] }
  page.on('pageerror', e => seen.crashes.push(e.message))
  page.on('request', (r) => {
    if (r.resourceType() === 'document') seen.documents++
  })
  await page.route(/\/_nuxt\/[^/]+\.js$/, async (route) => {
    const response = await route.fetch()
    if (!(await response.text()).includes(VIEWER_MARK)) return route.fulfill({ response })
    seen.blocked++
    await route.abort()
  })
  return seen
}

test('PAN-13 the viewer code fails to download: the flat picture stays', async ({ page }) => {
  await serveBanner(page)
  const seen = await blockViewer(page)
  const flatPage = async () => {
    await expect.poll(() => seen.blocked).toBeGreaterThan(0)
    await page.waitForLoadState('networkidle')
    await expect(page.getByRole('main').getByRole('heading', { level: 1, name: /Seed Cup/ })).toBeVisible()
    await expect(title(page)).toBeVisible()
    await expectFlat(page)
  }
  await test.step('direct visit: no reload, no error page', async () => {
    await page.goto(PAGE_360)
    await hydrated(page)
    await flatPage()
    expect(seen.documents).toBe(1)
  })
  await test.step('tab switch', async () => {
    seen.blocked = 0
    await visit(page, `${BASE}/${ID}?tab=result`)
    await page.getByRole('tab', { name: INFO }).click()
    await flatPage()
    expect(seen.documents).toBe(2)
  })
  expect(seen.crashes).toEqual([])
})

test('PAN-14 the hint leaves after the first turn and stays away', async ({ page }, info) => {
  await openViewer(page)
  await test.step('on a phone it covers at most half the banner', async () => {
    await expect(hint(page)).toBeVisible()
    if (info.project.name !== 'phone') return
    expect((await hint(page).boundingBox())!.width).toBeLessThanOrEqual((await viewer(page).boundingBox())!.width / 2)
  })
  await test.step('a press without a move and other keys leave it', async () => {
    await viewer(page).click()
    await press(page, 'Shift', 1)
    await expect(hint(page)).toBeVisible()
  })
  await test.step('an arrow key removes it, and nothing moves', async () => {
    const before = await viewer(page).boundingBox()
    await press(page, 'ArrowRight', 1)
    await expect(hint(page)).toHaveCount(0)
    expect(await viewer(page).boundingBox()).toEqual(before)
  })
  await test.step('it does not come back with the tab', async () => {
    await page.getByRole('tab', { name: RESULT }).click()
    await page.getByRole('tab', { name: INFO }).click()
    await ready(page)
    await expect(hint(page)).toHaveCount(0)
  })
  await test.step('after a reload, a drag removes it too', async () => {
    await page.reload()
    await hydrated(page)
    await expect(hint(page)).toBeVisible()
    await viewer(page).evaluate(e => e.scrollIntoView({ block: 'center', behavior: 'instant' }))
    const box = (await viewer(page).boundingBox())!
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.down()
    await page.mouse.move(box.x + 20, box.y + box.height / 2, { steps: 5 })
    await page.mouse.up()
    await expect(hint(page)).toHaveCount(0)
  })
})

/** A swipe that the browser takes as a scroll: the view and the hint are left as they were */
async function scrollsOnly(page: Page, swipe: Awaited<ReturnType<typeof swiper>>, dx: number, dy: number) {
  const start = await shot(viewer(page))
  const y = await scrollY(page)
  await swipe(dx, dy, 50)
  await expect.poll(() => scrollY(page)).toBeGreaterThan(y + 50)
  expect((await compare(page, start, await shot(viewer(page)))).changed).toBeLessThan(0.01)
  await expect(hint(page)).toBeVisible()
}

test('PAN-15 touch: a slanted scroll swipe leaves view and hint, a sideways one turns', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'touch')
  await openViewer(page)
  const swipe = await swiper(page)
  await test.step('mostly up, slanted: the page scrolls, the view and the hint stay', () => scrollsOnly(page, swipe, -30, -150))
  await viewer(page).evaluate(e => e.scrollIntoView({ block: 'center', behavior: 'instant' }))
  await test.step('the move that shows it is sideways does not jump the view', async () => {
    const start = await shot(viewer(page))
    await swipe(-24, 3, 1)
    expect((await compare(page, start, await shot(viewer(page)))).changed).toBeLessThan(0.01)
    await expect(hint(page)).toBeVisible()
  })
  await test.step('mostly sideways, slanted: the view turns, the page stays, the hint leaves', async () => {
    const start = await shot(viewer(page))
    const y = await scrollY(page)
    await swipe(-130, -30, 50)
    await turned(page, start)
    expect(await scrollY(page)).toBe(y)
    await expect(hint(page)).toHaveCount(0)
  })
})
