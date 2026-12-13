// Run with: pnpm test  (node's built-in test runner)
/* eslint-disable @typescript-eslint/no-explicit-any -- Discord payloads */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { handleProfileCommand } from '../server/discord/commands/profile.ts'
import { SITE_URL } from '../server/discord/commands/site.ts'

const ME = '1465040547584212994'
const OTHER = '222333444555666777'

const link = (extra: object, member?: unknown) => handleProfileCommand({
  data: { options: [{ name: 'link', type: 1, options: member === undefined ? [] : [{ name: 'member', type: 6, value: member }] }] },
  ...extra
}, undefined, {} as any) as Promise<any>

const urlOf = (r: any) => r.data.components[0].components[0].url

test('link: own id from guild member.user.id, ephemeral, button url', async () => {
  const r = await link({ member: { user: { id: ME } } })
  assert.equal(r.data.flags, 64)
  assert.equal(urlOf(r), `${SITE_URL}/profiles/${ME}`)
  assert.ok(r.data.content.includes(urlOf(r)))
  assert.deepEqual(r.data.allowed_mentions, { parse: [] })
  assert.deepEqual(r.data.components[0].components[0], { type: 2, style: 5, label: '開啟個人檔案', url: urlOf(r) })
})

test('link: DM falls back to user.id', async () => {
  assert.equal(urlOf(await link({ user: { id: ME } })), `${SITE_URL}/profiles/${ME}`)
})

test('link: member option wins over caller', async () => {
  assert.equal(urlOf(await link({ member: { user: { id: ME } } }, OTHER)), `${SITE_URL}/profiles/${OTHER}`)
})

test('link: invalid member option is rejected, no button', async () => {
  const r = await link({ member: { user: { id: ME } } }, '../x')
  assert.equal(r.data.flags, 64)
  assert.equal(r.data.components, undefined)
})
