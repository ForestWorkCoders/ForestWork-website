// Advancement tree card under the SMP figures on the profile Minecraft tab (WL20 part 2). Date: 2026-12-28.
// Dev URL: BASE_URL from `pnpm e2e:local` (local production build + local Supabase stack with the invented seed; never prod).
// Why a write spec, although it writes nothing: it needs the invented seed (80_smp.sql), so it must not run on a deployed site.
// Scenarios: MCA-01 nothing of the tree, unlocks or icons requested before the card is on screen; MCA-02 season switch;
//   MCA-03 account switch and a late answer; MCA-04 tabs, totals, frames; MCA-05 detail panel (date in UTC+8, players,
//   Hidden, empty texts); MCA-06 search, filter, match count; MCA-07 zoom out; MCA-08 keyboard; MCA-09 mouse drag;
//   MCA-10 phone tap; MCA-11 375px width and 44px targets; MCA-12 error and retry; MCA-13 missing icon; MCA-14 footer
//   credits; MCA-15 axe light and dark; MCA-16 reduced motion; MCA-17 struck words in a title; MCA-18
//   finished (gold) tabs; MCA-19 15 tabs, wide and narrow, 1024, keyboard focus ring, axe.
// Every **/minecraft-icons/** request is answered here (generated WebP, or 404): no bucket is ever reached, and no icon
// file is in the repo. mc-heads.net and textures.minecraft.net get a 404 (the skin is not under test).
// Projects: desktop and phone (Pixel 7). axe results are attached to the test.
import AxeBuilder from '@axe-core/playwright'
import sharp from 'sharp'
import type { Locator, Page, Request } from '@playwright/test'
import { test, expect } from './write-fixtures'
import { MEMBERS } from './session'
import { hydrated, noHScroll } from './helpers'

const EMBER = `/profiles/${MEMBERS.ember.id}?tab=minecraft`
/** What the card may ask for */
const CARD_REQUEST = /\/api\/smp\/|\/minecraft\/unlocks|\/minecraft-icons\//

// The 3D skin is drawn without a graphics card here. At the Pixel 7's 2.625 it has 7 times the pixels and times out on CI.
test.use({ deviceScaleFactor: 1 })

