// Every `*.write.spec.ts` imports `test` from here. An automatic fixture checks the base URL before the test body runs,
// so a write spec pointed at a deployed site fails with the reason and sends nothing. (playwright.config.ts also leaves
// these files out of such runs; this is the second lock.) Never tag a write spec @smoke: smoke runs against production.
import { test as base } from './fixtures'
import { assertWriteAllowed } from './writeGuard'

export { expect } from './fixtures'

// Playwright needs a void fixture value and a destructuring first argument, so one rule each is off for these lines.
// eslint-disable-next-line @typescript-eslint/no-invalid-void-type
export const test = base.extend<{ writeGuard: void }>({
  // eslint-disable-next-line no-empty-pattern
  writeGuard: [async ({}, use, testInfo) => {
    assertWriteAllowed(testInfo.project.use.baseURL)
    await use()
  }, { auto: true }]
})
