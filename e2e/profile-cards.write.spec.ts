// Cards tab on the member profile (WL37b, #467). Date: 2026-12-22.
// Dev URL: BASE_URL from `pnpm e2e:local` (local production build + local Supabase stack with the invented seed; never prod).
// Why a write spec: the cards need real art in the LOCAL `cards` bucket, so beforeAll uploads 600x1050 PNGs (same as cards.write.spec.ts).
// Scenarios: CARDS-01 tab only for members who own cards, nothing fetched before it opens; CARDS-02 grid, sections, counts,
//   display order; CARDS-03 ?tab=cards deep link; CARDS-04 overlay opens by click and by Enter, #n/total, prev/next, close
//   button, Esc, focus back on the tile; CARDS-05 arrow keys; CARDS-06 swipe (pointer events); CARDS-07 skeleton, error and
//   retry; CARDS-08 reduced motion; CARDS-05b arrows after a click on the art / a disabled Next; CARDS-09 gyro (mocked deviceorientation), iOS permission denied and granted, Tilt button legibility (contrast + axe, light and dark) and absent on non-touch desktop; CARDS-10 desktop
//   hover lift; CARDS-11 axe on the tab and the overlay (light and dark).
//   WL37c (#467, 2026-12-22): CARDS-13 tier border per finish and no CSS mask on any layer; CARDS-14 foil and glare hidden at rest,
//   shown live, following the mouse (desktop) or the gyro (phone); CARDS-15 reduced motion: still faint foil, no glare, no
//   transitions; CARDS-16 axe with all five finishes (the tier badges included). WL37d (2026-12-22): CARDS-17 tier badge text per finish and one tile height;
//   CARDS-18 tier left / count right, equal height with and without a count; the gold foil's blend (overlay) is asserted in CARDS-14. The seed only has gold and plain, so these six rewrite the cards API
//   response in the browser to one card per finish (no database writes).
// Preconditions: supabase/seed/10_members.sql + 60_cards.sql. ember_fox owns Seed Souvenir (gold), Moss Card (plain, x1), Ember Card (x2,
//   best finish gold); moss_knight owns nothing. Public profiles: no sign-in. The Moss Card has no file in the bucket on purpose
//   (cards.write.spec.ts CRD-04/05 rely on that 502), so this spec answers its image URLs in the browser instead.
// Souvenir copy count is never asserted: cards.write.spec.ts CRD-07 briefly adds a second souvenir award while it runs.
// Projects: desktop and phone (Pixel 7, touch). axe results go to the test's output dir (test-results/, ignored by git).
import AxeBuilder from '@axe-core/playwright'
import sharp from 'sharp'
import type { Locator, Page } from '@playwright/test'
import { test, expect } from './write-fixtures'
import { MEMBERS } from './session'
import { hydrated } from './helpers'

const EMBER = `/profiles/${MEMBERS.ember.id}`
const MOSS = `/profiles/${MEMBERS.moss.id}`
const CARDS_TAB = /卡片 · Cards/
const OVERVIEW_TAB = /總覽 · Overview/
/** Display order of the seeded cards: souvenir first, then upgradables by sort_order */
const ORDER = ['Seed Souvenir', 'Moss Card', 'Ember Card']

let png: Buffer
const art = (colour: string) => sharp({ create: { width: 600, height: 1050, channels: 3, background: colour } }).png().toBuffer()