test.describe('profile advancement tree (needs the local seed)', () => {
  let icon: Buffer
  test.beforeAll(async () => {
    icon = await sharp({ create: { width: 16, height: 16, channels: 4, background: '#d97706' } }).webp().toBuffer()
  })

  test.beforeEach(async ({ page }) => {
    await page.route('**/minecraft-icons/**', route => route.fulfill({ status: 200, contentType: 'image/webp', body: icon }))
    await page.route(/^https:\/\/(mc-heads\.net|textures\.minecraft\.net)\//, route => route.fulfill({ status: 404 }))
  })

  const card = (page: Page) => page.getByTestId('advancements')
  const total = (page: Page) => page.getByTestId('advancements-total')
  const tabs = (page: Page) => page.getByTestId('advancement-tabs').getByRole('button')
  const tree = (page: Page) => page.getByTestId('advancement-tree')
  const nodes = (page: Page) => tree(page).getByRole('button')
  const node = (page: Page, zh: string) => tree(page).getByRole('button', { name: new RegExp(`^${zh},`) })
  const detail = (page: Page) => page.getByTestId('advancement-detail')
  const title = (page: Page) => detail(page).getByRole('heading', { level: 3 })
  /** The value next to one label of the detail panel */
  const fact = (page: Page, label: string) => detail(page).locator('dt', { hasText: label }).locator('+ dd')
  const search = (page: Page) => card(page).getByRole('searchbox', { name: '搜尋進度 · Search advancements' })
  const filter = (page: Page, name: '全部 · All' | '已達成 · Earned' | '未達成 · Missing') =>
    card(page).getByRole('group', { name: '篩選 · Filter' }).getByRole('button', { name })
  const zoomOut = (page: Page) => card(page).getByRole('button', { name: '縮小總覽 · Zoom out' })
  const matchCount = (page: Page) => page.getByTestId('advancement-matches')
  const season = (page: Page, n: number) => page.getByTestId('minecraft-season-switch').getByRole('button', { name: new RegExp(`S${n}`) })
  const account = (page: Page, name: string) => page.getByTestId('minecraft-account-switch').getByRole('button', { name })

  async function open(page: Page) {
    await page.goto(EMBER)
    await hydrated(page)
  }
  async function showCard(page: Page) {
    await card(page).scrollIntoViewIfNeeded()
    await expect(search(page)).toBeVisible()
  }
  async function openCard(page: Page) {
    await open(page)
    await showCard(page)
  }
  const size = async (target: Locator) => (await target.boundingBox())!

  /** No serious or critical axe violation inside the card; every violation is attached */
  async function axeCard(page: Page, name: string) {
    // At rest: no hover left from the last click, and its colour transition over
    await page.mouse.move(0, 0)
    await expect.poll(() => card(page).evaluate(el => el.getAnimations({ subtree: true }).filter(a => a instanceof CSSTransition).length)).toBe(0)
    const res = await new AxeBuilder({ page }).include('[data-testid="advancements"]').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
    await test.info().attach(`axe-advancements-${name}.json`, { body: JSON.stringify(res.violations, null, 2), contentType: 'application/json' })
    const bad = res.violations.filter(v => v.impact === 'serious' || v.impact === 'critical')
    expect.soft(bad.map(v => `${v.id} x${v.nodes.length}: ${v.nodes.map(n => `${n.target.join(' ')} [${n.any[0]?.message}]`).join(' | ')}`), name).toEqual([])
  }

  test('MCA-01 no tree, unlocks or icon is requested until the card is on screen', async ({ page }) => {
    const asked: string[] = []
    page.on('request', (r) => {
      if (CARD_REQUEST.test(r.url())) asked.push(new URL(r.url()).pathname)
    })

    await test.step('Open the Minecraft tab and leave the card below the screen', async () => {
      await open(page)
      await expect(card(page)).toBeAttached()
      await page.waitForLoadState('networkidle')
      await expect(card(page)).not.toBeInViewport()
      expect(asked).toEqual([])
    })
    await test.step('Scroll to the card: tree, unlocks and icons are fetched', async () => {
      await showCard(page)
      await expect(total(page)).toHaveText('5 / 9')
      await expect.poll(() => asked.some(p => p.includes('/minecraft-icons/'))).toBe(true)
      expect(asked).toContain('/api/smp/3/advancements')
      expect(asked).toContain(`/api/members/${MEMBERS.ember.id}/minecraft/unlocks`)
    })
  })

  test('MCA-02 the card follows the season switch', async ({ page }) => {
    await openCard(page)
    await expect(total(page)).toHaveText('5 / 9')

    await test.step('Pick a tab, a node and a search on season 3', async () => {
      await tabs(page).filter({ hasText: 'Test Building' }).click()
      await search(page).fill('roof')
    })
    await test.step('Switch to season 1: its own tree, totals and no leftover picks', async () => {
      await season(page, 1).click()
      await showCard(page)
      await expect(total(page)).toHaveText('2 / 3')
      await expect(tabs(page)).toHaveText([/種子起點\s*Seed Start\s*2 \/ 3/])
      await expect(nodes(page)).toHaveCount(3)
      await expect(search(page)).toHaveValue('')
      await expect(title(page)).toHaveText('種子起點')
      await expect(fact(page, 'Earned on')).toHaveText('2021年9月11日')
    })
    await test.step('Back to season 3', async () => {
      await season(page, 3).click()
      await showCard(page)
      await expect(total(page)).toHaveText('5 / 9')
      await expect(tabs(page)).toHaveCount(3)
    })
  })

  test('MCA-03 the card follows the account switch, and a late answer lands nowhere', async ({ page }) => {
    let release = () => {}
    const held = new Promise<void>(resolve => (release = resolve))
    await page.route(u => u.pathname.endsWith('/minecraft/unlocks') && u.searchParams.get('season') === '3', async (route) => {
      await held
      await route.continue().catch(() => {}) // the page may have cancelled it
    })
    await open(page)
    let held3: Request

    await test.step('Season 3 unlocks are held back: the card shows no figures yet', async () => {
      const asked = page.waitForRequest(/unlocks\?.*season=3/)
      await card(page).scrollIntoViewIfNeeded()
      held3 = await asked
      await expect(page.getByTestId('advancements-skeleton')).toBeVisible()
      await expect(total(page)).toHaveCount(0)
    })
    await test.step('Switch to season 2, then let the season 3 answer arrive', async () => {
      // The old card may cancel its request or let it finish: wait for either
      const over = (r: Request) => r === held3
      const settled = Promise.race([page.waitForEvent('requestfinished', over), page.waitForEvent('requestfailed', over)])
      await season(page, 2).click()
      await showCard(page)
      await expect(total(page)).toHaveText('1 / 2')
      release()
      await settled
      await expect(total(page)).toHaveText('1 / 2')
      await expect(tabs(page)).toHaveCount(1)
      await expect(node(page, '種子起點')).toHaveAccessibleName(/已達成 Earned/)
      await expect(node(page, '種子烘焙師')).toHaveAccessibleName(/未達成 Not earned/)
    })
    await test.step('Switch to the second account, same season: the earned nodes are its own', async () => {
      await account(page, 'EmberAlt').click()
      await showCard(page)
      await expect(node(page, '種子烘焙師')).toHaveAccessibleName(/已達成 Earned/)
      await expect(node(page, '種子起點')).toHaveAccessibleName(/未達成 Not earned/)
      await expect(total(page)).toHaveText('1 / 2')
      await expect(fact(page, 'Earned on')).toHaveText('–')
    })
  })

  test('MCA-04 tabs in order with earned / total, and the three frames', async ({ page }) => {
    await openCard(page)
    await test.step('Tabs: mining, building, then the unknown ones; no overview tab', async () => {
      await expect(tabs(page)).toHaveText([
        /測試挖掘\s*Test Digging\s*2 \/ 4/,
        /測試建築\s*Test Building\s*1 \/ 2/,
        /種子起點\s*Seed Start\s*2 \/ 2/
      ])
      // The header counts the hidden overview node too: 9, while the tabs add up to 4 + 2 + 2 = 8
      await expect(total(page)).toHaveText('5 / 9')
      await expect(tabs(page).first()).toHaveAttribute('aria-pressed', 'true')
    })
    await test.step('Task, goal and challenge nodes each draw their own frame', async () => {
      await expect(nodes(page)).toHaveCount(4)
      for (const [zh, shape, label] of [['測試挖掘', 'rect', '任務 · Task'], ['測試深處', 'circle', '目標 · Goal'], ['測試祕密', 'polygon', '挑戰 · Challenge']] as const) {
        await expect(node(page, zh).locator(`svg ${shape}`)).toHaveCount(1)
        await expect(node(page, zh)).toHaveAccessibleName(new RegExp(label))
      }
      await expect(card(page).getByRole('list', { name: '圖例 · Legend' }).getByRole('listitem'))
        .toHaveText(['任務 · Task', '目標 · Goal', '挑戰 · Challenge', '已達成 · Earned', '未達成 · Missing'])
    })
    await test.step('Another tab shows its own nodes and selects its root', async () => {
      await tabs(page).filter({ hasText: 'Test Building' }).click()
      await expect(nodes(page)).toHaveCount(2)
      await expect(title(page)).toHaveText('測試建築')
    })
  })

  test.describe('in a time zone far from Taiwan', () => {
    test.use({ timezoneId: 'America/Los_Angeles' })

    test('MCA-05 a selected node shows its texts, state, date in UTC+8 and players', async ({ page }) => {
      await openCard(page)
      await test.step('The root is selected first', async () => {
        await expect(title(page)).toHaveText('測試挖掘')
        await expect(node(page, '測試挖掘')).toHaveAttribute('aria-current', 'true')
        await expect(fact(page, 'Players')).toHaveText('2 / 2')
      })
      await test.step('An unlock at 20:00 UTC is dated the next day', async () => {
        await node(page, '測試深處').click()
        await expect(title(page)).toHaveText('測試深處')
        await expect(detail(page).getByRole('paragraph')).toHaveText(['Deeper Test', '虛構的目標', 'Invented goal'])
        await expect(detail(page)).toContainText('目標 · Goal')
        await expect(detail(page)).toContainText('已達成 · Earned')
        await expect(fact(page, 'Earned on')).toHaveText('2023年10月11日')
        await expect(fact(page, 'Players')).toHaveText('1 / 2')
        await expect(detail(page).getByText('Hidden · 隱藏')).toHaveCount(0)
      })
      await test.step('The hidden challenge carries the Hidden pill and no date', async () => {
        await node(page, '測試祕密').click()
        await expect(detail(page).getByText('Hidden · 隱藏')).toBeVisible()
        await expect(detail(page)).toContainText('未達成 · Not earned')
        await expect(fact(page, 'Earned on')).toHaveText('–')
        await expect(fact(page, 'Players')).toHaveText('0 / 2')
      })
      await test.step('Missing descriptions and titles leave no empty line', async () => {
        await node(page, '測試寶石').click()
        await expect(detail(page).getByRole('paragraph')).toHaveText(['Shiny Test', 'Invented side branch'])
        await tabs(page).filter({ hasText: 'Test Building' }).click()
        await expect(detail(page).getByRole('paragraph')).toHaveText(['Test Building'])
        await nodes(page).filter({ hasText: 'Test Roof' }).click()
        await expect(title(page)).toHaveText('Test Roof')
        await expect(detail(page).getByRole('paragraph')).toHaveText(['Invented roof'])
      })
    })
  })

  test('MCA-06 search in Chinese and English, the filter and the match count', async ({ page }) => {
    await openCard(page)
    const dimmed = async (lit: string[]) => {
      for (const zh of ['測試挖掘', '測試深處', '測試寶石', '測試祕密']) await expect(node(page, zh)).toHaveCSS('opacity', lit.includes(zh) ? '1' : '0.15')
    }
    await expect(matchCount(page)).toHaveText('')

    await test.step('Search a Chinese title', async () => {
      await search(page).fill('寶石')
      await expect(matchCount(page)).toHaveText('符合 1 項 · 1 matches')
      await dimmed(['測試寶石'])
    })
    await test.step('Search an English title, any case, with spaces around', async () => {
      await search(page).fill('  SECRET ')
      await expect(matchCount(page)).toHaveText('符合 1 項 · 1 matches')
      await dimmed(['測試祕密'])
    })
    await test.step('Earned and Missing narrow the tree; All clears the count', async () => {
      await search(page).fill('')
      await filter(page, '已達成 · Earned').click()
      await expect(filter(page, '已達成 · Earned')).toHaveAttribute('aria-pressed', 'true')
      await expect(matchCount(page)).toHaveText('符合 2 項 · 2 matches')
      await dimmed(['測試挖掘', '測試深處'])
      await filter(page, '未達成 · Missing').click()
      await expect(matchCount(page)).toHaveText('符合 2 項 · 2 matches')
      await dimmed(['測試寶石', '測試祕密'])
      await search(page).fill('digging')
      await expect(matchCount(page)).toHaveText('符合 0 項 · 0 matches')
      await dimmed([])
      await search(page).fill('')
      await filter(page, '全部 · All').click()
      await expect(matchCount(page)).toHaveText('')
      await dimmed(['測試挖掘', '測試深處', '測試寶石', '測試祕密'])
    })
  })

  test('MCA-07 zoom out halves the tree and keeps every node at least 44 by 44', async ({ page }) => {
    await openCard(page)
    const before = await size(node(page, '測試挖掘'))
    await zoomOut(page).click()
    await expect(zoomOut(page)).toHaveAttribute('aria-pressed', 'true')
    await expect.poll(async () => (await size(node(page, '測試挖掘'))).width).toBeLessThan(before.width * 0.6)
    await expect(node(page, '測試挖掘').getByText('測試挖掘')).toBeHidden()
    for (const button of await nodes(page).all()) {
      const box = await size(button)
      expect(box.width).toBeGreaterThanOrEqual(44)
      expect(box.height).toBeGreaterThanOrEqual(44)
    }
    await node(page, '測試寶石').click()
    await expect(title(page)).toHaveText('測試寶石')

    await zoomOut(page).click()
    await expect.poll(async () => (await size(node(page, '測試挖掘'))).width).toBeCloseTo(before.width, 0)
  })

  test('MCA-08 keyboard: one tab stop, arrows, Home, End, Enter and Space', async ({ page, isMobile }) => {
    test.skip(isMobile, 'keyboard: desktop project only')
    await openCard(page)
    const focused = (zh: string) => expect(node(page, zh)).toBeFocused()
    const press = async (key: string, expected: string) => {
      await page.keyboard.press(key)
      await focused(expected)
    }

    await test.step('Tab from the zoom button lands on the selected node, the only tab stop', async () => {
      await expect(tree(page).locator('button[tabindex="0"]')).toHaveCount(1)
      await zoomOut(page).focus()
      await press('Tab', '測試挖掘')
    })
    await test.step('Arrows move the focus without selecting', async () => {
      await press('ArrowRight', '測試深處')
      await press('ArrowDown', '測試寶石')
      await press('ArrowUp', '測試深處')
      await press('ArrowRight', '測試祕密')
      await press('ArrowRight', '測試祕密') // nowhere further
      await press('ArrowLeft', '測試深處')
      await expect(title(page)).toHaveText('測試挖掘')
    })
    await test.step('Home and End jump to the first and last node', async () => {
      await press('Home', '測試挖掘')
      await press('End', '測試祕密')
    })
    await test.step('Enter and Space select the focused node', async () => {
      await page.keyboard.press('Enter')
      await expect(title(page)).toHaveText('測試祕密')
      await expect(node(page, '測試祕密')).toHaveAttribute('aria-current', 'true')
      await press('Home', '測試挖掘')
      await page.keyboard.press('Space')
      await expect(title(page)).toHaveText('測試挖掘')
    })
    await test.step('One Tab leaves the tree, Shift+Tab returns to the same node', async () => {
      await press('End', '測試祕密')
      await expect(tree(page).locator('button[tabindex="0"]')).toHaveCount(1)
      await page.keyboard.press('Tab')
      await expect(tree(page).locator('button:focus')).toHaveCount(0)
      await press('Shift+Tab', '測試祕密')
    })
    await test.step('While filtering, the tab stop is the first match', async () => {
      await search(page).fill('shiny')
      await expect(node(page, '測試寶石')).toHaveAttribute('tabindex', '0')
      await expect(tree(page).locator('button[tabindex="0"]')).toHaveCount(1)
    })
  })

  test('MCA-09 dragging with the mouse pans the tree without selecting', async ({ page, isMobile }) => {
    test.skip(isMobile, 'mouse drag: desktop project only')
    // The seed trees fit the box: add a long invented chain so there is something to pan
    await page.route('**/api/smp/3/advancements', async (route) => {
      const response = await route.fetch()
      const body = await response.json()
      const root = body.nodes.find((n: { id: string }) => n.id === 'test:mining/root')
      for (let i = 1; i <= 14; i++) body.nodes.push({ ...root, id: `test:mining/zz${String(i).padStart(2, '0')}`, parent: i === 1 ? 'test:mining/secret' : `test:mining/zz${String(i - 1).padStart(2, '0')}`, title_zh: `測試鏈${i}`, title_en: `Chain ${i}` })
      await route.fulfill({ response, json: body })
    })
    await openCard(page)
    await tree(page).scrollIntoViewIfNeeded()
    const scrolled = () => tree(page).evaluate(el => el.scrollLeft)
    expect(await scrolled()).toBe(0)

    const start = await size(node(page, '測試深處'))
    const [x, y] = [start.x + start.width / 2, start.y + start.height / 2]
    await test.step('Press on a node and drag 120px to the left', async () => {
      await page.mouse.move(x, y)
      await page.mouse.down()
      await page.mouse.move(x - 120, y, { steps: 8 })
      await page.mouse.up()
      await expect.poll(scrolled).toBeCloseTo(120, -1)
      await expect(title(page)).toHaveText('測試挖掘')
      await expect(node(page, '測試挖掘')).toHaveAttribute('aria-current', 'true')
    })
    await test.step('A plain click afterwards still selects', async () => {
      await node(page, '測試深處').click()
      await expect(title(page)).toHaveText('測試深處')
    })
  })

  test('MCA-10 phone: a tap on a node brings its details into view', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'phone project only')
    await openCard(page)
    await tree(page).evaluate(el => el.scrollIntoView({ block: 'end' }))
    await expect(title(page)).not.toBeInViewport()

    await node(page, '測試深處').tap()
    await expect(title(page)).toHaveText('測試深處')
    await expect(detail(page)).toBeInViewport({ ratio: 0.95 })
    await noHScroll(page)
  })

  test('MCA-11 at 375px the page does not scroll sideways and the tree controls are 44px', async ({ page, isMobile }) => {
    await page.setViewportSize({ width: 375, height: 800 })
    await openCard(page)
    await expect(total(page)).toHaveText('5 / 9')
    await noHScroll(page)
    // The filters and Zoom out grow for a touch pointer, not for a narrow window
    const touch = isMobile ? [filter(page, '全部 · All'), filter(page, '已達成 · Earned'), filter(page, '未達成 · Missing'), zoomOut(page)] : []
    const targets = [...await tabs(page).all(), ...touch, ...await nodes(page).all()]
    for (const target of targets) {
      const box = await size(target)
      expect(box.height, await target.innerText()).toBeGreaterThanOrEqual(44)
      expect(box.width, await target.innerText()).toBeGreaterThanOrEqual(44)
    }
    await zoomOut(page).click()
    await expect(zoomOut(page)).toHaveAttribute('aria-pressed', 'true')
    for (const target of await nodes(page).all()) {
      const box = await size(target)
      expect(box.width).toBeGreaterThanOrEqual(44)
      expect(box.height).toBeGreaterThanOrEqual(44)
    }
    await noHScroll(page)
  })

  test('MCA-11b the search field is at least 44px high on touch at 375px', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'touch: phone project only')
    await page.setViewportSize({ width: 375, height: 800 })
    await openCard(page)
    expect((await size(search(page))).height).toBeGreaterThanOrEqual(44)
  })

  test('MCA-11c the retry button is at least 44px high on touch at 375px', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'touch: phone project only')
    await page.setViewportSize({ width: 375, height: 800 })
    await page.route('**/api/smp/**', route => route.fulfill({ status: 500, json: {} }))
    await open(page)
    await card(page).scrollIntoViewIfNeeded()
    expect((await size(card(page).getByRole('button', { name: '重試 · Retry' }))).height).toBeGreaterThanOrEqual(44)
  })

  for (const broken of ['advancements', 'unlocks'] as const) {
    test(`MCA-12 a failed ${broken} request shows an alert, and retry loads the card`, async ({ page }) => {
      let fail = true
      await page.route(u => u.pathname.endsWith(`/${broken}`) && u.pathname.startsWith('/api/'), route => fail ? route.fulfill({ status: 500, json: {} }) : route.fallback())
      await open(page)
      await card(page).scrollIntoViewIfNeeded()
      const alert = card(page).getByRole('alert')
      await expect(alert).toContainText('無法載入進度 · Could not load the advancements')
      await expect(tree(page)).toHaveCount(0)
      await axeCard(page, `error-${broken}`)

      fail = false
      await alert.getByRole('button', { name: '重試 · Retry' }).click()
      await expect(total(page)).toHaveText('5 / 9')
      await expect(tree(page)).toBeVisible()
      await expect(alert).toHaveCount(0)
    })
  }

  test('MCA-13 an icon that fails to load becomes a neutral square, never a broken image', async ({ page }) => {
    await page.route('**/minecraft-icons/**/emerald.webp', route => route.fulfill({ status: 404 }))
    await openCard(page)
    await tree(page).scrollIntoViewIfNeeded()
    await expect(node(page, '測試寶石').locator('img')).toHaveCount(0)
    await expect(node(page, '測試寶石').locator('svg + span[aria-hidden="true"]')).toBeVisible()
    await node(page, '測試寶石').click()
    await expect(detail(page).locator('img')).toHaveCount(0)
    await expect(detail(page).locator('svg + span[aria-hidden="true"]')).toBeVisible()
    await expect.poll(() => card(page).locator('img').evaluateAll(l => l.length > 0 && l.every(i => (i as HTMLImageElement).complete && (i as HTMLImageElement).naturalWidth > 0))).toBe(true)

    await node(page, '測試深處').click()
    await expect(detail(page).locator('img')).toHaveCount(1)
  })

  test('MCA-14 the footer credits the translation and the icons', async ({ page }) => {
    await openCard(page)
    const footer = page.getByTestId('minecraft-footer')
    await expect(footer).toContainText('繁體中文 · Traditional Chinese: TorchGod')
    await expect(footer).toContainText('圖示 · Icons: ccvaults')
  })

  for (const colorScheme of ['light', 'dark'] as const) {
    test.describe(colorScheme, () => {
      test.use({ colorScheme })

      test(`MCA-15 axe serious/critical on the card (${colorScheme})`, async ({ page }) => {
        await openCard(page)
        // The finished (gold) Seed Start tab is in view: resting here, selected below. Checked before the node click,
        // which scrolls the page on a phone; only the page is scrolled here, not the tab row sideways
        await page.getByTestId('advancement-tabs').evaluate(el => el.scrollIntoView({ block: 'start', behavior: 'instant' }))
        await expect(tabs(page).filter({ hasText: 'Seed Start' })).toBeInViewport()
        await tree(page).scrollIntoViewIfNeeded()
        await node(page, '測試祕密').click()
        await expect(title(page)).toHaveText('測試祕密')
        await axeCard(page, `${colorScheme}-resting`)

        await search(page).fill('test')
        await filter(page, '已達成 · Earned').click()
        await expect(matchCount(page)).toHaveText('符合 2 項 · 2 matches')
        await expect(node(page, '測試寶石')).toHaveCSS('opacity', '0.15')
        await axeCard(page, `${colorScheme}-filtered`)

        await zoomOut(page).click()
        await expect(zoomOut(page)).toHaveAttribute('aria-pressed', 'true')
        await axeCard(page, `${colorScheme}-zoomed`)

        await tabs(page).filter({ hasText: 'Seed Start' }).click()
        await expect(tabs(page).filter({ hasText: 'Seed Start' })).toHaveAttribute('aria-pressed', 'true')
        await axeCard(page, `${colorScheme}-gold-selected`)
      })
    })
  }

  // MCA-15 scans at rest; this one with the pointer on a pressed button
  test('MCA-15b a hovered pressed button keeps 4.5:1 contrast', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' })
    await openCard(page)
    for (const button of [filter(page, '已達成 · Earned'), zoomOut(page)]) {
      await button.click() // the pointer stays on it
      await expect(button).toHaveAttribute('aria-pressed', 'true')
      await expect.poll(() => card(page).evaluate(el => el.getAnimations({ subtree: true }).filter(a => a instanceof CSSTransition).length)).toBe(0)
      const res = await new AxeBuilder({ page }).include('[data-testid="advancements"]').withRules(['color-contrast']).analyze()
      expect(res.violations).toEqual([])
    }
  })

  for (const reducedMotion of ['reduce', 'no-preference'] as const) {
    test(`MCA-16 scrolling and fading follow the motion preference (${reducedMotion})`, async ({ page, isMobile }) => {
      // Records how every scripted scroll was asked to move
      await page.addInitScript(() => {
        const seen: string[] = ((window as unknown as { __scrolls: string[] }).__scrolls = [])
        for (const name of ['scrollTo', 'scrollIntoView'] as const) {
          const original = Element.prototype[name] as (...args: unknown[]) => void
          Element.prototype[name] = function (this: Element, ...args: unknown[]) {
            const behavior = (args[0] as ScrollToOptions | undefined)?.behavior
            if (behavior && this.closest('[data-testid="advancements"]')) seen.push(`${name}:${behavior}`)
            original.apply(this, args)
          } as never
        }
      })
      await page.emulateMedia({ reducedMotion })
      await openCard(page)
      await page.evaluate(() => ((window as unknown as { __scrolls: string[] }).__scrolls.length = 0))
      const how = reducedMotion === 'reduce' ? 'auto' : 'smooth'
      const scrolls = () => page.evaluate(() => (window as unknown as { __scrolls: string[] }).__scrolls)

      await search(page).fill('secret')
      await expect.poll(scrolls).toContain(`scrollTo:${how}`)
      if (isMobile) {
        await node(page, '測試祕密').tap()
        await expect.poll(scrolls).toContain(`scrollIntoView:${how}`)
      }
      await expect(node(page, '測試挖掘')).toHaveCSS('transition-duration', reducedMotion === 'reduce' ? '0s' : '0.15s')
      expect((await scrolls()).filter(s => !s.endsWith(`:${how}`) && !s.endsWith(':auto'))).toEqual([])
    })
  }

  test('MCA-18 a finished tab is gold with a check and says so; selected differs from unselected', async ({ page }) => {
    await openCard(page)
    const done = tabs(page).filter({ hasText: 'Seed Start' })
    const check = (tab: Locator) => tab.getByTestId('advancement-tab-done')
    await expect(done).toHaveAccessibleName(/已完成 · Completed/)
    await expect(check(done)).toBeVisible()
    for (const name of ['Test Digging', 'Test Building']) {
      const other = tabs(page).filter({ hasText: name })
      await expect(other).not.toHaveAccessibleName(/Completed/)
      await expect(check(other)).toHaveCount(0)
    }

    const look = () => done.evaluate(el => [getComputedStyle(el).borderTopColor, getComputedStyle(el).boxShadow])
    const resting = await look()
    await done.click()
    await expect(done).toHaveAttribute('aria-pressed', 'true')
    await page.mouse.move(0, 0)
    await expect.poll(async () => (await look())[1]).not.toBe(resting[1])
    expect((await look())[0]).toBe(resting[0]) // still gold
  })

  test('MCA-19 15 tabs: 8 columns at 1280 and 1264, two scrolling rows at 375, no text cut off', async ({ page, isMobile }) => {
    test.skip(isMobile, 'sets every width itself, so one project is enough')
    // The real 15 titles are not seeded: add 12 tabs to the seed's 3, the longest label among them
    await page.route('**/api/smp/3/advancements', async (route) => {
      const response = await route.fetch()
      const body = await response.json()
      const root = body.nodes.find((n: { id: string }) => n.id === 'test:mining/root')
      for (let i = 1; i <= 12; i++) body.nodes.push({ ...root, id: `test:extra${i}/root`, tab: `test:extra${i}`, parent: null, title_zh: '超級挑戰', title_en: 'Super Challenges' })
      await route.fulfill({ response, json: body })
    })
    const row = page.getByTestId('advancement-tabs')
    const overflow = () => row.evaluate(el => el.scrollWidth - el.clientWidth)
    const cut = () => row.locator('span').evaluateAll(l => l.filter(s => s.clientWidth > 1 && s.scrollWidth > s.clientWidth).map(s => s.textContent))
    // A tab whose text runs past its own padding
    const spills = () => tabs(page).evaluateAll(l => l.filter(b => b.lastElementChild!.getBoundingClientRect().right > b.getBoundingClientRect().right - parseFloat(getComputedStyle(b).borderRightWidth) - parseFloat(getComputedStyle(b).paddingRight) + 0.5).map(b => b.textContent))
    const rows = () => tabs(page).evaluateAll(l => new Set(l.map(b => Math.round(b.getBoundingClientRect().top))).size)

    await page.setViewportSize({ width: 1280, height: 900 })
    await openCard(page)
    await expect(tabs(page)).toHaveCount(15)
    await page.evaluate(() => document.fonts.ready)
    // At 1264 the card is 1200px (75rem), the switch width
    for (const width of [1280, 1264]) {
      await page.setViewportSize({ width, height: 900 })
      await expect(row).toHaveCSS('grid-auto-flow', 'row')
      expect(await overflow()).toBe(0)
      expect(await cut()).toEqual([])
      expect(await spills()).toEqual([])
    }

    /** The focus ring is drawn inside the button, so the scrolling row cannot cut it */
    const ringOnFirstTab = async () => {
      await tabs(page).nth(1).focus()
      await page.keyboard.press('Shift+Tab')
      await expect(tabs(page).first()).toBeFocused()
      await expect(tabs(page).first()).toHaveCSS('outline-style', 'solid')
      await expect(tabs(page).first()).toHaveCSS('outline-offset', '-2px')
      await expect(tabs(page).first()).toBeInViewport({ ratio: 1 })
    }
    await test.step('Keyboard focus draws an inset ring at 1264', ringOnFirstTab)
    await test.step('No serious or critical axe violation with 15 tabs', () => axeCard(page, '15-tabs'))
    await test.step('At 1024 the two rows scroll sideways, the page does not', async () => {
      await page.setViewportSize({ width: 1024, height: 800 })
      await expect(row).toHaveCSS('grid-auto-flow', 'column')
      expect(await rows()).toBe(2)
      expect(await overflow()).toBeGreaterThan(0)
      expect(await cut()).toEqual([])
      await noHScroll(page)
    })

    await page.setViewportSize({ width: 375, height: 800 })
    await expect(row).toHaveCSS('grid-auto-flow', 'column')
    expect(await rows()).toBe(2)
    expect(await overflow()).toBeGreaterThan(0)
    expect(await cut()).toEqual([])
    expect(await spills()).toEqual([])
    await noHScroll(page)
    await test.step('Keyboard focus draws an inset ring at 375', ringOnFirstTab)
  })

  test('MCA-17 a title with struck words shows <s>, never a code, and both words are searchable', async ({ page }) => {
    // The seed's struck title is on the overview node, which has no tab: give it to the mining root
    await page.route('**/api/smp/3/advancements', async (route) => {
      const response = await route.fetch()
      const body = await response.json()
      const mining = body.nodes.find((n: { id: string }) => n.id === 'test:mining/root')
      Object.assign(mining, { title_zh: '測試§m舊版§r總覽', title_en: 'Test §mOld§r Overview', description_zh: '', description_en: '' })
      await route.fulfill({ response, json: body })
    })
    await openCard(page)
    await expect(tabs(page).first()).toHaveText(/測試舊版總覽\s*Test Old Overview/)
    const root = node(page, '測試舊版總覽')

    await test.step('Node label and detail titles: a real strikethrough, no added space', async () => {
      await expect(root.locator('s')).toHaveText('舊版')
      await expect(root.locator('s')).toHaveCSS('text-decoration-line', 'line-through')
      await expect(root).toHaveText('測試舊版總覽', { useInnerText: true })
      await expect(title(page)).toHaveText('測試舊版總覽', { useInnerText: true })
      await expect(title(page).locator('s')).toHaveText('舊版')
      await expect(title(page).locator('s')).toHaveCSS('text-decoration-line', 'line-through')
      await expect(detail(page).getByRole('paragraph')).toHaveText(['Test Old Overview'])
      await expect(detail(page).getByRole('paragraph').locator('s')).toHaveText('Old')
      await expect(detail(page).getByRole('paragraph').locator('s')).toHaveCSS('text-decoration-line', 'line-through')
    })
    await test.step('No code is left, on screen or in a name', async () => {
      await expect(card(page)).not.toContainText('§')
      await expect(card(page).locator('[aria-label*="§"]')).toHaveCount(0)
      await expect(root).toHaveAccessibleName(/^測試舊版總覽, Test Old Overview,/)
    })
    for (const query of ['舊版', '總覽', 'old', 'old overview']) {
      await search(page).fill(query)
      await expect(matchCount(page)).toHaveText('符合 1 項 · 1 matches')
    }
  })
})
