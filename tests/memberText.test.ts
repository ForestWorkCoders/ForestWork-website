// Run with: pnpm test  (node's built-in test runner)
/* eslint-disable @typescript-eslint/no-explicit-any -- fake db and Discord payloads */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  MemberTextError, memberTextMessage, normalizeMemberText, parseMemberTexts, saveMemberText, fetchMemberText
} from '../server/utils/memberText.ts'
import { handleProfileCommand, handleProfileModal } from '../server/discord/commands/profile.ts'
import type { MemberDb } from '../server/utils/memberProfile.ts'

const ME = '1465040547584212994'
const OTHER = '222333444555666777'

function fakeDb(opts: { row?: Record<string, unknown> | null, error?: { code: string } } = {}) {
  const upserts: Record<string, unknown>[] = []
  const db: MemberDb = {
    schema: () => db,
    from: () => {
      let patch: Record<string, unknown> = {}
      const q: any = {
        select: () => q,
        eq: () => q,
        upsert: (p: Record<string, unknown>) => {
          upserts.push(p)
          patch = p
          return q
        },
        maybeSingle: async () => ({ data: opts.row ?? null, error: null }),
        single: async () => opts.error
          ? { data: null, error: opts.error }
          : { data: { bond_status: null, intro: null, ...patch }, error: null }
      }
      return q
    }
  }
  return { db, upserts }
}

const code = (fn: () => unknown) => {
  try {
    fn()
  } catch (e) {
    return (e as MemberTextError).code
  }
}

test('normalizeMemberText: trim, blank to null, absent to null', () => {
  assert.equal(normalizeMemberText('  hi  ', 'intro'), 'hi')
  assert.equal(normalizeMemberText('   \n ', 'intro'), null)
  assert.equal(normalizeMemberText('', 'bond_status'), null)
  assert.equal(normalizeMemberText(undefined, 'intro'), null)
  assert.equal(normalizeMemberText(null, 'intro'), null)
})

test('normalizeMemberText: boundaries 128/129 and 190/191', () => {
  assert.equal(normalizeMemberText('字'.repeat(128), 'bond_status'), '字'.repeat(128))
  assert.equal(code(() => normalizeMemberText('字'.repeat(129), 'bond_status')), 'too_long')
  assert.equal(normalizeMemberText('a'.repeat(190), 'intro'), 'a'.repeat(190))
  assert.equal(code(() => normalizeMemberText('a'.repeat(191), 'intro')), 'too_long')
})

test('normalizeMemberText: astral chars count once (code points)', () => {
  assert.equal(normalizeMemberText('😀'.repeat(128), 'bond_status'), '😀'.repeat(128)) // 256 UTF-16 units
  assert.equal(code(() => normalizeMemberText('😀'.repeat(129), 'bond_status')), 'too_long')
})

test('normalizeMemberText: non-string is invalid_type', () => {
  for (const v of [5, true, {}, ['a']]) assert.equal(code(() => normalizeMemberText(v, 'intro')), 'invalid_type')
})

test('normalizeMemberText: NUL and lone surrogates are invalid_text', () => {
  for (const v of ['a\0b', '\0', 'a\uD800b', 'x\uDC00']) {
    assert.equal(code(() => normalizeMemberText(v, 'intro')), 'invalid_text', JSON.stringify(v))
  }
  assert.equal(normalizeMemberText('😀', 'intro'), '😀') // valid pair
  assert.equal(memberTextMessage(new MemberTextError('intro', 'invalid_text')), '簡介含有不支援的字元')
})

test('normalizeMemberText: bond_status is one line, intro keeps breaks', () => {
  for (const v of ['a\nb', 'a\r\nb', 'a\u2028b', 'a\u2029b']) {
    assert.equal(code(() => normalizeMemberText(v, 'bond_status')), 'multiline', JSON.stringify(v))
  }
  assert.equal(normalizeMemberText('a\nb\r\nc', 'intro'), 'a\nb\r\nc')
  assert.equal(normalizeMemberText(' a \n', 'bond_status'), 'a') // trailing break is trimmed, not refused
})

test('normalizeMemberText: whitespace or zero-width only is null; ZWJ sequences survive', () => {
  for (const f of ['bond_status', 'intro'] as const) {
    assert.equal(normalizeMemberText('\u200B \u200D\u2060\uFEFF\u00A0', f), null)
  }
  const family = '👨\u200D👩\u200D👧'
  assert.equal(normalizeMemberText(family, 'intro'), family)
  assert.equal(normalizeMemberText(family.repeat(128 / 5 | 0), 'intro')?.length, family.length * 25)
})

test('parseMemberTexts: absent leaves out, null and blank clear', () => {
  assert.deepEqual(parseMemberTexts({}), {})
  assert.deepEqual(parseMemberTexts({ intro: ' x ' }), { intro: 'x' })
  assert.deepEqual(parseMemberTexts({ bond_status: null, intro: '' }), { bond_status: null, intro: null })
})

test('memberTextMessage names the field and limit', () => {
  assert.equal(memberTextMessage(new MemberTextError('bond_status', 'too_long', 128)), '羈絆最多 128 個字')
  assert.equal(memberTextMessage(new MemberTextError('intro', 'too_long', 190)), '簡介最多 190 個字')
})

