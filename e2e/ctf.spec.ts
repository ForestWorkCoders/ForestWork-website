// CTF terminal (/games/ctf), CTF Discord Activity host (/activities/ctf) and the Activity launch redirect.
// Read-only: the terminal's `submit`, `login` and `logout` commands are never typed. Fake Discord ids (f1/i1) only.
import type { Page } from '@playwright/test'
import { test, expect } from './fixtures'
import { get, hydrated, noHScroll, stubClipboard, watchErrors, watchWrites } from './helpers'

const CTF = '/games/ctf'
const LAUNCH = '/?frame_id=f1&instance_id=i1&platform=desktop'
const input = (page: Page) => page.locator('main input[type="text"]')
const term = (page: Page) => page.locator('main').last()
async function run(page: Page, cmd: string) {
  await input(page).fill(cmd)
  await input(page).press('Enter')
}
async function openTerminal(page: Page) {
  await stubClipboard(page)
  await page.goto(CTF)
  await expect(input(page)).toBeVisible()
  await hydrated(page) // the SSR input shows at once; Enter pressed before hydration is dropped
}

test.describe('ctf terminal', () => {
  test('CTF-01 terminal page: title, site header and footer, EXIT SESSION link, boot text', { tag: '@smoke' }, async ({ page }) => {
    await openTerminal(page)
    await expect(page).toHaveTitle(/^FORESTWORK \/\/ CTF/)
    await expect(page.getByRole('banner').first()).toBeVisible()
    await expect(page.getByRole('contentinfo')).toBeVisible()
    await expect(page.getByRole('link', { name: '[EXIT SESSION]' })).toHaveAttribute('href', '/')
    await expect(term(page)).toContainText('FORESTWORK_OS')
  })

  test('CTF-02 help lists login, logout and the whois quoting hint; whoami says guest', async ({ page, isMobile }) => {
    test.skip(isMobile, 'desktop project only')
    await openTerminal(page)
    await run(page, 'help')
    await expect(page.getByText(/^\s*login\s+Discord登入/m)).toBeVisible()
    await expect(page.getByText(/^\s*logout\s+登出當前操作員會話/m)).toBeVisible()
    await expect(page.getByText('名稱含空格可加引號')).toBeVisible()
    await run(page, 'whoami')
    await expect(page.getByText('OPERATOR: Anonymous Guest. Type \'login\' to authenticate.')).toBeVisible()
  })

  test('CTF-03 ls shows the challenge directory; ls challenges lists week folders and welcome-root', async ({ page, isMobile }) => {
    test.skip(isMobile, 'desktop project only')
    // The terminal takes input at once but fills challenges/ only after GET /api/ctf/challenges returns (Terminal.vue hydrateChallenges).
    const hydrated = page.waitForResponse(r => new URL(r.url()).pathname === '/api/ctf/challenges')
    await openTerminal(page)
    await run(page, 'ls')
    await expect(page.getByText('challenges/  readme.txt')).toBeVisible()
    await (await hydrated).finished()
    await run(page, 'ls challenges')
    await expect(term(page)).toContainText('week-1/')
    await expect(term(page)).toContainText('welcome-root/')
  })

  test('CTF-04 cat .flag_sample.txt prints the public sample flag', async ({ page, isMobile }) => {
    test.skip(isMobile, 'desktop project only')
    await openTerminal(page)
    await run(page, 'cat .flag_sample.txt')
    await expect(term(page)).toContainText(/PBCTF\{[^}]+\}/)
  })

  test('CTF-05 scoreboard prints ranked rows; unknown command is rejected', async ({ page, isMobile }) => {
    test.skip(isMobile, 'desktop project only')
    await openTerminal(page)
    await run(page, 'scoreboard')
    await expect(page.getByText(/#1\s+\S+\s+\d+\s+\d+ pts/)).toBeVisible()
    await run(page, 'nope')
    await expect(page.getByText('command not found: nope')).toBeVisible()
  })

  test('CTF-06 a read-only terminal session sends no non-GET request, no Authorization header, no console errors', async ({ page, isMobile }) => {
    test.skip(isMobile, 'desktop project only')
    const errors = watchErrors(page)
    const writes = watchWrites(page)
    page.on('request', (r) => {
      if (new URL(r.url()).pathname.startsWith('/api/ctf/') && r.headers()['authorization']) writes.push(`auth header ${new URL(r.url()).pathname}`)
    })
    await openTerminal(page)
    for (const c of ['help', 'whoami', 'ls challenges', 'scoreboard']) await run(page, c)
    await expect(page.getByText(/#1\s+\S+\s+\d+\s+\d+ pts/)).toBeVisible()
    expect(writes).toEqual([])
    expect(errors).toEqual([])
  })

  test('CTF-07 phone: mobile banner shows and [ACK/OK] dismisses it; no sideways scroll', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'phone project only')
    await page.setViewportSize({ width: 375, height: 812 })
    await openTerminal(page)
    const banner = page.getByText(/檢測到行動裝置 \/ 平板設備/)
    await expect(banner).toBeVisible()
    await noHScroll(page)
    await page.getByRole('button', { name: '[ACK/OK]' }).click()
    await expect(banner).toBeHidden()
  })
})

test.describe('ctf whois (API route-mocked: nothing reaches production)', () => {
  const PROFILE = { found: true, rank: 7, totalScore: 350, solvesCount: 1, solves: [{ title: 'Fake Chal One', category: 'web', points: 200, solvedAt: '2026-01-02T03:04:05Z' }] }
  const KNOWN = ['aozora lycans', 'swifty']
  const cases: Array<[string, string, string[]]> = [
    ['unquoted two-word name', 'whois aozora lycans', ['aozora lycans']],
    ['double-quoted name', 'whois "aozora lycans"', ['aozora lycans']],
    ['single-quoted name', 'whois \'aozora lycans\'', ['aozora lycans']],
    ['extra spaces collapse', 'whois   aozora    lycans', ['aozora lycans']],
    ['single word unchanged', 'whois swifty', ['swifty']]
  ]
  async function mock(page: Page) {
    const operators: string[] = []
    await page.route('**/api/ctf/challenges', r => r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }))
    await page.route('**/api/ctf/whois*', (r) => {
      const op = new URL(r.request().url()).searchParams.get('operator') ?? ''
      operators.push(op)
      return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(KNOWN.includes(op) ? { ...PROFILE, accountId: op } : { found: false }) })
    })
    await openTerminal(page)
    return operators
  }

  for (const [name, cmd, expected] of cases) {
    test(`CTF-08 whois ${name}`, async ({ page, isMobile }) => {
      test.skip(isMobile, 'desktop project only')
      const operators = await mock(page)
      await run(page, cmd)
      await expect(page.getByText(`玩家暱稱 : ${expected[0]}`)).toBeVisible()
      await expect(page.getByText('Fake Chal One')).toBeVisible()
      expect(operators).toEqual(expected)
    })
  }

  test('CTF-09 whois with only quotes falls back to the default target, never operator="\\"\\""', async ({ page, isMobile }) => {
    test.skip(isMobile, 'desktop project only')
    const operators = await mock(page)
    await run(page, 'whois ""')
    await expect(page.getByText('[-] 玩家 "" 不存在、或尚未解出任何一道題目。')).toBeVisible()
    expect(operators).toEqual([''])
  })
})

