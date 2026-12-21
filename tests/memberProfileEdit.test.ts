import { test } from 'node:test'
import assert from 'node:assert/strict'
import { patchOwnProfile, type OwnPatchRequest } from '../server/utils/memberProfileEdit.ts'
import { MemberTextError, type MemberTexts } from '../server/utils/memberText.ts'
import type { MemberDb } from '../server/utils/memberProfile.ts'

const OWNER = '1465040547584212994'
const OTHER = '1465040547584212995'
const db = {} as MemberDb

// Fake save: records what it was asked to write, returns the merged result
function fakeSave(stored: MemberTexts = { bond_status: 'old', intro: 'old' }) {
  const calls: { id: string, patch: Partial<MemberTexts> }[] = []
  const save = async (_db: MemberDb, id: string, patch: Partial<MemberTexts>) => {
    calls.push({ id, patch })
    return { ...stored, ...patch }
  }
  return { save, calls }
}

const req = (over: Partial<OwnPatchRequest> = {}): OwnPatchRequest => ({
  userId: OWNER, secFetchSite: 'same-origin', host: 'forestwork.test', body: { intro: 'hi' }, ...over
})
const status = (p: Promise<unknown>) => p.then(() => 0, (e: { statusCode?: number }) => e.statusCode)

test('401 without a session id, nothing saved', async () => {
  const { save, calls } = fakeSave()
  assert.equal(await status(patchOwnProfile(req({ userId: undefined }), db, save)), 401)
  assert.equal(await status(patchOwnProfile(req({ userId: 'nope' }), db, save)), 401)
  assert.equal(calls.length, 0)
})

test('the owner id comes from the session, never the body', async () => {
  const { save, calls } = fakeSave()
  await patchOwnProfile(req({ body: { intro: 'hi', discord_id: OTHER, id: OTHER } }), db, save)
  assert.deepEqual(calls, [{ id: OWNER, patch: { intro: 'hi' } }])
})

test('cross-site and missing-Origin requests get 403', async () => {
  const { save, calls } = fakeSave()
  assert.equal(await status(patchOwnProfile(req({ secFetchSite: 'cross-site' }), db, save)), 403)
  assert.equal(await status(patchOwnProfile(req({ secFetchSite: undefined, origin: 'https://evil.test' }), db, save)), 403)
  assert.equal(await status(patchOwnProfile(req({ secFetchSite: undefined, origin: undefined }), db, save)), 403)
  assert.equal(calls.length, 0)
  // Origin fallback for clients without Sec-Fetch-Site
  assert.equal(await status(patchOwnProfile(req({ secFetchSite: undefined, origin: 'https://forestwork.test' }), db, save)), 0)
})

test('too long is 400, counted in code points', async () => {
  const { save } = fakeSave()
  assert.equal(await status(patchOwnProfile(req({ body: { bond_status: 'a'.repeat(129) } }), db, save)), 400)
  assert.equal(await status(patchOwnProfile(req({ body: { intro: 'x'.repeat(191) } }), db, save)), 400)
  // 128 astral characters are 256 UTF-16 units but 128 code points: allowed
  assert.equal(await status(patchOwnProfile(req({ body: { bond_status: '😀'.repeat(128) } }), db, save)), 0)
})

test('invalid text (NUL, lone surrogate, multiline bond_status) is 400', async () => {
  const { save, calls } = fakeSave()
  for (const body of [{ intro: 'a\0b' }, { intro: 'a\uD800' }, { bond_status: 'a\nb' }]) {
    assert.equal(await status(patchOwnProfile(req({ body }), db, save)), 400, JSON.stringify(body))
  }
  assert.equal(calls.length, 0)
})

test('bad body, wrong type and empty patch are 400; unknown member is 404', async () => {
  const { save } = fakeSave()
  for (const body of [undefined, null, 'x', [], {}, { other: 1 }, { intro: 5 }]) {
    assert.equal(await status(patchOwnProfile(req({ body }), db, save)), 400, JSON.stringify(body))
  }
  const missing = async () => {
    throw new MemberTextError('intro', 'unknown_member')
  }
  assert.equal(await status(patchOwnProfile(req(), db, missing)), 404)
})

test('partial patch leaves the other field alone; null and blank clear', async () => {
  const { save, calls } = fakeSave()
  assert.deepEqual(await patchOwnProfile(req({ body: { intro: 'new' } }), db, save), { bond_status: 'old', intro: 'new' })
  assert.deepEqual(calls[0].patch, { intro: 'new' })
  assert.deepEqual(await patchOwnProfile(req({ body: { bond_status: null, intro: '   ' } }), db, save), { bond_status: null, intro: null })
})

test('unexpected save errors are not turned into 4xx', async () => {
  const boom = async () => {
    throw new Error('db down')
  }
  await assert.rejects(patchOwnProfile(req(), db, boom), (e: { statusCode?: number }) => e.statusCode === undefined)
})
