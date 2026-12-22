// Every `*.write.spec.ts` imports `test` from here. An automatic fixture checks the base URL before the test body runs,
// so a write spec pointed at a deployed site fails with the reason and sends nothing. (playwright.config.ts also leaves
// these files out of such runs; this is the second lock.) Never tag a write spec @smoke: smoke runs against production.
import { test as base } from './fixtures'
import { assertWriteAllowed } from './writeGuard'

export { expect } from './fixtures'

export const test = base.extend<{ writeGuard: void }>({
  writeGuard: [async ({}, use, testInfo) => {
    assertWriteAllowed(testInfo.project.use.baseURL)
    await use()
  }, { auto: true }],
})