test.describe('profile Cards tab (writes: bucket upload)', () => {
  test.beforeAll(async () => {
    const [url, key] = [process.env.E2E_SUPABASE_URL, process.env.E2E_SUPABASE_SECRET_KEY]
    test.skip(!url || !key, 'E2E_SUPABASE_URL / E2E_SUPABASE_SECRET_KEY are set by pnpm e2e:local')
    for (const [file, colour] of [['e2e-ember.png', '#2d6a4f'], ['e2e-souvenir.png', '#7a4b1e']]) {
      const res = await fetch(`${url}/storage/v1/object/cards/${file}`, {
        method: 'POST',
        headers: { 'authorization': `Bearer ${key}`, 'apikey': key!, 'content-type': 'image/png', 'x-upsert': 'true' },
        body: new Uint8Array(await art(colour))
      })
      expect(res.ok, await res.text()).toBe(true)
    }
    png = await art('#40506a')
  })

  test.beforeEach(async ({ page }) => {
    // Moss Card has no bucket file: give the browser an image for its thumb and full art
    for (const glob of ['**/api/cards/e2e-moss/thumb*', '**/cards/e2e-moss.png']) {
      await page.route(glob, route => route.fulfill({ status: 200, contentType: 'image/png', body: png }))
    }
  })

  const tile = (page: Page, title: string) => page.getByRole('button', { name: new RegExp(`^${title}(,|$)`) })
  const overlay = (page: Page) => page.getByTestId('card-overlay')
  const position = (page: Page) => page.getByTestId('card-overlay-position')

  async function openProfile(page: Page, path = EMBER) {
    await page.goto(path)
    await hydrated(page)
  }
  async function openCardsTab(page: Page) {
    await openProfile(page)
    await page.getByRole('tab', { name: CARDS_TAB }).click()
    await expect(page.getByTestId('card-tile')).toHaveCount(3)
  }
  async function openOverlayAt(page: Page, title: string) {
    await tile(page, title).click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await expect(page.getByRole('dialog').getByRole('heading', { name: title })).toBeVisible()
  }

  const FINISHES = ['plain', 'holo', 'reverse', 'rainbow', 'gold'] as const
  type Finish = typeof FINISHES[number]
  /** A colour (or gradient kind) that only that tier's border has */
  const EDGE: Record<Finish, string> = {
    plain: 'rgb(113, 113, 122)',
    holo: 'rgb(34, 184, 214)',
    reverse: 'rgb(124, 58, 237)',
    rainbow: 'conic-gradient',
    gold: 'rgb(240, 187, 26)'
  }
  const finishTitle = (f: Finish) => `Finish ${f}`

  /** One card per finish: the API's answer is rewritten in the browser, every card reusing Ember Card's art */
  async function openFiveFinishes(page: Page) {
    await page.route('**/api/members/*/cards', async (route) => {
      const res = await route.fetch()
      const ember = (await res.json() as { id: string }[]).find(c => c.id === 'e2e-ember')!
      const cards = FINISHES.map((finish, i) => ({ ...ember, id: `e2e-finish-${finish}`, title: finishTitle(finish), sortOrder: i, finish, count: 1 }))
      await route.fulfill({ response: res, json: cards })
    })
    await openProfile(page)
    await page.getByRole('tab', { name: CARDS_TAB }).click()
    await expect(page.getByTestId('card-tile')).toHaveCount(FINISHES.length)
  }

  /** The computed style of the finish layers around a card's art. The layers are decorative (no role, no test id), hence the class selectors. */
  const layers = (img: Locator) => img.evaluate((i) => {
    const art = i.closest('.art')!
    const a = getComputedStyle(art)
    const foil = getComputedStyle(art.querySelector('.foil')!)
    const glare = getComputedStyle(art.querySelector('.glare')!)
    const masked = [art, ...art.querySelectorAll('*')].flatMap(el => ['', '::before', '::after'].map((pseudo) => {
      const s = getComputedStyle(el, pseudo || null)
      const masks = [s.getPropertyValue('mask-image'), s.getPropertyValue('-webkit-mask-image')]
      return masks.some(m => m && m !== 'none') ? `${el.tagName}.${el.getAttribute('class')}${pseudo}` : ''
    })).filter(Boolean)
    return {
      edge: a.backgroundImage,
      edgeWidth: parseFloat(a.paddingTop),
      glow: a.boxShadow,
      masked,
      pseudo: [...art.querySelectorAll('*')].flatMap(el => ['::before', '::after'].map(p => getComputedStyle(el, p).content)).filter(c => c !== 'none' && c !== 'normal'),
      foilShown: foil.display === 'none' ? 0 : Number(foil.opacity),
      foilDisplay: foil.display,
      foilImage: foil.backgroundImage,
      foilBlend: foil.mixBlendMode,
      foilPosition: foil.backgroundPosition,
      glareShown: glare.display === 'none' ? 0 : Number(glare.opacity),
      // The glare is left out: under reduced motion it is display: none, so its duration does not matter
      transitions: [a, foil].map(s => s.transitionDuration)
    }
  })
  const tileArt = (page: Page, f: Finish) => tile(page, finishTitle(f)).getByRole('img')

  test('CARDS-01 the Cards tab exists only for a member who owns cards, and nothing is fetched until it opens', async ({ page }) => {
    const fetched: string[] = []
    page.on('request', r => /\/api\/members\/[^/]+\/cards/.test(r.url()) && fetched.push(r.url()))

    await test.step('member with cards: the tab is listed and the Overview shows first', async () => {
      await openProfile(page)
      await expect(page.getByRole('tab', { name: CARDS_TAB })).toBeVisible()
      await expect(page.getByRole('tab', { name: OVERVIEW_TAB })).toHaveAttribute('aria-selected', 'true')
      await expect(page.getByTestId('cards-tab')).toHaveCount(0)
      expect(fetched, 'no cards request before the tab is opened').toEqual([])
    })
    await test.step('opening the tab fetches the cards once', async () => {
      await page.getByRole('tab', { name: CARDS_TAB }).click()
      await expect(page.getByRole('tab', { name: CARDS_TAB })).toHaveAttribute('aria-selected', 'true')
      await expect(page).toHaveURL(/tab=cards$/)
      await expect(page.getByTestId('card-tile')).toHaveCount(3)
      expect(fetched).toHaveLength(1)
    })
    await test.step('member with no cards: no tab, and ?tab=cards falls back to the Overview', async () => {
      await openProfile(page, `${MOSS}?tab=cards`)
      await expect(page.getByRole('heading', { name: /基本資料/ })).toBeVisible()
      await expect(page.getByRole('tab', { name: CARDS_TAB })).toHaveCount(0)
      await expect(page.getByRole('tab', { name: OVERVIEW_TAB })).toHaveAttribute('aria-selected', 'true')
      await expect(page.getByTestId('cards-tab')).toHaveCount(0)
    })
  })

  test('CARDS-02 the grid shows two sections in display order with copy counts only where there are several', async ({ page }) => {
    await openCardsTab(page)
    const souvenir = page.getByTestId('cards-section-souvenir')
    const upgradable = page.getByTestId('cards-section-upgradable')

    await test.step('Souvenir section: one card, badge 1', async () => {
      await expect(souvenir.getByRole('heading', { name: '紀念卡 · Souvenir' })).toBeVisible()
      await expect(souvenir.getByTestId('card-tile')).toHaveCount(1)
      await expect(souvenir.getByTestId('card-tile')).toHaveAttribute('aria-label', /^Seed Souvenir, 金箔/)
      await expect(souvenir.getByText('1', { exact: true })).toBeVisible()
    })
    await test.step('Upgradable section: Moss Card (plain) then Ember Card (best finish gold, x2)', async () => {
      await expect(upgradable.getByRole('heading', { name: '升級卡 · Upgradable' })).toBeVisible()
      const tiles = upgradable.getByTestId('card-tile')
      await expect(tiles).toHaveCount(2)
      await expect(tiles.nth(0)).toHaveAttribute('aria-label', 'Moss Card')
      await expect(tiles.nth(1)).toHaveAttribute('aria-label', 'Ember Card, 金箔, ×2')
      await expect(upgradable.getByText('2', { exact: true }).first()).toBeVisible()
    })
    await test.step('the copy count shows on Ember Card only', async () => {
      await expect(tile(page, 'Ember Card').getByTestId('card-count')).toHaveText('×2')
      await expect(tile(page, 'Moss Card').getByTestId('card-count')).toHaveCount(0)
    })
    await test.step('every tile shows its art', async () => {
      for (const t of await page.getByTestId('card-tile').all()) {
        await expect(t.getByRole('img')).toHaveJSProperty('complete', true)
        expect(await t.getByRole('img').evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0)
      }
    })
  })

  test('CARDS-03 a direct load of ?tab=cards selects the Cards tab and shows the cards; Overview removes the param', async ({ page }) => {
    await openProfile(page, `${EMBER}?tab=cards&ref=e2e`)
    await expect(page.getByRole('tab', { name: CARDS_TAB })).toHaveAttribute('aria-selected', 'true')
    await expect(page.getByTestId('card-tile')).toHaveCount(3)
    await page.getByRole('tab', { name: OVERVIEW_TAB }).click()
    await expect(page.getByRole('tab', { name: OVERVIEW_TAB })).toHaveAttribute('aria-selected', 'true')
    await expect.poll(() => Object.fromEntries(new URL(page.url()).searchParams)).toEqual({ ref: 'e2e' })
  })

  test('CARDS-04 the overlay opens from a click or Enter, shows #n/total, steps with the buttons, and closes with focus back on the tile', async ({ page }) => {
    await openCardsTab(page)

    await test.step('click Moss Card: #2/3, both buttons enabled', async () => {
      await openOverlayAt(page, 'Moss Card')
      await expect(position(page)).toHaveText('#2/3')
      await expect(page.getByTestId('card-prev')).toBeEnabled()
      await expect(page.getByTestId('card-next')).toBeEnabled()
      await expect(overlay(page)).toContainText('普通 · Plain')
    })
    await test.step('Next: Ember Card, #3/3, finish and copies shown, Next disabled', async () => {
      await page.getByTestId('card-next').click()
      await expect(position(page)).toHaveText('#3/3')
      await expect(page.getByRole('dialog').getByRole('heading', { name: 'Ember Card' })).toBeVisible()
      await expect(overlay(page)).toContainText('金箔 · Gold foil')
      await expect(overlay(page)).toContainText('×2')
      await expect(page.getByTestId('card-next')).toBeDisabled()
    })
    await test.step('Previous twice: the first card, Previous disabled', async () => {
      await page.getByTestId('card-prev').click()
      await page.getByTestId('card-prev').click()
      await expect(position(page)).toHaveText('#1/3')
      await expect(page.getByRole('dialog').getByRole('heading', { name: 'Seed Souvenir' })).toBeVisible()
      await expect(page.getByTestId('card-prev')).toBeDisabled()
    })
    await test.step('the close button closes it and focus is back on the tile of the card that was on screen', async () => {
      await page.getByTestId('card-close').click()
      await expect(page.getByRole('dialog')).toBeHidden()
      await expect(tile(page, 'Seed Souvenir')).toBeFocused()
    })
    await test.step('Enter on a focused tile opens it; Esc closes it and focus returns to that tile', async () => {
      await tile(page, 'Ember Card').focus()
      await page.keyboard.press('Enter')
      await expect(position(page)).toHaveText('#3/3')
      await page.keyboard.press('Escape')
      await expect(page.getByRole('dialog')).toBeHidden()
      await expect(tile(page, 'Ember Card')).toBeFocused()
    })
  })

  test('CARDS-05 ArrowLeft and ArrowRight move between cards and stop at both ends; focus returns to the card last shown', async ({ page }) => {
    await openCardsTab(page)
    await openOverlayAt(page, 'Moss Card')
    await page.keyboard.press('ArrowRight')
    await expect(position(page)).toHaveText('#3/3')
    await page.keyboard.press('ArrowRight')
    await expect(position(page)).toHaveText('#3/3')
    await page.keyboard.press('ArrowLeft')
    await page.keyboard.press('ArrowLeft')
    await expect(position(page)).toHaveText('#1/3')
    await page.keyboard.press('ArrowLeft')
    await expect(position(page)).toHaveText('#1/3')
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('ArrowRight')
    await expect(position(page)).toHaveText('#3/3')
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toBeHidden()
    await expect(tile(page, 'Ember Card'), 'not the Moss Card that opened it').toBeFocused()
  })

  test('CARDS-05b arrow keys still work after a click on the art and after Next becomes disabled', async ({ page }) => {
    await openCardsTab(page)
    await openOverlayAt(page, 'Moss Card')

    await test.step('click on the art (focus leaves the buttons), then ArrowRight moves on', async () => {
      await overlay(page).getByRole('img').click({ position: { x: 20, y: 20 } })
      await page.keyboard.press('ArrowRight')
      await expect(position(page)).toHaveText('#3/3')
    })
    await test.step('Next is now disabled (it dropped focus): ArrowLeft still moves back', async () => {
      await expect(page.getByTestId('card-next')).toBeDisabled()
      await page.keyboard.press('ArrowLeft')
      await expect(position(page)).toHaveText('#2/3')
    })
    await test.step('pressing Next to the end with the button, then an arrow key', async () => {
      await page.getByTestId('card-next').click()
      await expect(position(page)).toHaveText('#3/3')
      await expect(page.getByTestId('card-next')).toBeDisabled()
      await page.keyboard.press('ArrowLeft')
      await expect(position(page)).toHaveText('#2/3')
    })
  })

  test('CARDS-06 a horizontal swipe of 50px or more moves to the neighbour; short or mostly vertical drags do not', async ({ page }) => {
    await openCardsTab(page)
    await openOverlayAt(page, 'Moss Card')
    const stage = overlay(page).getByRole('img')
    const drag = async (dx: number, dy = 0) => {
      const init = { pointerType: 'touch', isPrimary: true, bubbles: true }
      await stage.dispatchEvent('pointerdown', { ...init, clientX: 200, clientY: 300 })
      await stage.dispatchEvent('pointerup', { ...init, clientX: 200 + dx, clientY: 300 + dy })
    }

    await test.step('short drag (30px): stays on #2/3', async () => {
      await drag(-30)
      await expect(position(page)).toHaveText('#2/3')
    })
    await test.step('mostly vertical drag (60px across, 120px down): stays', async () => {
      await drag(-60, 120)
      await expect(position(page)).toHaveText('#2/3')
    })
    await test.step('swipe left (-80px): next card #3/3', async () => {
      await drag(-80)
      await expect(position(page)).toHaveText('#3/3')
    })
    await test.step('swipe left at the last card: stays', async () => {
      await drag(-80)
      await expect(position(page)).toHaveText('#3/3')
    })
    await test.step('swipe right (+80px) twice: back to #1/3', async () => {
      await drag(80)
      await drag(80)
      await expect(position(page)).toHaveText('#1/3')
    })
  })

  test('CARDS-07 a slow load shows the skeleton, a failed one shows the error with Retry, and Retry loads the cards', async ({ page }) => {
    await openProfile(page)
    let release!: () => void
    const gate = new Promise<void>((r) => {
      release = r
    })
    const pattern = '**/api/members/*/cards'

    await test.step('slow response: the skeleton shows, then the cards replace it', async () => {
      await page.route(pattern, async (route) => {
        await gate
        await route.continue()
      }, { times: 1 })
      await page.getByRole('tab', { name: CARDS_TAB }).click()
      await expect(page.getByTestId('cards-skeleton')).toBeVisible()
      release()
      await expect(page.getByTestId('card-tile')).toHaveCount(3)
      await expect(page.getByTestId('cards-skeleton')).toHaveCount(0)
    })
    await test.step('a network failure shows the error and Retry', async () => {
      await page.getByRole('tab', { name: OVERVIEW_TAB }).click()
      await openProfile(page) // a fresh page so the tab fetches again
      await page.route(pattern, route => route.abort('failed'))
      await page.getByRole('tab', { name: CARDS_TAB }).click()
      await expect(page.getByTestId('cards-error')).toBeVisible()
      await expect(page.getByTestId('cards-error')).toContainText('Could not load the cards')
      await expect(page.getByTestId('card-tile')).toHaveCount(0)
    })
    await test.step('Retry against a 500 keeps the error', async () => {
      await page.unroute(pattern)
      await page.route(pattern, route => route.fulfill({ status: 500, contentType: 'application/json', body: '{"statusMessage":"boom"}' }))
      // ofetch retries a failed GET once by itself, so one click is two requests, and the old error stays on screen
      // meanwhile. Wait for the second 500 before asserting, and before the next step removes the fake.
      let failed = 0
      const secondFailure = page.waitForResponse(r => r.url().endsWith('/cards') && r.status() === 500 && ++failed === 2)
      await page.getByTestId('cards-retry').click()
      await (await secondFailure).finished()
      await expect(page.getByTestId('cards-error')).toBeVisible()
      await expect(page.getByTestId('card-tile')).toHaveCount(0)
    })
    await test.step('Retry once the API is back loads the cards and removes the error', async () => {
      await page.unroute(pattern)
      await page.getByTestId('cards-retry').click()
      await expect(page.getByTestId('card-tile')).toHaveCount(3)
      await expect(page.getByTestId('cards-error')).toHaveCount(0)
    })
  })

  test.describe('reduced motion', () => {
    test.use({ reducedMotion: 'reduce' })

    test('CARDS-08 no tilt on the tile or in the overlay, the finish layer stays', async ({ page, isMobile }) => {
      await openCardsTab(page)
      const ember = tile(page, 'Ember Card')
      const lift = (t: Locator) => t.getByRole('img').evaluate(i => getComputedStyle(i.closest('.art')!.parentElement!).transform)
      const foil = (t: Locator) => t.getByRole('img').evaluate((i) => {
        const f = getComputedStyle(i.closest('.art')!.querySelector('.foil')!)
        return { display: f.display, opacity: Number(f.opacity), image: f.backgroundImage }
      })

      await test.step('hovering a tile does not move the art, but the gold foil is still drawn', async () => {
        if (!isMobile) await ember.hover({ position: { x: 20, y: 20 } })
        await expect.poll(() => lift(ember)).toBe('none')
        const f = await foil(ember)
        expect(f.display).not.toBe('none')
        expect(f.opacity).toBeGreaterThan(0)
        expect(f.image).toContain('linear-gradient')
      })
      await test.step('overlay: gyro events are ignored, the card stays flat, the foil stays', async () => {
        await openOverlayAt(page, 'Ember Card')
        await page.getByTestId('card-overlay').getByRole('img').evaluate(() => {
          window.dispatchEvent(new DeviceOrientationEvent('deviceorientation', { beta: 80, gamma: 25 }))
        })
        const img = overlay(page).getByRole('img')
        expect(await readTilt(img)).toMatchObject({ tiltX: '', transform: 'none' })
        await expect(page.getByTestId('card-tilt-permission')).toHaveCount(0)
        const f = await foil(overlay(page))
        expect(f.display).not.toBe('none')
        expect(f.opacity).toBeGreaterThan(0)
      })
    })

    test('CARDS-15 every finish has its border and a still, faint foil: no glare, no transitions, nothing changes on hover', async ({ page, isMobile }) => {
      await openFiveFinishes(page)

      for (const finish of FINISHES) {
        await test.step(`${finish} tile: border, static foil at rest, unchanged by a hover`, async () => {
          const rest = await layers(tileArt(page, finish))
          expect(rest.edge).toContain(EDGE[finish])
          expect(rest.glareShown).toBe(0)
          expect(rest.transitions).toEqual(['0s', '0s'])
          if (finish === 'plain') expect(rest.foilDisplay).toBe('none')
          else {
            expect(rest.foilShown).toBeGreaterThan(0)
            expect(rest.foilShown, 'faint').toBeLessThan(0.35)
          }
          if (!isMobile) await tile(page, finishTitle(finish)).hover({ position: { x: 20, y: 20 } })
          const hovered = await layers(tileArt(page, finish))
          expect([hovered.foilShown, hovered.foilPosition, hovered.glareShown]).toEqual([rest.foilShown, rest.foilPosition, 0])
        })
      }
      await test.step('overlay (which is always live): the same faint foil and no glare', async () => {
        const rest = await layers(tileArt(page, 'rainbow'))
        await openOverlayAt(page, finishTitle('rainbow'))
        const open = await layers(overlay(page).getByRole('img'))
        expect(open.foilShown).toBe(rest.foilShown)
        expect(open.glareShown).toBe(0)
        expect(open.transitions).toEqual(['0s', '0s'])
      })
    })
  })

  /** What the overlay's card is doing right now: the CSS variable the tilt sets (the neutral 0.00deg that a pointer leaving resets to counts as unset) and the computed transform of the 3D card. */
  const readTilt = (img: Locator) => img.evaluate((i) => {
    const card = i.closest('.art')!.parentElement!
    const x = (card.parentElement as HTMLElement).style.getPropertyValue('--tilt-x')
    return { tiltX: x === '0.00deg' ? '' : x, transform: getComputedStyle(card).transform }
  })
  const tiltEvent = (page: Page, beta: number, gamma: number) => page.evaluate(([b, g]) => {
    window.dispatchEvent(new DeviceOrientationEvent('deviceorientation', { beta: b, gamma: g }))
  }, [beta, gamma])

  test('CARDS-09a without a permission API the gyro tilts the overlay card at once (mocked deviceorientation), and an empty event changes nothing', async ({ page }) => {
    // Recent Chromium defines DeviceOrientationEvent.requestPermission too (so the app asks first); take it away to be the "no permission needed" case
    await page.addInitScript(() => {
      (window.DeviceOrientationEvent as unknown as { requestPermission?: unknown }).requestPermission = undefined
    })
    await openCardsTab(page)
    await openOverlayAt(page, 'Ember Card')
    const img = overlay(page).getByRole('img')
    const rest = await readTilt(img)
    expect(rest.tiltX).toBe('')
    await expect(page.getByTestId('card-tilt-permission'), 'no permission button where none is needed').toHaveCount(0)

    await test.step('beta 60, gamma 20: tilted right, the card transform changes', async () => {
      await expect.poll(async () => {
        await tiltEvent(page, 60, 20)
        return (await readTilt(img)).tiltX
      }).toBe('8.00deg')
      await expect.poll(async () => (await readTilt(img)).transform, 'the 0.15s transition ends on a tilted matrix').not.toBe(rest.transform)
    })
    await test.step('the opposite angle tilts the other way', async () => {
      await tiltEvent(page, 30, -20)
      await expect.poll(async () => (await readTilt(img)).tiltX).toBe('-8.00deg')
    })
    await test.step('an event without angles (what a desktop fires once) is ignored', async () => {
      await page.evaluate(() => window.dispatchEvent(new DeviceOrientationEvent('deviceorientation', {})))
      expect((await readTilt(img)).tiltX).toBe('-8.00deg')
    })
    await test.step('closing stops listening and reopening listens again (a fresh, flat card that follows new events)', async () => {
      await page.keyboard.press('Escape')
      await expect(page.getByRole('dialog')).toBeHidden()
      await openOverlayAt(page, 'Ember Card')
      const reopened = await readTilt(overlay(page).getByRole('img'))
      await tiltEvent(page, 80, 25)
      await expect.poll(async () => (await readTilt(overlay(page).getByRole('img'))).tiltX).not.toBe(reopened.tiltX)
    })
  })

  test.describe('iOS-style permission', () => {
    const stubPermission = (answer: 'granted' | 'denied') => async ({ page }: { page: Page }) => {
      await page.addInitScript((a) => {
        const w = window as unknown as { __asked: number, DeviceOrientationEvent: { requestPermission?: () => Promise<string> } }
        w.__asked = 0
        w.DeviceOrientationEvent.requestPermission = () => {
          w.__asked++
          return Promise.resolve(a)
        }
      }, answer)
    }

    test.describe('denied', () => {
      test.beforeEach(stubPermission('denied'))

      test('CARDS-09b a Tilt button shows, a denial leaves the card static for good and is never asked again', async ({ page, isMobile }) => {
        test.skip(!isMobile, 'the ask button is for touch devices only (see CARDS-09d)')
        await openCardsTab(page)
        await openOverlayAt(page, 'Ember Card')
        const img = overlay(page).getByRole('img')
        const asked = () => page.evaluate(() => (window as unknown as { __asked: number }).__asked)

        await test.step('the button is offered and nothing was asked yet; orientation events do nothing before the tap', async () => {
          await expect(page.getByTestId('card-tilt-permission')).toBeVisible()
          expect(await asked()).toBe(0)
          await tiltEvent(page, 60, 20)
          expect((await readTilt(img)).tiltX).toBe('')
        })
        await test.step('tap: asked once, answered denied, the button goes and the card stays static', async () => {
          await page.getByTestId('card-tilt-permission').click()
          await expect(page.getByTestId('card-tilt-permission')).toHaveCount(0)
          expect(await asked()).toBe(1)
          await tiltEvent(page, 60, 20)
          expect((await readTilt(img)).tiltX).toBe('')
        })
        await test.step('closing and reopening does not offer the button or ask again', async () => {
          await page.keyboard.press('Escape')
          await expect(page.getByRole('dialog')).toBeHidden()
          await openOverlayAt(page, 'Moss Card')
          await expect(page.getByTestId('card-tilt-permission')).toHaveCount(0)
          await tiltEvent(page, 60, 20)
          expect((await readTilt(overlay(page).getByRole('img'))).tiltX).toBe('')
          expect(await asked()).toBe(1)
        })
      })
    })

    test.describe('granted', () => {
      test.beforeEach(stubPermission('granted'))

      test('CARDS-09c after the user allows it the card follows the orientation', async ({ page, isMobile }) => {
        test.skip(!isMobile, 'the ask button is for touch devices only (see CARDS-09d)')
        await openCardsTab(page)
        await openOverlayAt(page, 'Ember Card')
        await page.getByTestId('card-tilt-permission').click()
        await expect(page.getByTestId('card-tilt-permission')).toHaveCount(0)
        const img = overlay(page).getByRole('img')
        await expect.poll(async () => {
          await tiltEvent(page, 60, 20)
          return (await readTilt(img)).tiltX
        }).toBe('8.00deg')
      })
    })

    test.describe('desktop (no touch)', () => {
      test.beforeEach(stubPermission('granted'))

      test('CARDS-09d a non-touch desktop never gets the Tilt button, even where requestPermission exists (Chromium)', async ({ page, isMobile }) => {
        test.skip(isMobile, 'touch device: CARDS-09b/09e')
        await openCardsTab(page)
        await openOverlayAt(page, 'Ember Card')
        await expect(overlay(page).getByRole('img')).toBeVisible()
        await expect(page.getByTestId('card-tilt-permission')).toHaveCount(0)
        expect(await page.evaluate(() => (window as unknown as { __asked: number }).__asked), 'never asked').toBe(0)
      })
    })

    test.describe('legibility', () => {
      test.beforeEach(stubPermission('denied'))
      for (const colorScheme of ['light', 'dark'] as const) {
        test.describe(colorScheme, () => {
          test.use({ colorScheme })

          test(`CARDS-09e the Tilt button text is legible in ${colorScheme} mode: its colours differ, the contrast is at least 4.5 and axe color-contrast passes`, async ({ page, isMobile }) => {
            test.skip(!isMobile, 'the button exists on touch devices only')
            await openCardsTab(page)
            await openOverlayAt(page, 'Ember Card')
            const button = page.getByTestId('card-tilt-permission')
            await expect(button).toBeVisible()

            await test.step('text colour and background colour differ by a contrast ratio of 4.5 or more', async () => {
              const ratio = await button.evaluate((el) => {
                // Normalise any CSS colour (rgb, oklch, color-mix...) to sRGB through a 1px canvas
                const px = (c: string) => {
                  const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!
                  ctx.clearRect(0, 0, 1, 1)
                  ctx.fillStyle = c
                  ctx.fillRect(0, 0, 1, 1)
                  return Array.from(ctx.getImageData(0, 0, 1, 1).data)
                }
                const lum = ([r, g, b]: number[]) => {
                  const f = (v: number) => {
                    const c = v / 255
                    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
                  }
                  return 0.2126 * f(r!) + 0.7152 * f(g!) + 0.0722 * f(b!)
                }
                const cs = getComputedStyle(el)
                const fg = px(cs.color)
                const bg = px(cs.backgroundColor)
                if (bg[3] !== 255) return { opaque: false, ratio: 0, fg, bg }
                const [a, b] = [lum(fg), lum(bg)].sort((x, y) => y - x)
                return { opaque: true, ratio: (a! + 0.05) / (b! + 0.05), fg, bg }
              })
              expect(ratio.opaque, 'a solid background, so the text never sits on the art').toBe(true)
              expect(ratio.fg.slice(0, 3)).not.toEqual(ratio.bg.slice(0, 3))
              expect(ratio.ratio).toBeGreaterThanOrEqual(4.5)
            })
            await test.step('axe color-contrast finds nothing on the button', async () => {
              const res = await new AxeBuilder({ page }).include('[data-testid="card-tilt-permission"]').withRules(['color-contrast']).analyze()
              expect(res.violations.map(v => v.id)).toEqual([])
              expect(res.passes.map(v => v.id), 'the rule really ran on the visible button').toContain('color-contrast')
            })
          })
        })
      }
    })
  })

  test('CARDS-13 each finish has its own tier border, on the tile and in the overlay, and no layer uses a CSS mask', async ({ page }) => {
    await openFiveFinishes(page)

    await test.step('grid: five different borders, visible at rest, no mask and no pseudo-element overlay', async () => {
      const edges: string[] = []
      for (const finish of FINISHES) {
        const l = await layers(tileArt(page, finish))
        expect(l.edge, finish).toContain('gradient')
        expect(l.edge, finish).toContain(EDGE[finish])
        expect(l.edgeWidth, finish).toBeGreaterThanOrEqual(3)
        expect(l.masked, finish).toEqual([])
        expect(l.pseudo, finish).toEqual([])
        edges.push(l.edge)
      }
      expect(new Set(edges).size).toBe(FINISHES.length)
    })
    await test.step('overlay: Next walks all five, each with its border and no mask; Previous goes back', async () => {
      await openOverlayAt(page, finishTitle('plain'))
      for (const [i, finish] of FINISHES.entries()) {
        if (i) await page.getByTestId('card-next').click()
        await expect(position(page)).toHaveText(`#${i + 1}/5`)
        await expect(page.getByRole('dialog').getByRole('heading', { name: finishTitle(finish) })).toBeVisible()
        const l = await layers(overlay(page).getByRole('img'))
        expect(l.edge, finish).toContain(EDGE[finish])
        expect(l.edgeWidth, finish).toBeGreaterThanOrEqual(3)
        expect(l.masked, finish).toEqual([])
      }
      await expect(page.getByTestId('card-next')).toBeDisabled()
      await page.getByTestId('card-prev').click()
      await expect(position(page)).toHaveText('#4/5')
    })
  })

  test('CARDS-14 the foil and glare are hidden at rest, show while the card is live, and follow the mouse or the gyro', async ({ page, isMobile }) => {
    // No permission prompt on the phone project, so orientation events tilt at once (the prompt is CARDS-09b/c)
    await page.addInitScript(() => {
      (window.DeviceOrientationEvent as unknown as { requestPermission?: unknown }).requestPermission = undefined
    })
    await openFiveFinishes(page)
    await page.mouse.move(0, 0)

    await test.step('at rest every tile shows the border only', async () => {
      for (const finish of FINISHES) {
        const l = await layers(tileArt(page, finish))
        expect([l.foilShown, l.glareShown], finish).toEqual([0, 0])
      }
    })
    if (!isMobile) {
      for (const finish of FINISHES) {
        await test.step(`hover the ${finish} tile: glare, glow and its foil come up, and go when the mouse leaves`, async () => {
          await tile(page, finishTitle(finish)).hover({ position: { x: 20, y: 20 } })
          await expect.poll(async () => (await layers(tileArt(page, finish))).glareShown).toBeGreaterThan(0.4)
          await expect.poll(async () => (await layers(tileArt(page, finish))).glow).toContain('20px')
          if (finish === 'plain') expect((await layers(tileArt(page, finish))).foilDisplay).toBe('none')
          else await expect.poll(async () => (await layers(tileArt(page, finish))).foilShown).toBeGreaterThan(0.55)
          await page.mouse.move(0, 0)
          await expect.poll(async () => {
            const l = await layers(tileArt(page, finish))
            return [l.foilShown, l.glareShown]
          }).toEqual([0, 0])
        })
      }
    }
    await test.step('overlay: each finish draws its own foil, plain has none', async () => {
      const images: Partial<Record<Finish, string>> = {}
      const blends: Partial<Record<Finish, string>> = {}
      await openOverlayAt(page, finishTitle('plain'))
      for (const [i, finish] of FINISHES.entries()) {
        if (i) await page.getByTestId('card-next').click()
        await expect(position(page)).toHaveText(`#${i + 1}/5`)
        const img = overlay(page).getByRole('img')
        await expect.poll(async () => (await layers(img)).glareShown, finish).toBeGreaterThan(0.4)
        if (finish === 'plain') expect((await layers(img)).foilDisplay).toBe('none')
        else await expect.poll(async () => (await layers(img)).foilShown, finish).toBeGreaterThan(0.55)
        images[finish] = (await layers(img)).foilImage
        blends[finish] = (await layers(img)).foilBlend
      }
      expect(blends.gold, 'overlay keeps black art black (hard-light turned the 2026 black panels olive)').toBe('overlay')
      expect(images.holo).toContain('repeating-linear-gradient')
      expect(images.reverse).toContain('data:image/svg+xml')
      expect(images.reverse).toContain('radial-gradient')
      expect(images.rainbow).toContain('repeating-conic-gradient')
      expect(images.gold).toContain('data:image/svg+xml')
      expect(images.gold).toContain('linear-gradient')
      expect(new Set([images.holo, images.reverse, images.rainbow, images.gold]).size).toBe(4)
    })
    await test.step(`the foil slides with the ${isMobile ? 'gyro' : 'mouse'}`, async () => {
      const img = overlay(page).getByRole('img') // the gold card, last shown
      const before = (await layers(img)).foilPosition
      const box = (await img.boundingBox())!
      await expect.poll(async () => {
        if (isMobile) await tiltEvent(page, 65, 22)
        else await page.mouse.move(box.x + box.width * 0.8, box.y + box.height * 0.75)
        return (await layers(img)).foilPosition
      }).not.toBe(before)
    })
  })

  /** The tier badge's text is the Chinese half of the finish label; plain has no badge */
  const BADGE: Record<Finish, string> = { plain: '', holo: '全息', reverse: '反轉', rainbow: '彩虹', gold: '金箔' }
  const height = async (t: Locator) => (await t.boundingBox())!.height

  test('CARDS-17 the grid shows the tier name on every tile except plain, and the tiles all keep one height', async ({ page }) => {
    await openFiveFinishes(page)
    const heights: number[] = []
    for (const finish of FINISHES) {
      const t = tile(page, finishTitle(finish))
      const badge = t.getByTestId('card-tier')
      if (finish === 'plain') await expect(badge, finish).toHaveCount(0)
      else {
        await expect(badge, finish).toHaveText(BADGE[finish])
        await expect(badge, 'the button label already names the tier').toHaveAttribute('aria-hidden', 'true')
      }
      heights.push(await height(t))
    }
    expect(new Set(heights.map(h => Math.round(h))).size, `tile heights ${heights}`).toBe(1)
  })

  test('CARDS-18 the tier sits left and the copy count right, and a tile with a count is as tall as one without', async ({ page }) => {
    await openCardsTab(page)
    const [moss, ember] = [tile(page, 'Moss Card'), tile(page, 'Ember Card')]

    await expect(moss.getByTestId('card-tier')).toHaveCount(0)
    await expect(moss.getByTestId('card-count')).toHaveCount(0)
    await expect(ember.getByTestId('card-tier')).toHaveText('金箔')
    await expect(ember.getByTestId('card-count')).toHaveText('×2')
    const [tier, count] = await Promise.all([ember.getByTestId('card-tier').boundingBox(), ember.getByTestId('card-count').boundingBox()])
    expect(tier!.x + tier!.width, 'tier left of the count').toBeLessThan(count!.x)
    expect(Math.round(await height(ember)), 'with and without a count').toBe(Math.round(await height(moss)))
  })

  test('CARDS-10 on a mouse device, hovering a tile lifts and tilts the art and leaving puts it back', async ({ page, isMobile }) => {
    test.skip(isMobile, 'hover exists on the desktop project only')
    await openCardsTab(page)
    const ember = tile(page, 'Ember Card')
    const lift = () => ember.getByRole('img').evaluate(i => getComputedStyle(i.closest('.art')!.parentElement!).transform)
    const rest = await lift()

    await ember.hover({ position: { x: 20, y: 20 } })
    await expect.poll(lift).not.toBe(rest)
    await page.mouse.move(0, 0)
    await expect.poll(lift).toBe(rest)
  })

  test.describe('accessibility', () => {
    for (const colorScheme of ['light', 'dark'] as const) {
      test.describe(colorScheme, () => {
        test.use({ colorScheme })

        async function scan(page: Page, name: string) {
          const res = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
          const all = res.violations.map(v => ({ id: v.id, impact: v.impact, count: v.nodes.length, example: v.nodes[0]?.target.join(' ') }))
          await test.info().attach(`axe-${name}-${colorScheme}.json`, { body: JSON.stringify(all, null, 2), contentType: 'application/json' })
          return res.violations
            .filter(v => v.impact === 'serious' || v.impact === 'critical')
            .map(v => `${v.id} (${v.impact}) x${v.nodes.length}: ${v.nodes[0]?.target.join(' ')}`)
        }

        test(`CARDS-11 axe serious/critical on the Cards tab and on the open overlay (${colorScheme})`, async ({ page }) => {
          await openCardsTab(page)
          await expect(page.getByTestId('card-tile').first().getByRole('img')).toBeVisible()
          expect(await scan(page, 'tab'), 'Cards tab').toEqual([])

          await openOverlayAt(page, 'Ember Card')
          await expect(overlay(page).getByRole('img')).toBeVisible()
          expect(await scan(page, 'overlay'), 'overlay').toEqual([])
        })

        test(`CARDS-16 axe serious/critical with all five finishes, on the live tile and overlay (${colorScheme})`, async ({ page, isMobile }) => {
          await openFiveFinishes(page)
          if (!isMobile) await tile(page, finishTitle('rainbow')).hover()
          await expect(tileArt(page, 'rainbow')).toBeVisible()
          expect(await scan(page, 'finishes-tab'), 'five finishes tab').toEqual([])

          await openOverlayAt(page, finishTitle('rainbow'))
          await expect(overlay(page).getByRole('img')).toBeVisible()
          expect(await scan(page, 'finishes-overlay'), 'rainbow overlay').toEqual([])
        })

        test(`CARDS-12 when a card image fails to load, the fallback (role=img, label = title) shows and axe finds nothing serious (${colorScheme})`, async ({ page }) => {
          // Registered after the beforeEach route, so it wins: every image request (thumb and full art) is dropped
          await page.route(/\/api\/cards\/[^/]+\/thumb|\/cards\/e2e-[^/]+\.png/, route => route.abort('failed'))
          await openCardsTab(page)

          await test.step('every tile shows the fallback named after its card, and no broken <img>', async () => {
            for (const title of ORDER) {
              await expect(tile(page, title).getByRole('img', { name: title })).toBeVisible()
              await expect(tile(page, title).locator('img')).toHaveCount(0)
            }
          })
          await test.step('axe on the grid with fallbacks', async () => {
            expect(await scan(page, 'fallback-tab'), 'fallback tab').toEqual([])
          })
          await test.step('the overlay shows the fallback too, and axe passes there', async () => {
            await openOverlayAt(page, 'Ember Card')
            await expect(overlay(page).getByRole('img', { name: 'Ember Card' })).toBeVisible()
            await expect(overlay(page).locator('img')).toHaveCount(0)
            expect(await scan(page, 'fallback-overlay'), 'fallback overlay').toEqual([])
          })
        })
      })
    }
  })
})
