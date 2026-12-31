// Every spec imports `test` from here instead of '@playwright/test'.
// Images from Supabase Storage are answered locally with a tiny placeholder, so a run costs ~0 bytes of storage egress.
// Non-image objects (.md penalty posts, JSON, CTF files) pass through untouched.
// A spec that needs the real image opts out with one line:  test.use({ stubStorageImages: false })
import { appendFileSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { test as base, type APIRequestContext } from '@playwright/test'

export { expect } from '@playwright/test'

const STORAGE = 'https://*.supabase.co/storage/v1/object/public/**'
const YOUTUBE = /^https:\/\/www\.youtube(-nocookie)?\.com\//
const IMAGE_EXT = /\.(png|jpe?g|gif|webp|svg|avif|ico)$/i
const b64 = (s: string) => Buffer.from(s, 'base64')

const PNG = { type: 'image/png', body: b64('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==') }
const GIF = { type: 'image/gif', body: b64('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7') }
const SVG = { type: 'image/svg+xml', body: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>') }

function placeholder(path: string) {
  const ext = path.match(IMAGE_EXT)?.[1].toLowerCase()
  return ext === 'gif' ? GIF : ext === 'svg' ? SVG : PNG
}

// Path of a file a test writes, inside this run's output folder. Playwright creates that folder lazily.
export function runFile(...parts: string[]) {
  const file = join(test.info().project.outputDir, ...parts)
  mkdirSync(dirname(file), { recursive: true })
  return file
}

// Cost meter: how many requests to the tested site each test made. One line per test goes to requests.ndjson,
// scripts/e2e-summary.mjs adds them up for the job summary. Counts what the browser asked the site for (an upper
// bound: route-mocked requests are counted too) plus the calls made through the `request` fixture.
const API_CALLS = new Set(['get', 'post', 'put', 'patch', 'delete', 'head', 'fetch'])
const logRequests = (line: { documents?: number, browser?: number, api?: number }) => {
  try {
    appendFileSync(runFile('requests.ndjson'), JSON.stringify(line) + '\n')
  } catch {
    // intentionally empty: the meter must never fail a test
  }
}

export const test = base.extend<{ stubStorageImages: boolean }>({
  stubStorageImages: [true, { option: true }],
  // Wraps the built-in `request` fixture so each get/post/... is counted.
  request: async ({ request }, use) => {
    let api = 0
    await use(new Proxy(request, {
      get(target, prop) {
        const v = Reflect.get(target, prop, target)
        if (typeof v !== 'function') return v
        return (...args: unknown[]) => {
          if (typeof prop === 'string' && API_CALLS.has(prop)) api++
          return (v as (...a: unknown[]) => unknown).apply(target, args)
        }
      }
    }) as APIRequestContext)
    logRequests({ api })
  },
  context: async ({ context, stubStorageImages, baseURL }, use) => {
    const origin = baseURL ? new URL(baseURL).origin : ''
    const seen = { documents: 0, browser: 0 }
    context.on('request', (r) => {
      if (!r.url().startsWith(origin)) return
      seen.browser++
      if (r.resourceType() === 'document') seen.documents++
    })
    if (stubStorageImages) {
      await context.route(STORAGE, (route) => {
        const req = route.request()
        const path = new URL(req.url()).pathname
        if (req.resourceType() !== 'image' && !IMAGE_EXT.test(path)) return route.fallback()
        const { type, body } = placeholder(path)
        return route.fulfill({ status: 200, contentType: type, body, headers: { 'access-control-allow-origin': '*' } })
      })
    }
    // A YouTube embed on a page (tournament info posts) must not load the real player: answer it with an empty page.
    await context.route(YOUTUBE, route => route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>stub</title>' }))
    await use(context)
    logRequests(seen)
  }
})
