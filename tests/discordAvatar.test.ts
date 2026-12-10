// Run with: pnpm test  (node's built-in test runner)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { discordAvatarUrl, toAvatarHash } from '../server/utils/discordAvatar.ts'

const HASH = '0123456789abcdef0123456789abcdef'
const CDN = 'https://cdn.discordapp.com'

test('discordAvatarUrl: hash gives the custom avatar as png', () => {
  assert.equal(discordAvatarUrl('42', HASH), `${CDN}/avatars/42/${HASH}.png`)
})

test('discordAvatarUrl: an a_ hash is animated and gives gif', () => {
  assert.equal(discordAvatarUrl('42', `a_${HASH}`), `${CDN}/avatars/42/a_${HASH}.gif`)
})

test('discordAvatarUrl: no hash gives the default avatar picked by (id >> 22) % 6', () => {
  assert.equal(discordAvatarUrl('0', null), `${CDN}/embed/avatars/0.png`)
  assert.equal(discordAvatarUrl(String(4194304n * 7n + 5n), null), `${CDN}/embed/avatars/1.png`) // 7 % 6
  assert.equal(discordAvatarUrl('42', undefined), `${CDN}/embed/avatars/0.png`)
  assert.equal(discordAvatarUrl('42', ''), `${CDN}/embed/avatars/0.png`)
})

test('discordAvatarUrl: IDs above 2^53 keep every digit and still pick the right default', () => {
  const id = '1465040547584212994' // (id >> 22) % 6 = 5; rounding the ID through a number would change it
  assert.ok(BigInt(id) > BigInt(Number.MAX_SAFE_INTEGER))
  assert.equal(discordAvatarUrl(id, HASH), `${CDN}/avatars/${id}/${HASH}.png`)
  assert.equal(discordAvatarUrl(id, null), `${CDN}/embed/avatars/5.png`)
  assert.equal(discordAvatarUrl(BigInt(id), null), `${CDN}/embed/avatars/5.png`)
})

test('toAvatarHash: keeps a valid or animated hash, everything else is null', () => {
  assert.equal(toAvatarHash(HASH), HASH)
  assert.equal(toAvatarHash(`a_${HASH}`), `a_${HASH}`)
  for (const bad of [null, undefined, '', 42, 'abc', HASH.toUpperCase(), `${HASH}.png`, `b_${HASH}`, `${HASH}0`, `${CDN}/avatars/1/${HASH}.png`]) {
    assert.equal(toAvatarHash(bad), null, String(bad))
  }
})
