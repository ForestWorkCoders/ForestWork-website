// Perf branch (lighthouse): WebP pictures, no fixed/blurred background below md, sized Discord avatars, lazy podium radar,
// PB2 stats with its own anonymous Supabase client. Read-only. Dated 2026-12-24.
// Run against the prod-like local server:  BASE_URL=http://127.0.0.1:3999 npx playwright test e2e/perf-lighthouse.spec.ts --project=desktop
// Preconditions: seeded local Supabase (mahjong tournament ce54da96-..., PB2 tournament 11111111-... with players).
// Viewports are set per describe block (desktop 1280x800, phone 375x812), so only the `desktop` project runs it.
// Screenshots are written only when PERF_SHOTS=<dir> is set.
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import type { Page } from '@playwright/test'
import { test, expect } from './fixtures'
import { hydrated, watchErrors } from './helpers'

const MJ_TOURNAMENT = '/games/mahjongsoul/tournaments/ce54da96-2df6-433c-a0c8-1c684041ef3e'
const PB2_TOURNAMENT = '/games/plazmaburst/tournaments/11111111-1111-4111-8111-111111111111'
const SHOTS = process.env.PERF_SHOTS
const SCHEMES = ['light', 'dark'] as const
const VIEWPORTS = {
  desktop: { viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false },
  phone: { viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true }
} as const

test.beforeEach(({ browserName }, info) => {
  test.skip(browserName !== 'chromium' || info.project.name !== 'desktop', 'viewports are set inside this spec; one project is enough')
})

async function shot(page: Page, name: string) {
  if (!SHOTS) return
  mkdirSync(SHOTS, { recursive: true })
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.screenshot({ path: join(SHOTS, `${name}.png`) })
}

/** Natural width of every <img> once it has loaded (lazy ones are scrolled into view first). */
async function loadedImages(page: Page, srcPart: string) {
  const imgs = page.locator(`img[src*="${srcPart}"]`)
  const n = await imgs.count()
  // A theme shows one of each light/dark pair; the hidden twin is display:none and is not judged here.
  const shown = await imgs.evaluateAll(l => l.filter(i => (i as HTMLElement).offsetParent !== null).length)
  for (let i = 0; i < n; i++) if (await imgs.nth(i).isVisible()) await imgs.nth(i).scrollIntoViewIfNeeded()
  await expect.poll(() => imgs.evaluateAll(l => l.filter(i => (i as HTMLElement).offsetParent !== null)
    .every(i => (i as HTMLImageElement).complete && (i as HTMLImageElement).naturalWidth > 0))).toBe(true)
  return shown
}

const bgUrl = (page: Page, selector: string) => page.locator(selector).first().evaluate(e => getComputedStyle(e).backgroundImage)
const alpha = (c: string) => {
  // rgba(0, 0, 0, 0.5) | rgb(0 0 0 / 50%) | color(srgb 0 0 0 / 0.5) | oklab(... / 0.5)
  const m = c.match(/\/\s*([\d.]+)(%?)\s*\)/) ?? c.match(/rgba\([^)]*,\s*([\d.]+)()\s*\)/)
  if (!m) return c.startsWith('rgb(') ? 1 : NaN
  return m[2] ? Number(m[1]) / 100 : Number(m[1])
}

