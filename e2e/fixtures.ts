// Every spec imports `test` from here instead of '@playwright/test'.
// Images from Supabase Storage are answered locally with a tiny placeholder, so a run costs ~0 bytes of storage egress.
// Non-image objects (.md penalty posts, JSON, CTF files) pass through untouched.
// A spec that needs the real image opts out with one line:  test.use({ stubStorageImages: false })
import { test as base } from '@playwright/test'

export { expect } from '@playwright/test'

const STORAGE = 'https://*.supabase.co/storage/v1/object/public/**'
const IMAGE_EXT = /\.(png|jpe?g|gif|webp|svg|avif|ico)$/i
const b64 = (s: string) => Buffer.from(s, 'base64')

const PNG = { type: 'image/png', body: b64('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==') }
const GIF = { type: 'image/gif', body: b64('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7') }
const SVG = { type: 'image/svg+xml', body: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>') }

function placeholder(path: string) {
  const ext = path.match(IMAGE_EXT)?.[1].toLowerCase()
  return ext === 'gif' ? GIF : ext === 'svg' ? SVG : PNG
}

export const test = base.extend<{ stubStorageImages: boolean }>({
  stubStorageImages: [true, { option: true }],
  context: async ({ context, stubStorageImages }, use) => {
    if (stubStorageImages) {
      await context.route(STORAGE, (route) => {
        const req = route.request()
        const path = new URL(req.url()).pathname
        if (req.resourceType() !== 'image' && !IMAGE_EXT.test(path)) return route.fallback()
        const { type, body } = placeholder(path)
        return route.fulfill({ status: 200, contentType: type, body, headers: { 'access-control-allow-origin': '*' } })
      })
    }
    await use(context)
  },
})
