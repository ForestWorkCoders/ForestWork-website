// Checks on the shared helpers themselves. The pages are static HTML served by page.route: no server, no database.
import { noHScroll } from './helpers'
import { expect, test } from './fixtures'

test('HELP-01 noHScroll passes a page that fits and fails one that scrolls sideways', async ({ page }) => {
  await page.route('http://layout.test/*', (route) => {
    const width = new URL(route.request().url()).pathname === '/wide' ? '1400px' : '100%'
    return route.fulfill({ contentType: 'text/html', body: `<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><body style="margin:0"><div style="width:${width};height:10px"></div>` })
  })
  await page.goto('http://layout.test/fits')
  await noHScroll(page)
  await page.goto('http://layout.test/wide')
  await expect(noHScroll(page)).rejects.toThrow('scrollWidth 1400')
})
