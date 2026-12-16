// SEO, redirects and unauthenticated API guards. HTTP only (desktop project), nothing is followed to Discord.
// The POST probes carry no cookie and an empty body: they must be REJECTED and can never write.
import type { APIRequestContext } from '@playwright/test'
import { test, expect } from './fixtures'
import { PUBLIC_PAGES, firstTournament, get, html, isLocal, isPreview, sitemapPaths } from './helpers'

const meta = (body: string, attr: 'property' | 'name', key: string) =>
  [...body.matchAll(new RegExp(`<meta[^>]+${attr}="${key}"[^>]+content="([^"]*)"`, 'g'))].map((m) => m[1])
const canonicals = (body: string) => [...body.matchAll(/<link[^>]+rel="canonical"[^>]+href="([^"]*)"/g)].map((m) => m[1])
const noFollow = (request: APIRequestContext, path: string) => get(request, path, { maxRedirects: 0 })
const pathOf = (loc: string) => new URL(loc, 'http://x').pathname

test.describe('seo', () => {
  test('SEO-01 robots.txt blocks /api/ and has a Sitemap line, lets Gartic /data json through', async ({ request }) => {
    const body = await (await get(request, '/robots.txt')).text()
    expect(body).toMatch(/^Sitemap: https?:\/\/\S+\/sitemap\.xml$/m)
    expect(body).toMatch(/^Disallow: \/api\/$/m)
    expect(body).toMatch(/^Allow: \/data\/\*\.json\$$/m)
  })

  // Preview builds send X-Robots-Tag: noindex on every route (nuxt.config.ts routeRules '/**'), and @nuxtjs/sitemap drops noindex routes: the preview sitemap is empty by design.
  test('SEO-02 sitemap lists static pages, tournaments and Gartic replays at their real URLs', async ({ request }) => {
    test.skip(isPreview(), 'preview deployments are noindex, so their sitemap is empty; production is checked')
    const paths = await sitemapPaths(request)
    expect(paths.length).toBeGreaterThanOrEqual(60)
    for (const p of ['/', '/brand', '/games/ctf', '/games/garticphone', '/games/mahjongsoul', '/games/plazmaburst', '/games/minecraftsmp']) expect(paths).toContain(p)
    expect(paths.filter((p) => p.startsWith('/games/mahjongsoul/tournaments/')).length).toBeGreaterThanOrEqual(1)
    expect(paths.filter((p) => p.startsWith('/games/plazmaburst/tournaments/')).length).toBeGreaterThanOrEqual(1)
    expect(paths.filter((p) => /^\/games\/garticphone\/\d{4}-\d{2}-phase_\d+$/.test(p)).length).toBeGreaterThanOrEqual(30)
    expect(paths.filter((p) => p.includes('gartic-phone') || p.includes('gartic_phone'))).toEqual([])
  })

  test('SEO-03 a sample of sitemap URLs answers 200', async ({ request }) => {
    test.skip(isPreview(), 'preview deployments are noindex, so their sitemap is empty; production is checked')
    const paths = await sitemapPaths(request)
    const pick = (re: RegExp, n: number) => paths.filter((p) => re.test(p)).slice(0, n)
    const sample = [...pick(/^\/($|brand|games\/[a-z]+$)/, 8), ...pick(/\/tournaments\//, 3), ...pick(/garticphone\/\d/, 3), ...pick(/\/(rules|how-to|players)/, 3)]
    expect(sample.length).toBeGreaterThanOrEqual(10)
    for (const p of sample) expect((await get(request, p)).status(), p).toBe(200)
  })

  test('SEO-04 every page has one og:url and one canonical, and they match its own path', async ({ request }) => {
    const t = await firstTournament(request, 'mahjongsoul')
    for (const p of [...PUBLIC_PAGES, t]) {
      const body = await html(request, p)
      const og = meta(body, 'property', 'og:url')
      const can = canonicals(body)
      expect(og, p).toHaveLength(1)
      expect(can, p).toHaveLength(1)
      expect(og[0], p).toBe(can[0])
      expect(pathOf(og[0]).replace(/\/$/, '') || '/', p).toBe(p)
    }
  })

  test('SEO-05 a stray query string does not leak into the canonical URL', async ({ request }) => {
    const body = await html(request, '/games/mahjongsoul/?tab=x')
    expect(pathOf(canonicals(body)[0])).toBe('/games/mahjongsoul')
    expect(canonicals(body)[0]).not.toContain('?')
  })

  test('SEO-06 share image of each page loads as an image; CTF has its own image', async ({ request }) => {
    const t = await firstTournament(request, 'plazmaburst')
    for (const p of ['/', '/games/ctf', '/games/minecraftsmp', '/games/mahjongsoul', t]) {
      const img = meta(await html(request, p), 'property', 'og:image')
      expect(img, p).toHaveLength(1)
      const res = await get(request, img[0])
      expect(res.status(), `${p} -> ${img[0]}`).toBe(200)
      expect(res.headers()['content-type'], p).toMatch(/^image\//)
    }
    expect(meta(await html(request, '/games/ctf'), 'property', 'og:image')[0]).toMatch(/\/images\/share\/ctf\.png$/)
    expect(meta(await html(request, '/'), 'property', 'og:image')[0]).not.toMatch(/ctf\.png$/)
  })

  test('SEO-07 home has twitter card, theme colour, og title and description', async ({ request }) => {
    const body = await html(request, '/')
    expect(meta(body, 'name', 'twitter:card')).toHaveLength(1)
    expect(meta(body, 'property', 'og:description')).toHaveLength(1)
    expect(meta(body, 'name', 'theme-color').length).toBeGreaterThanOrEqual(1)
    expect(meta(body, 'property', 'og:title')[0]).toBe('林間小鎮 · ForestWork')
  })

  test('SEO-08 icons, manifest and share images are served with the right content type', async ({ request }) => {
    const m = await get(request, '/site.webmanifest')
    expect(m.status()).toBe(200)
    expect(await m.json()).toEqual(expect.objectContaining({ icons: expect.any(Array) }))
    for (const p of ['/favicon.ico', '/images/share/forestwork-share.png', '/images/share/ctf.png']) {
      const res = await get(request, p)
      expect(res.status(), p).toBe(200)
      expect(res.headers()['content-type'], p).toMatch(/^image\//)
    }
  })

  test('SEO-12 home head has og:type and og:site_name', async ({ request }) => {
    const body = await html(request, '/')
    expect(meta(body, 'property', 'og:type')).toHaveLength(1)
    expect(meta(body, 'property', 'og:site_name')).toHaveLength(1)
  })

  // FINDING: the home <head> links neither /site.webmanifest nor any icon (v5.0 site-icons); only the /favicon.ico fallback works.
  test.fixme('SEO-13 home head links the web manifest and icons', async ({ request }) => {
    const body = await html(request, '/')
    expect(body).toMatch(/<link[^>]+rel="manifest"/)
    expect(body).toMatch(/<link[^>]+rel="(icon|apple-touch-icon)"/)
  })

  test('SEO-09 pages carry no hot-linked images from imgur, yo-star or fandom', async ({ request }) => {
    for (const p of ['/', '/games/minecraftsmp', '/games/ctf', '/games/plazmaburst', '/games/mahjongsoul']) {
      expect(await html(request, p), p).not.toMatch(/imgur\.com|static\.wikia|fandom\.com|yo-star\.com\/[^"']+\.(png|jpe?g|webp)/)
    }
  })

  test('SEO-10 Vercel analytics and speed-insights scripts are served', async ({ request }) => {
    test.skip(isLocal(), 'the /_vercel/* scripts exist only on Vercel, not on a local server')
    for (const p of ['/_vercel/insights/script.js', '/_vercel/speed-insights/script.js']) expect((await get(request, p)).status(), p).toBe(200)
  })

  test('SEO-11 each page has its own title', async ({ request }) => {
    const titles = new Map<string, string>()
    for (const p of PUBLIC_PAGES.filter((x) => x !== '/games/garticphone')) {
      titles.set(p, (await html(request, p)).match(/<title>([^<]*)<\/title>/)![1])
    }
    expect(new Set(titles.values()).size, JSON.stringify([...titles])).toBeGreaterThanOrEqual(PUBLIC_PAGES.length - 3)
  })
})

test.describe('redirects', () => {
  const cases: Array<[string, number, RegExp]> = [
    ['/pages/others/Puzzles', 301, /^\/games\/ctf$/],
    ['/pages/others/Puzzles/x', 301, /^\/games\/ctf$/],
    ['/pages/event_week/foo', 302, /^\/games\/mahjongsoul$/],
    ['/gartic_phone', 301, /^\/games\/garticphone$/],
    ['/league_result?league_year=2024&league_month=sep', 301, /^\/games\/mahjongsoul\/tournaments\/[0-9a-f-]{36}$/],
    ['/teams?season_param=3', 301, /^\/games\/mahjongsoul\/tournaments\/[0-9a-f-]{36}$/],
    ['/pages/match_date?2025apr', 301, /^\/games\/mahjongsoul\/tournaments\/[0-9a-f-]{36}$/],
    ['/fwmp_result?league=2025', 301, /^\/games\/mahjongsoul\/tournaments\/[0-9a-f-]{36}$/],
    ['/brand/svg/logo-light.svg', 301, /^\/brand\/svg\/logo-white\.svg$/],
    ['/brand/svg/logo-dark.svg', 301, /^\/brand\/svg\/logo-black\.svg$/],
    ['/brand/svg/text-en-light.svg', 301, /^\/brand\/svg\/text-en-white\.svg$/],
    ['/brand/svg/text-en-dark.svg', 301, /^\/brand\/svg\/text-en-black\.svg$/],
    ['/brand/svg/text-zh-light.svg', 301, /^\/brand\/svg\/text-zh-white\.svg$/],
    ['/brand/svg/text-zh-dark.svg', 301, /^\/brand\/svg\/text-zh-black\.svg$/],
  ]
  for (const [from, status, to] of cases) {
    test(`RED-01 ${from} answers ${status} to its new page`, async ({ request }) => {
      const res = await noFollow(request, from)
      expect(res.status()).toBe(status)
      expect(pathOf(res.headers()['location'])).toMatch(to)
    })
  }

  test('RED-02 redirect targets resolve to 200', async ({ request }) => {
    for (const from of ['/league_result?league_year=2024&league_month=sep', '/gartic_phone', '/pages/others/Puzzles']) {
      const loc = (await noFollow(request, from)).headers()['location']
      expect((await get(request, pathOf(loc))).status(), from).toBe(200)
    }
  })
})

test.describe('login redirect state (never followed to Discord)', () => {
  const login = (request: APIRequestContext, q: string) => noFollow(request, `/api/auth/discord/login${q}`)
  const stateCookie = (set: string) => set.match(/fw_oauth_state=([0-9a-f]+)\.([A-Za-z0-9_-]*)/)!
  const returnPath = (set: string) => Buffer.from(stateCookie(set)[2], 'base64url').toString()

  test('AUTH-01 login answers 302 to Discord with a 32-char state matching an HttpOnly cookie', async ({ request }) => {
    const res = await login(request, '?redirect=/brand')
    expect(res.status()).toBe(302)
    const loc = new URL(res.headers()['location'])
    expect(loc.host).toBe('discord.com')
    expect(loc.searchParams.get('state')).toMatch(/^[0-9a-f]{32}$/)
    const set = res.headers()['set-cookie']
    expect(set).toMatch(/HttpOnly/i)
    expect(set).toMatch(/Path=\/api\/auth\/discord/)
    expect(stateCookie(set)[1]).toBe(loc.searchParams.get('state'))
    expect(returnPath(set)).toBe('/brand')
  })

  test('AUTH-02 safe return paths are kept', async ({ request }) => {
    for (const p of ['/games/ctf', '/tools/giveaway?x=1']) {
      expect(returnPath((await login(request, `?redirect=${encodeURIComponent(p)}`)).headers()['set-cookie']), p).toBe(p)
    }
  })

  test('AUTH-03 no redirect, protocol-relative and backslash return values fall back to /', async ({ request }) => {
    for (const q of ['', '?redirect=//evil.com', '?redirect=/%5Cevil.com', '?redirect=https://evil.com']) {
      expect(returnPath((await login(request, q)).headers()['set-cookie']), q).toBe('/')
    }
  })

  test('AUTH-04 callback without the state cookie goes back to login, not to a session', async ({ request }) => {
    const res = await noFollow(request, '/api/auth/discord/callback')
    expect(res.status()).toBe(302)
    expect(res.headers()['location']).toContain('/api/auth/discord/login')
    expect(res.headers()['set-cookie'] ?? '').not.toContain('fw_session=')
  })

  test('AUTH-05 GET /api/auth/logout is not a route (logout is POST only)', async ({ request }) => {
    expect((await get(request, '/api/auth/logout')).status()).toBe(404)
  })
})

test.describe('unauthenticated API guards', () => {
  test('AUTH-06 POST /api/giveaway/pull without a login answers 401', async ({ request }) => {
    expect((await request.post('/api/giveaway/pull', { data: {} })).status()).toBe(401)
  })

  test('AUTH-07 POST /api/ctf/submit without a login answers 401', async ({ request }) => {
    expect((await request.post('/api/ctf/submit', { data: {} })).status()).toBe(401)
  })

  test('AUTH-08 POST /api/activities/submit with an empty body is rejected (4xx), never accepted', async ({ request }) => {
    const status = (await request.post('/api/activities/submit', { data: {} })).status()
    expect(status).toBeGreaterThanOrEqual(400)
    expect(status).toBeLessThan(500)
  })

  test('AUTH-09 /api/mahjong/me and /api/auth/me report logged out for no, forged and unsigned cookies', async ({ request }) => {
    for (const cookie of [undefined, 'fw_session=forged.forged', 'fw_session=eyJpZCI6IjEifQ', 'fw_session=abc.def']) {
      const headers = cookie ? { Cookie: cookie } : undefined
      const me = await get(request, '/api/mahjong/me', { headers })
      expect(me.status(), String(cookie)).toBe(200)
      expect((await me.json()).loggedIn, String(cookie)).toBe(false)
      expect((await (await get(request, '/api/auth/me', { headers })).json()).authenticated, String(cookie)).toBe(false)
    }
  })

  test('AUTH-10 malformed session cookies never give a 500 on pages or API', async ({ request }) => {
    for (const cookie of ['fw_session=abc.def', 'fw_session=abc.dGVzdA', 'fw_session=%%%', 'fw_session=.', 'fw_session=a.b.c.d']) {
      for (const p of ['/', '/api/auth/me', '/api/mahjong/me']) {
        expect((await get(request, p, { headers: { Cookie: cookie } })).status(), `${p} ${cookie}`).toBe(200)
      }
    }
  })

  test('AUTH-11 cron endpoint without the secret answers 401', async ({ request }) => {
    expect((await get(request, '/api/cron/sync-curse')).status()).toBe(401)
  })

  test('AUTH-12 skill-test leaderboard answers for a valid module and 400 for an invalid one', async ({ request }) => {
    const ok = await get(request, '/api/activities/leaderboard?moduleId=1')
    expect(ok.status()).toBe(200)
    expect(await ok.json()).toEqual(expect.objectContaining({ success: true, moduleId: 1, leaderboard: expect.any(Array) }))
    expect((await get(request, '/api/activities/leaderboard?moduleId=99')).status()).toBe(400)
  })

  test('AUTH-13 an unknown API route is a JSON 404', async ({ request }) => {
    const res = await get(request, '/api/definitely-not-a-route')
    expect(res.status()).toBe(404)
    expect(res.headers()['content-type']).toContain('application/json')
  })
})
