import { test } from 'node:test'
import assert from 'node:assert/strict'
import { discordAvatarSized } from '../app/utils/discordAvatarSize.ts'

const CDN = 'https://cdn.discordapp.com/avatars/1/abc.png'

test('adds the size to a Discord CDN avatar', () => {
  assert.equal(discordAvatarSized(CDN), `${CDN}?size=64`)
  assert.equal(discordAvatarSized(CDN, 128), `${CDN}?size=128`)
  assert.equal(discordAvatarSized('https://cdn.discordapp.com/embed/avatars/3.png'), 'https://cdn.discordapp.com/embed/avatars/3.png?size=64')
})

test('leaves other hosts, queries and missing values alone', () => {
  assert.equal(discordAvatarSized(`${CDN}?size=256`), `${CDN}?size=256`)
  assert.equal(discordAvatarSized('/images/404/default-avatar.webp'), '/images/404/default-avatar.webp')
  assert.equal(discordAvatarSized('https://example.com/a.png'), 'https://example.com/a.png')
  assert.equal(discordAvatarSized(null), undefined)
  assert.equal(discordAvatarSized(undefined), undefined)
  assert.equal(discordAvatarSized(''), undefined)
})