test.describe('ctf api (guest GETs)', () => {
  test('CTF-10 leaderboard returns ranked rows', { tag: '@smoke' }, async ({ request }) => {
    const rows = await (await get(request, '/api/ctf/leaderboard')).json()
    expect(rows.length).toBeGreaterThanOrEqual(1)
    expect(rows[0]).toEqual(expect.objectContaining({ rank: 1, username: expect.any(String), score: expect.any(Number) }))
  })

  test('CTF-11 guest challenge list has the expected shape and ignores an operator parameter', { tag: '@smoke' }, async ({ request }) => {
    const base = await (await get(request, '/api/ctf/challenges')).json()
    const spoof = await (await get(request, '/api/ctf/challenges?operator=someone')).json()
    expect(base.length).toBeGreaterThanOrEqual(1)
    expect(base[0]).toEqual(expect.objectContaining({ id: expect.any(String), title: expect.any(String), category: expect.any(String) }))
    expect(spoof.map((c: { id: string }) => c.id)).toEqual(base.map((c: { id: string }) => c.id))
  })

  test('CTF-12 whois answers 200 not-found for an unknown name and for a numeric id', async ({ request }) => {
    for (const op of ['zzzz_nobody_here', '123456789012345678']) {
      const res = await get(request, `/api/ctf/whois?operator=${op}`)
      expect(res.status()).toBe(200)
      expect(await res.json()).toEqual({ found: false })
    }
  })
})