test('saveMemberText: sends only the provided columns', async () => {
  const { db, upserts } = fakeDb()
  const saved = await saveMemberText(db, ME, { intro: 'hello' })
  assert.deepEqual(upserts, [{ discord_id: ME, intro: 'hello' }])
  assert.deepEqual(saved, { bond_status: null, intro: 'hello' })
})

test('saveMemberText: empty patch only reads', async () => {
  const { db, upserts } = fakeDb({ row: { bond_status: 'b', intro: null } })
  assert.deepEqual(await saveMemberText(db, ME, {}), { bond_status: 'b', intro: null })
  assert.equal(upserts.length, 0)
})

test('saveMemberText: FK violation becomes unknown_member, other errors pass through', async () => {
  await assert.rejects(saveMemberText(fakeDb({ error: { code: '23503' } }).db, ME, { intro: 'x' }), { code: 'unknown_member' })
  await assert.rejects(saveMemberText(fakeDb({ error: { code: 'XX000' } }).db, ME, { intro: 'x' }), { code: 'XX000' })
})

test('fetchMemberText: no row gives nulls', async () => {
  assert.deepEqual(await fetchMemberText(fakeDb().db, ME), { bond_status: null, intro: null })
})

// Discord handler ----------------------------------------------------------------------------
const label = (id: string, value?: string) => ({ type: 18, component: { type: 4, custom_id: id, ...(value === undefined ? {} : { value }) } })
const submit = (components: unknown[], extra: object = {}) => ({
  guild_id: 'g', member: { user: { id: ME } }, data: { custom_id: 'profile_edit', components }, ...extra
})

test('/profile edit: modal prefilled for the invoker, value omitted when null', async () => {
  const { db } = fakeDb({ row: { bond_status: '好友', intro: null } })
  const res: any = await handleProfileCommand({ member: { user: { id: ME } }, data: { options: [{ name: 'edit' }] } }, undefined, db)
  assert.equal(res.type, 9)
  assert.equal(res.data.custom_id, 'profile_edit')
  const [bond, intro] = res.data.components.map((c: any) => c.component)
  assert.deepEqual([bond.custom_id, bond.style, bond.max_length, bond.required, bond.value], ['bond_status', 1, 128, false, '好友'])
  assert.deepEqual([intro.custom_id, intro.style, intro.max_length], ['intro', 2, 190])
  assert.equal('value' in intro, false)
})

test('modal submit: saves for the invoker only, ignores ids in the payload, ephemeral', async () => {
  const { db, upserts } = fakeDb()
  const res: any = await handleProfileModal(
    submit([label('bond_status', ' 摯友 '), label('intro', ''), label('discord_id', OTHER)], { data: { custom_id: 'profile_edit', discord_id: OTHER, components: [label('bond_status', ' 摯友 '), label('intro', ''), label('discord_id', OTHER)] } }),
    undefined, db)
  assert.deepEqual(upserts, [{ discord_id: ME, bond_status: '摯友', intro: null }])
  assert.equal(res.data.flags, 64)
  assert.match(res.data.content, /羈絆已更新/)
  assert.match(res.data.content, /簡介已清除/)
})

test('modal submit: a missing component leaves that field unchanged', async () => {
  const { db, upserts } = fakeDb()
  await handleProfileModal(submit([label('intro', 'hi')]), undefined, db)
  assert.deepEqual(upserts, [{ discord_id: ME, intro: 'hi' }])
})

test('modal submit: too long replies ephemeral with the message and saves nothing', async () => {
  const { db, upserts } = fakeDb()
  const res: any = await handleProfileModal(submit([label('bond_status', 'x'.repeat(129))]), undefined, db)
  assert.equal(upserts.length, 0)
  assert.equal(res.data.flags, 64)
  assert.match(res.data.content, /羈絆最多 128 個字/)
})

test('modal submit: invalid text shows the clear message, not the generic failure', async () => {
  const { db, upserts } = fakeDb()
  const res: any = await handleProfileModal(submit([label('intro', 'a\0b')]), undefined, db)
  assert.equal(upserts.length, 0)
  assert.equal(res.data.flags, 64)
  assert.match(res.data.content, /簡介含有不支援的字元/)
  const multi: any = await handleProfileModal(submit([label('bond_status', 'a\nb')]), undefined, db)
  assert.match(multi.data.content, /羈絆只能一行/)
})

const clear = (permissions: string | undefined, extra: object = {}) => ({
  guild_id: 'g', member: { user: { id: ME }, permissions },
  data: { options: [{ name: 'clear', options: [{ name: 'member', type: 6, value: OTHER }] }] }, ...extra
})

test('/profile clear: refused without Manage Server (and in DMs)', async () => {
  for (const i of [clear('8192'), clear(undefined), clear('32', { guild_id: undefined })]) {
    const { db, upserts } = fakeDb()
    const res: any = await handleProfileCommand(i, undefined, db)
    assert.equal(res.data.flags, 64)
    assert.match(res.data.content, /權限不足/)
    assert.equal(upserts.length, 0)
  }
})

test('/profile clear: allowed with Manage Server, clears both, no mentions', async () => {
  const { db, upserts } = fakeDb()
  const res: any = await handleProfileCommand(clear('32'), undefined, db)
  assert.deepEqual(upserts, [{ discord_id: OTHER, bond_status: null, intro: null }])
  assert.equal(res.data.flags, 64)
  assert.ok(res.data.content.includes(`<@${OTHER}>`))
  assert.deepEqual(res.data.allowed_mentions, { parse: [] })
})
