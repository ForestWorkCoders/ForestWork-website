// Saving a profile edit on the local stack (WL26e, #445). WRITES member_profiles.bond_status and intro of seeded member moss_knight.
// Runs only via `pnpm e2e:local`. The tests run in parallel workers, so each writes a member no other test touches: PEW-01 moss_knight,
// PEW-03 fern_walker; PEW-02 (refusals only) and PEW-03's "other member" read ember_fox, whom nothing writes.
// Each test puts the two texts back (both empty in the seed) so a rerun on the same database still passes.
import type { BrowserContext } from '@playwright/test'
import { test, expect } from './write-fixtures'
import { hydrated } from './helpers'
import { MEMBERS, signInAs } from './session'

const ID = MEMBERS.moss.id // PEW-01's member
const PATCH = '/api/members/me/profile'
const saved = async (context: BrowserContext, id = ID) => {
  const p = await (await context.request.get(`/api/members/${id}/profile`)).json()
  return { bond_status: p.bond_status, intro: p.intro }
}

test.describe('profile edit (writes)', () => {
  test('PEW-01 owner edits bond and intro in the dialog; the profile shows them and they survive a reload; clearing restores the seed', async ({ page, context, baseURL }) => {
    await signInAs(context, baseURL, MEMBERS.moss)
    await page.goto(`/profiles/${ID}`)
    await hydrated(page)
    await page.getByTestId('profile-edit-open').click()
    await page.getByTestId('profile-edit-bond').fill('E2E 羈絆 bond')
    await page.getByTestId('profile-edit-intro').fill('Written by the write-path e2e spec.')
    const patch = page.waitForResponse((r) => r.request().method() === 'PATCH' && new URL(r.url()).pathname === PATCH)
    await page.getByTestId('profile-edit-save').click()
    expect((await patch).status()).toBe(200)

    await expect(page.getByTestId('profile-bond')).toContainText('E2E 羈絆 bond')
    await expect(page.getByTestId('profile-intro')).toHaveText('Written by the write-path e2e spec.')
    expect(await saved(context)).toEqual({ bond_status: 'E2E 羈絆 bond', intro: 'Written by the write-path e2e spec.' }) // in the database

    await page.reload()
    await expect(page.getByTestId('profile-intro')).toHaveText('Written by the write-path e2e spec.')

    await page.getByTestId('profile-edit-open').click() // clear both: back to the seed
    await page.getByTestId('profile-edit-bond').fill('')
    await page.getByTestId('profile-edit-intro').fill('')
    await page.getByTestId('profile-edit-save').click()
    await expect(page.getByTestId('profile-edit-save')).toBeHidden()
    expect(await saved(context)).toEqual({ bond_status: null, intro: null })
  })

  test('PEW-02 bad edits are refused and change nothing: guest 401, no Origin 403, too long 400, other types 400', async ({ context, baseURL, playwright }) => {
    const guest = await playwright.request.newContext({ baseURL: baseURL! })
    expect((await guest.patch(PATCH, { data: { intro: 'x' }, headers: { origin: baseURL! } })).status()).toBe(401)
    await guest.dispose()

    await signInAs(context, baseURL, MEMBERS.ember)
    const same = { origin: baseURL! }
    const before = await saved(context, MEMBERS.ember.id)
    expect((await context.request.patch(PATCH, { data: { intro: 'x' } })).status(), 'no Origin header').toBe(403)
    expect((await context.request.patch(PATCH, { data: { intro: 'x' }, headers: { origin: 'https://evil.example' } })).status(), 'foreign Origin').toBe(403)
    expect((await context.request.patch(PATCH, { data: { intro: 'x'.repeat(191) }, headers: same })).status(), 'intro over 190').toBe(400)
    expect((await context.request.patch(PATCH, { data: { bond_status: 'a'.repeat(129) }, headers: same })).status(), 'bond over 128').toBe(400)
    expect((await context.request.patch(PATCH, { data: { bond_status: 'two\nlines' }, headers: same })).status(), 'bond on two lines').toBe(400)
    expect((await context.request.patch(PATCH, { data: { intro: 42 }, headers: same })).status(), 'not a string').toBe(400)
    expect((await context.request.patch(PATCH, { data: {}, headers: same })).status(), 'nothing to update').toBe(400)
    expect(await saved(context, MEMBERS.ember.id)).toEqual(before)
  })

  test('PEW-03 a member can only edit their own profile: the id comes from the session, a body id is ignored', async ({ context, baseURL }) => {
    await signInAs(context, baseURL, MEMBERS.fern)
    const other = MEMBERS.ember.id
    const otherBefore = (await (await context.request.get(`/api/members/${other}/profile`)).json()).intro
    const res = await context.request.patch(PATCH, { data: { intro: 'mine', discord_id: other, userId: other }, headers: { origin: baseURL! } })
    expect(res.status()).toBe(200)
    expect((await (await context.request.get(`/api/members/${other}/profile`)).json()).intro).toBe(otherBefore)
    await context.request.patch(PATCH, { data: { intro: '' }, headers: { origin: baseURL! } }) // back to the seed
    expect((await saved(context, MEMBERS.fern.id)).intro).toBeNull()
  })
})