for (const scheme of SCHEMES) {
  for (const [vpName, vp] of Object.entries(VIEWPORTS)) {
    test.describe(`${scheme} ${vpName}`, () => {
      test.use({ colorScheme: scheme, ...vp })
      const phone = vpName === 'phone'

      test(`PERF-01 images are WebP and render [${scheme} ${vpName}]`, async ({ page, request }) => {
        const failed: string[] = []
        page.on('response', (r) => {
          if (r.status() >= 400 && /\.(webp|png|svg)(\?|$)/.test(r.url()) && r.url().includes('/images/')) failed.push(`${r.status()} ${r.url()}`)
        })
        const isDark = () => page.locator('html').evaluate(e => e.classList.contains('dark'))

        await test.step('home hero background is hero-bg.webp', async () => {
          await page.goto('/')
          await expect(page.getByRole('heading', { name: '競賽清單 · Circuits' })).toBeVisible()
          expect(await bgUrl(page, 'div[class*="bg-cover"]')).toContain('/images/hero-bg.webp')
          expect((await request.get('/images/hero-bg.webp')).headers()['content-type']).toBe('image/webp')
          await shot(page, `home-${scheme}-${vpName}`)
        })

        await test.step('Mahjong Soul index: bg.webp and theme-matched logo', async () => {
          await page.goto('/games/mahjongsoul')
          await expect(page.getByRole('main')).toBeVisible()
          expect(await bgUrl(page, '[class*="bg-[url"]')).toContain('/images/mahjongSoul/bg.webp')
          await loadedImages(page, '/images/mahjongSoul/logo-')
          const visible = await page.locator('img[src*="/images/mahjongSoul/logo-"]').evaluateAll(l =>
            l.filter(i => getComputedStyle(i).display !== 'none' && (i as HTMLElement).offsetParent !== null).map(i => (i as HTMLImageElement).src.split('/').pop()))
          expect(visible).toHaveLength(1)
          expect(visible[0]).toBe(await isDark() ? 'logo-white.webp' : 'logo-black.webp')
          if (phone) await shot(page, `mahjong-index-${scheme}-phone`)
        })

        await test.step('Plazma Burst index: bg.webp and theme-matched logo', async () => {
          await page.goto('/games/plazmaburst')
          await expect(page.getByRole('main')).toBeVisible()
          expect(await bgUrl(page, '[class*="bg-[url"]')).toContain('/images/plazmaBurst/bg.webp')
          await loadedImages(page, '/images/plazmaBurst/logo-')
          const visible = await page.locator('img[src*="/images/plazmaBurst/logo-"]').evaluateAll(l =>
            l.filter(i => getComputedStyle(i).display !== 'none' && (i as HTMLElement).offsetParent !== null).map(i => (i as HTMLImageElement).src.split('/').pop()))
          expect(visible).toHaveLength(1)
          expect(visible[0]).toBe(await isDark() ? 'logo-white.webp' : 'logo-black.webp')
          if (phone) await shot(page, `plazmaburst-index-${scheme}-phone`)
        })

        await test.step('Mahjong tournament background is bg.webp', async () => {
          await page.goto(MJ_TOURNAMENT)
          await expect(page.getByRole('tab', { name: /Information/ })).toBeVisible()
          expect(await bgUrl(page, 'div[class*="bg-cover"]')).toContain('/images/mahjongSoul/bg.webp')
          await shot(page, `mahjong-tournament-${scheme}-${vpName}`)
        })

        await test.step('skill-test card art is WebP and renders', async () => {
          await page.goto('/activities/skill-test')
          expect(await loadedImages(page, '/images/skill-test/')).toBeGreaterThan(0)
          const srcs = await page.locator('img[src*="/images/skill-test/"]').evaluateAll(l => l.map(i => (i as HTMLImageElement).src))
          for (const s of srcs) expect(s).toMatch(/\.webp$/)
        })

        await test.step('PB2 default avatar file is served as WebP', async () => {
          const res = await request.get('/images/404/default-avatar.webp')
          expect(res.status()).toBe(200)
          expect(res.headers()['content-type']).toBe('image/webp')
        })

        expect(failed).toEqual([])
      })

      test(`PERF-02 background attachment, blur and overlay [${scheme} ${vpName}]`, async ({ page }) => {
        // The page root keeps the picture; the overlay child carries the tint and (md+) the blur.
        const probe = async (rootSel: string) => {
          await expect(page.locator(rootSel).first()).toBeVisible()
          return page.locator(rootSel).first().evaluate((root) => {
            const o = root.firstElementChild as HTMLElement
            return { attachment: getComputedStyle(root).backgroundAttachment, blur: getComputedStyle(o).backdropFilter, tint: getComputedStyle(o).backgroundColor }
          })
        }
        const expectFlat = (r: { attachment: string, blur: string, tint: string }) => {
          if (phone) {
            expect(r.attachment).toBe('scroll')
            expect(r.blur).toBe('none')
          } else {
            expect(r.attachment).toBe('fixed')
            expect(r.blur).toContain('blur')
          }
          return alpha(r.tint)
        }

        const alphas: number[] = []
        await test.step('Mahjong tournament', async () => {
          await page.goto(MJ_TOURNAMENT)
          await expect(page.getByRole('tab', { name: /Information/ })).toBeVisible()
          alphas.push(expectFlat(await probe('div[class*="bg-cover"]')))
        })
        await test.step('Mahjong Soul index', async () => {
          await page.goto('/games/mahjongsoul')
          alphas.push(expectFlat(await probe('[class*="bg-[url"]')))
        })
        await test.step('Plazma Burst index', async () => {
          await page.goto('/games/plazmaburst')
          alphas.push(expectFlat(await probe('[class*="bg-[url"]')))
        })
        await test.step('PB2 tournament', async () => {
          await page.goto(PB2_TOURNAMENT)
          await expect(page.getByRole('tab', { name: /Information/ })).toBeVisible()
          alphas.push(expectFlat(await probe('div[class*="bg-cover"]')))
        })
        // Overlay tints: tournament black/60 on phones vs black/50 desktop; index pages white/80 | black/70 vs white/70 | black/60.
        if (phone) expect(alphas[0]).toBeCloseTo(0.6, 2)
        else expect(alphas[0]).toBeCloseTo(0.5, 2)
        const index = scheme === 'dark' ? (phone ? 0.7 : 0.6) : (phone ? 0.8 : 0.7)
        expect(alphas[1]).toBeCloseTo(index, 2)
        expect(alphas[2]).toBeCloseTo(index, 2)
      })

      test(`PERF-03 text stays readable over the overlay [${scheme} ${vpName}]`, async ({ page }) => {
        // Effective contrast of the breadcrumb/heading text against the page tint composited over the dark photo is
        // judged by the screenshots; here: the main heading has a colour that contrasts with its own opaque-ish card.
        await page.goto('/games/mahjongsoul')
        const heading = page.getByRole('main').getByRole('heading').first()
        await expect(heading).toBeVisible()
        const lum = (c: string) => {
          const [r, g, b] = c.match(/[\d.]+/g)!.slice(0, 3).map(Number).map(v => (v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
          return 0.2126 * r + 0.7152 * g + 0.0722 * b
        }
        const color = await heading.evaluate(e => getComputedStyle(e).color)
        // Worst case backdrop: pure white tint over a white photo (light) or pure black (dark).
        const bg = scheme === 'dark' ? 0 : 1
        const l = lum(color)
        const ratio = (Math.max(l, bg) + 0.05) / (Math.min(l, bg) + 0.05)
        expect(ratio).toBeGreaterThan(4.5)
      })

      test(`PERF-04 avatars are sized and lazy, podium radar and stats render [${scheme} ${vpName}]`, async ({ page }) => {
        const errors = watchErrors(page)
        const avatarReqs: string[] = []
        page.on('request', (r) => {
          if (r.url().includes('cdn.discordapp.com')) avatarReqs.push(r.url())
        })

        await test.step('result tab: list avatars are ?size=64 and lazy', async () => {
          await page.goto(`${MJ_TOURNAMENT}?tab=result`)
          await expect(page.getByRole('tab', { name: /Result/ })).toHaveAttribute('data-state', 'active')
          const lazy = page.locator('img[src*="cdn.discordapp.com"][loading="lazy"]')
          await expect(lazy.first()).toBeAttached()
          const visibleAvatar = lazy.locator('visible=true').first()
          await expect(visibleAvatar).toBeVisible()
          await visibleAvatar.scrollIntoViewIfNeeded()
          await expect.poll(() => avatarReqs.length).toBeGreaterThan(0)
          expect(avatarReqs.every(u => /[?&]size=(64|128)\b/.test(u)), avatarReqs.join('\n')).toBe(true)
          test.info().annotations.push({ type: 'avatar-urls', description: [...new Set(avatarReqs)].join(' | ') })
        })

        await test.step('stats tab: podium radar renders without a layout jump', async () => {
          await page.goto(`${MJ_TOURNAMENT}?tab=stats`)
          const heading = page.getByText('頂尖選手 · Top Performers')
          await expect(heading).toBeVisible()
          await hydrated(page)
          const canvas = page.locator('canvas').first()
          await expect(canvas).toBeVisible()
          // Below the podium: the next section must not move once the radars are painted.
          const next = page.getByText('綜合數據 · Overall')
          await expect(next).toBeVisible()
          const y1 = (await next.boundingBox())!.y
          await expect.poll(async () => (await canvas.boundingBox())?.height ?? 0).toBeGreaterThan(50)
          const y2 = (await next.boundingBox())!.y
          expect(Math.abs(y2 - y1)).toBeLessThan(4)
          await expect(page.getByText('OakWarden').first()).toBeVisible()
        })

        await test.step('PB2 stats tab: player rows load through the anonymous client', async () => {
          await page.goto(`${PB2_TOURNAMENT}?tab=stats`)
          await expect(page.getByText('頂尖選手 · Top Performers')).toBeVisible()
          await expect(page.getByRole('row').nth(2)).toBeVisible()
          expect(await page.getByRole('row').count()).toBeGreaterThan(2)
          await expect(page.getByText('seed_player_').first()).toBeVisible()
          expect(avatarReqs.some(u => /size=128/.test(u))).toBe(true)
        })

        expect(errors).toEqual([])
      })

      test(`PERF-05 no console errors on key pages, header login still renders [${scheme} ${vpName}]`, async ({ page }) => {
        const errors = watchErrors(page)
        const bad: string[] = []
        page.on('response', (r) => {
          if (r.status() >= 400 && r.url().startsWith(new URL(page.url() === 'about:blank' ? 'http://127.0.0.1' : page.url()).origin) && !/_vercel|favicon/.test(r.url())) bad.push(`${r.status()} ${r.url()}`)
        })
        for (const path of ['/', '/games/mahjongsoul', MJ_TOURNAMENT, '/games/plazmaburst', PB2_TOURNAMENT, '/profiles/900000000000000002', '/activities/skill-test']) {
          await test.step(`open ${path}`, async () => {
            await page.goto(path)
            await expect(page.getByRole('main')).toBeVisible()
            await hydrated(page)
            // Phones fold the header actions into a menu; either way a login control must exist in the page.
            await expect(page.locator('header').first()).toBeVisible()
          })
        }
        await page.goto('/')
        // Desktop: the header button. Phones hide it and show the same button inside the menu (HDR-10/11).
        if (phone) {
          await page.getByRole('button', { name: '開啟選單' }).click()
          await expect(page.getByRole('dialog').getByRole('button', { name: 'Discord 登入' })).toBeVisible()
        } else {
          await expect(page.locator('header').getByRole('button', { name: 'Discord 登入' })).toBeVisible()
        }
        expect(errors).toEqual([])
        expect(bad).toEqual([])
      })
    })
  }
}
