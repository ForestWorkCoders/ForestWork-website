// Run with: pnpm test  (node's built-in test runner)
// The write specs (e2e/*.write.spec.ts) may only run against this machine through `pnpm e2e:local`.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { assertWriteAllowed, writeRefusal } from '../e2e/writeGuard.ts'
import { discordAnswer, mojangAnswer } from '../scripts/e2e-discord-stub.mjs'

const secret = { E2E_SESSION_SECRET: 'x' }

test('localhost and 127.0.0.1 with the local secret are allowed, any port', () => {
  for (const url of ['http://localhost:3000', 'http://127.0.0.1:51234', 'http://localhost']) assert.equal(writeRefusal(url, secret), null, url)
})

test('every deployed or look-alike URL is refused, even with the secret', () => {
  for (const url of [
    'https://forestwork.vercel.app', 'https://forestwork-git-staging-x.vercel.app', 'http://localhost.evil.com', 'http://127.0.0.1.evil.com',
    'http://127.0.0.1@evil.com', 'http://evil.com/localhost', 'http://[::1]:3000', 'http://0.0.0.0:3000', 'https://example.invalid'
  ]) assert.match(writeRefusal(url, secret)!, /not localhost or 127\.0\.0\.1/, url)
})

test('localhost without E2E_SESSION_SECRET is refused: a plain dev server may sit on the live database', () => {
  assert.match(writeRefusal('http://localhost:3000', {})!, /E2E_SESSION_SECRET/)
  assert.match(writeRefusal('http://localhost:3000', { E2E_SESSION_SECRET: '' })!, /E2E_SESSION_SECRET/)
})

test('a missing or malformed base URL is refused', () => {
  for (const url of [undefined, '', 'localhost:3000/x y', 'not a url']) assert.ok(writeRefusal(url, secret), String(url))
})

test('assertWriteAllowed throws synchronously, naming the reason, so no request can follow', () => {
  assert.throws(() => assertWriteAllowed('https://forestwork.vercel.app', secret), /Refusing to run a write spec: host "forestwork\.vercel\.app"/)
  assert.doesNotThrow(() => assertWriteAllowed('http://127.0.0.1:3000', secret))
})

test('no write spec is tagged @smoke, and each one takes its `test` from write-fixtures (the guard)', () => {
  const dir = new URL('../e2e/', import.meta.url)
  const specs = readdirSync(dir).filter(f => f.endsWith('.write.spec.ts'))
  assert.ok(specs.length >= 4, 'the write specs should be found')
  for (const f of specs) {
    const src = readFileSync(new URL(f, dir), 'utf8')
    assert.ok(!src.includes('@smoke'), `${f} must not be @smoke`)
    assert.ok(/from '\.\/write-fixtures'/.test(src), `${f} must import test from ./write-fixtures`)
    assert.ok(!/from '(@playwright\/test|\.\/fixtures)'/.test(src.replace(/import type [^\n]+\n/g, '')), `${f} must not import test from anywhere else`)
  }
})

test('the Discord stub answers only the guild-member check and the login callback calls, and throws on any other Discord request', async () => {
  assert.equal(discordAnswer('https://example.com/x'), null)
  assert.equal(discordAnswer('http://127.0.0.1:54421/rest/v1/x'), null)
  const member = (id: string) => discordAnswer(`https://discord.com/api/v10/guilds/100000000000000001/members/${id}`)!.status
  assert.equal(member('900000000000000003'), 200)
  assert.equal(member('900000000000000099'), 404)
  assert.equal(member('311484597248720907'), 404) // a real-looking id is never "in the guild"
  for (const url of ['https://discord.com/api/v10/users/@me', 'https://discord.com/api/oauth2/token', 'https://cdn.discordapp.com/x.png', 'https://discord.com./api/v10/users/@me', 'https://media.discordapp.net/x.png', 'https://discord.com/api/v10/guilds/1/members/9000000000000000x'])
    assert.throws(() => discordAnswer(url), /refusing/, url)
})

test('the Discord stub answers the link-mode callback by scenario and refuses a code or token it does not know', async () => {
  const id = '900000000000000051'
  const get = (path: string, token: string) => discordAnswer(`https://discord.com/api/v10${path}`, { headers: { Authorization: `Bearer ${token}` } })!
  const token = await discordAnswer('https://discord.com/api/oauth2/token', { method: 'POST', body: new URLSearchParams({ code: `${id}-ok` }) })!.json()
  assert.equal(token.access_token, `e2e.${id}-ok`)
  assert.equal((await get('/users/@me', token.access_token).json()).id, id)
  const types = ((await get('/users/@me/connections', token.access_token).json()) as { type: string }[]).map(c => c.type)
  assert.deepEqual(types, ['twitch', 'youtube', 'steam'])
  assert.equal(get('/users/@me/connections', `e2e.${id}-fail`).status, 500)
  assert.throws(() => discordAnswer('https://discord.com/api/oauth2/token', { method: 'POST', body: new URLSearchParams({ code: 'real-code' }) }), /refusing/)
  assert.throws(() => get('/users/@me', 'a-real-token'), /refusing/)
})

test('the stub answers the seeded Mojang profile lookups and throws on any other Mojang request', () => {
  assert.equal(mojangAnswer('https://example.com/x'), null)
  assert.equal(mojangAnswer('https://textures.minecraft.net/texture/x'), null)
  const lookup = (id: string) => mojangAnswer(`https://sessionserver.mojang.com/session/minecraft/profile/${id}`)!.status
  assert.equal(lookup('00000000000040008000000000000001'), 200)
  assert.equal(lookup('00000000000040008000000000000002'), 200)
  assert.equal(lookup('00000000000040008000000000000003'), 429)
  for (const url of [
    'https://sessionserver.mojang.com/session/minecraft/profile/00000000000040008000000000000009', 'https://sessionserver.mojang.com/session/minecraft/join',
    'https://api.mojang.com/session/minecraft/profile/00000000000040008000000000000001', 'https://sessionserver.mojang.com./x', 'https://mojang.com/'
  ]) assert.throws(() => mojangAnswer(url), /refusing/, url)
})