test.describe('discord activity host', () => {
  test.skip(({ isMobile }) => isMobile, 'desktop project only')
  const CSP = 'frame-ancestors \'self\' https://*.discordsays.com https://discord.com'

  test('ACT-01 /activities/* send the Discord frame-ancestors CSP and no X-Frame-Options', async ({ request }) => {
    for (const p of ['/activities/ctf?frame_id=abc', '/activities/skill-test', '/activities/skill-test?frame_id=abc']) {
      const h = (await get(request, p)).headers()
      expect(h['content-security-policy'], p).toContain(CSP)
      expect(h['x-frame-options'], p).toBeUndefined()
    }
  })

  test('ACT-02 /activities/ctf without a query goes to /games/ctf', async ({ page }) => {
    await page.goto('/activities/ctf')
    await expect(page).toHaveURL(/\/games\/ctf$/)
    await expect(page.getByRole('link', { name: '[EXIT SESSION]' })).toBeVisible()
  })

  test('ACT-03 launch URL loads exactly one document, loads once and ends on /activities/ctf with params intact', { tag: '@smoke' }, async ({ page }) => {
    const docs: string[] = []
    let loads = 0
    page.on('request', (r) => {
      if (r.resourceType() === 'document' && r.frame() === page.mainFrame()) docs.push(new URL(r.url()).pathname)
    })
    page.on('load', () => loads++)
    await page.goto(LAUNCH)
    await expect(page).toHaveURL(/\/activities\/ctf\?frame_id=f1&instance_id=i1&platform=desktop$/)
    await expect(page.getByText(/Signing in through Discord|sign in through Discord/)).toBeVisible()
    expect(docs).toEqual(['/'])
    expect(loads).toBe(1)
  })

  test('ACT-04 plain / and /?foo=frame_id stay on the home page', async ({ page }) => {
    for (const p of ['/', '/?foo=frame_id']) {
      await page.goto(p)
      await expect(page.getByRole('heading', { name: '競賽清單 · Circuits' })).toBeVisible()
      expect(new URL(page.url()).pathname).toBe('/')
    }
  })

  test('ACT-05 frame_id only: server HTML says signing in; no site chrome or EXIT SESSION', async ({ page, request }) => {
    expect(await (await get(request, '/activities/ctf?frame_id=test')).text()).toContain('Signing in through Discord')
    const errors = watchErrors(page)
    await page.goto('/activities/ctf?frame_id=test')
    await expect(page.getByText('Couldn\'t sign in through Discord. Close and relaunch the Activity.')).toBeVisible({ timeout: 15_000 })
    await expect(page.getByRole('banner')).toHaveCount(0)
    await expect(page.getByRole('contentinfo')).toHaveCount(0)
    await expect(page.getByRole('link', { name: '[EXIT SESSION]' })).toHaveCount(0)
    expect(errors.filter(e => !e.includes('[Activity Auth Error]'))).toEqual([])
  })

  test.describe('small window overlay', () => {
    const overlay = (page: Page) => page.getByRole('status', { includeHidden: true }).filter({ hasText: 'SYSTEM_HALT' })
    const URL_ = '/activities/ctf?frame_id=test'

    for (const [h, visible] of [[190, true], [329, true], [330, false]] as const) {
      test(`ACT-06 340x${h}: overlay ${visible ? 'shown' : 'hidden'}`, async ({ page }) => {
        await page.setViewportSize({ width: 340, height: h })
        await page.goto(URL_)
        await expect(page.getByText('Couldn\'t sign in through Discord. Close and relaunch the Activity.')).toBeAttached()
        if (visible) {
          await expect(overlay(page)).toBeVisible()
          await expect(overlay(page)).toContainText('目前視窗高度受限，無法使用 CTF 終端。')
        } else {
          await expect(overlay(page)).toBeHidden()
        }
      })
    }

    test('ACT-07 1280x800: overlay hidden; at 340x190 its text is at least 12px', async ({ page }) => {
      await page.goto(URL_)
      await expect(overlay(page)).toBeHidden()
      await page.setViewportSize({ width: 340, height: 190 })
      await expect(overlay(page)).toBeVisible()
      const sizes = await overlay(page).locator('*').evaluateAll(els => els.filter(e => e.children.length === 0 && e.textContent?.trim()).map(e => parseFloat(getComputedStyle(e).fontSize)))
      expect(sizes.length).toBeGreaterThan(0)
      for (const s of sizes) expect(s).toBeGreaterThanOrEqual(12)
    })
  })
})
